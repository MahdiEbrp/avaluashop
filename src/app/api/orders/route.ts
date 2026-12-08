import type { Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'
import {
   CHECKOUT_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import {
   type ShippingMethodQuoteInput,
   calculateDiscountedSubtotal,
   calculateOrderTotals,
   quoteShipping,
   quoteShippingWithCarrier,
} from '@/lib/shipping'
import { resolveShippingCarrierProvider } from '@/lib/providers/shipping-carrier'
import { rejectBannedUser } from '@/lib/user-guard'
import { isProductSellable, variantTitleOf } from '@/lib/variants'
import { NextResponse } from 'next/server'

type Tx = Prisma.TransactionClient

interface OrderBody {
   addressId?: unknown
   discountCode?: unknown
   shippingMethodId?: unknown
   idempotencyKey?: unknown
}

interface Coupon {
   id: string
   percent: number
   maxDiscountAmount: number
}

interface CartLine {
   productId: string
   /** Set when the line sells a specific variant (variant products only). */
   variantId: string | null
   /** Display snapshot of the variant («مشکی / ۲۵۶GB»), for order history. */
   variantTitle: string | null
   count: number
   /** Effective sale values: variant overrides resolved against the product. */
   product: {
      price: number
      discount: number
      isAvailable: boolean
      stock: number
   }
}

/** Raw cart row as Prisma returns it (product + optional variant). */
interface RawCartRow {
   productId: string
   variantId: string | null
   count: number
   product: {
      price: number
      discount: number
      isAvailable: boolean
      stock: number
      /** Editorial lifecycle; only PUBLISHED may be bought. */
      status: string
      _count: { variants: number }
   }
   variant: {
      id: string
      productId: string
      price: number | null
      discount: number | null
      stock: number
      isAvailable: boolean
      optionValues: { optionValue: { value: string } }[]
   } | null
}

interface ResolvedShippingMethod {
   id: string
   title: string
   type: 'FlatRate' | 'Free' | 'FreeAbove' | 'CarrierCalculated'
   amount: number
   freeAbove: number | null
   allowedCities: string[]
   carrierId: string | null
   carrier: { title: string } | null
}

interface ResolvedShipping {
   shippingMethod: ResolvedShippingMethod | null
   shippingAmount: number
}

const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_-]{16,128}$/

/** Orders that still count against a per-customer coupon limit. */
const COUPON_CONSUMING_STATUSES = [
   'PendingPayment',
   'Processing',
   'Shipped',
   'Delivered',
   'ReturnProcessing',
   'ReturnCompleted',
   'RefundProcessing',
   'RefundCompleted',
] as const

/* Errors thrown inside the order transaction map to a fixed client response. */
const orderErrorResponses = new Map<string, () => NextResponse>([
   [
      'INSUFFICIENT_STOCK',
      () =>
         new NextResponse('One or more products no longer have enough stock', {
            status: 409,
         }),
   ],
   [
      'INVALID_DISCOUNT_CODE',
      () =>
         new NextResponse('Discount code is invalid or expired', {
            status: 400,
         }),
   ],
   [
      'DISCOUNT_CODE_ALREADY_USED',
      () =>
         NextResponse.json(
            { message: 'DISCOUNT_CODE_ALREADY_USED' },
            { status: 409 }
         ),
   ],
   [
      'DISCOUNT_MIN_ORDER_NOT_MET',
      () =>
         NextResponse.json(
            { message: 'DISCOUNT_MIN_ORDER_NOT_MET' },
            { status: 400 }
         ),
   ],
   [
      'SHIPPING_METHOD_REQUIRED',
      () =>
         NextResponse.json(
            { message: 'SHIPPING_METHOD_REQUIRED' },
            { status: 400 }
         ),
   ],
   [
      'SHIPPING_METHOD_UNAVAILABLE',
      () =>
         NextResponse.json(
            { message: 'SHIPPING_METHOD_UNAVAILABLE' },
            { status: 409 }
         ),
   ],
   [
      'SHIPPING_NOT_AVAILABLE_FOR_CITY',
      () =>
         NextResponse.json(
            { message: 'SHIPPING_NOT_AVAILABLE_FOR_CITY' },
            { status: 409 }
         ),
   ],
])

export async function GET(req: Request) {
   try {
      const userId = req.headers.get('X-USER-ID')
      if (!userId) return new NextResponse('Unauthorized', { status: 401 })

      const orders = await prisma.order.findMany({
         where: { userId },
         select: {
            id: true,
            number: true,
            createdAt: true,
            payable: true,
            isPaid: true,
         },
         orderBy: { createdAt: 'desc' },
      })

      return NextResponse.json(orders, {
         headers: { 'Cache-Control': 'private, no-store' },
      })
   } catch (error) {
      console.error('[ORDERS_GET]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}

function invalidOrderRequest() {
   return NextResponse.json(
      { message: 'INVALID_ORDER_REQUEST' },
      { status: 400 }
   )
}

async function readOrderBody(req: Request): Promise<OrderBody | null> {
   let body: unknown
   try {
      body = await req.json()
   } catch {
      return null
   }
   if (!body || typeof body !== 'object' || Array.isArray(body)) return null
   return body
}

function findOrderByIdempotencyKey(userId: string, idempotencyKey: string) {
   return prisma.order.findFirst({
      where: { userId, idempotencyKey },
   })
}

function isUnavailableCartLine(item: CartLine) {
   return (
      !Number.isInteger(item.count) ||
      item.count < 1 ||
      !item.product.isAvailable ||
      item.product.stock < item.count
   )
}

/**
 * Resolve a raw cart row into the checkout line shape: the variant's
 * price/discount override the product's, the variant's stock IS the stock,
 * and availability requires both sides to be on sale. Lines of variant
 * products without a variant (or with a forged/mismatched one) are dropped —
 * they cannot be sold. This is the single place where "variant vs product"
 * pricing is decided for orders; everything downstream reads the resolved
 * `product.price/discount/stock`.
 */
function normalizeCartRow(row: RawCartRow): CartLine | null {
   /* Archived/DRAFT products are not orderable even when `isAvailable` is
      still set, and merging the two flags here means every downstream check
      (stock, coupon, totals) is already looking at a sellable line. */
   if (!isProductSellable(row.product)) return null

   const hasVariants = row.product._count.variants > 0
   const variant = row.variant

   /* A variant product sells only through its own sellable variants: lines
      without one (or with a forged/mismatched variant) are dropped. A
      variant-less product ignores any leftover variant row — the
      product-level values still sell. */
   if (hasVariants) {
      /* Optional chaining doubles as the null check: a missing variant can
         never equal the product id. */
      if (variant?.productId !== row.productId) return null
      if (!variant.isAvailable) return null
   }
   const sellable = hasVariants ? variant : null

   const price = sellable?.price ?? row.product.price
   const rawDiscount = sellable?.discount ?? row.product.discount
   const discount = Math.min(Math.max(0, rawDiscount), price)
   const stock = sellable ? sellable.stock : row.product.stock

   return {
      productId: row.productId,
      variantId: sellable?.id ?? null,
      /* The shared helper owns the «مشکی / ۲۵۶GB» format, so an order
         snapshot and the cart label can never drift apart. */
      variantTitle: variantTitleOf(variant?.optionValues.map((link) => link.optionValue)),
      count: row.count,
      product: {
         price,
         discount,
         /* Already gated above; carrying the resolved values keeps
            `isUnavailableCartLine` truthful for the whole line. */
         isAvailable: true,
         stock,
      },
   }
}

/* Coupon redemption counts as a stock decrement, so it is reserved inside the
   same transaction as the inventory it prices. */
async function reserveCoupon(
   tx: Tx,
   input: {
      discountCode: string
      userId: string
      now: Date
      /** Subtotal after product discounts, in Toman. */
      subtotalAfterProductDiscount: number
   }
): Promise<Coupon | null> {
   if (!input.discountCode) return null

   const coupon = await tx.discountCode.findFirst({
      where: {
         code: input.discountCode,
         stock: { gte: 1 },
         startDate: { lte: input.now },
         endDate: { gte: input.now },
      },
      select: {
         id: true,
         percent: true,
         maxDiscountAmount: true,
         minOrderAmount: true,
         maxUsesPerUser: true,
      },
   })
   if (!coupon) throw new Error('INVALID_DISCOUNT_CODE')

   /* A coupon with no floor could be redeemed against a near-empty cart, and
      one with no per-customer cap could be replayed until `stock` ran out. Both
      guards read the committed orders inside the checkout transaction; the
      stock decrement below is what makes two concurrent checkouts serialise. */
   if (input.subtotalAfterProductDiscount < coupon.minOrderAmount) {
      throw new Error('DISCOUNT_MIN_ORDER_NOT_MET')
   }

   if (coupon.maxUsesPerUser > 0) {
      const used = await tx.order.count({
         where: {
            userId: input.userId,
            discountCodeId: coupon.id,
            status: { in: [...COUPON_CONSUMING_STATUSES] },
         },
      })
      if (used >= coupon.maxUsesPerUser) {
         throw new Error('DISCOUNT_CODE_ALREADY_USED')
      }
   }

   const reservedCoupon = await tx.discountCode.updateMany({
      where: {
         id: coupon.id,
         stock: { gte: 1 },
         startDate: { lte: input.now },
         endDate: { gte: input.now },
      },
      data: { stock: { decrement: 1 } },
   })
   if (reservedCoupon.count !== 1) throw new Error('INVALID_DISCOUNT_CODE')

   return coupon
}

async function reserveInventory(tx: Tx, items: CartLine[]) {
   for (const item of items) {
      if (item.variantId) {
         /* Variant products: the VARIANT stock is the single source of truth.
            The conditional decrement (stock >= count) is what makes two
            concurrent checkouts serialise on the same combination. */
         const updated = await tx.productVariant.updateMany({
            where: {
               id: item.variantId,
               productId: item.productId,
               isAvailable: true,
               stock: { gte: item.count },
            },
            data: { stock: { decrement: item.count } },
         })
         if (updated.count !== 1) throw new Error('INSUFFICIENT_STOCK')
         continue
      }
      const updated = await tx.product.updateMany({
         where: {
            id: item.productId,
            isAvailable: true,
            stock: { gte: item.count },
         },
         data: { stock: { decrement: item.count } },
      })
      if (updated.count !== 1) throw new Error('INSUFFICIENT_STOCK')
   }
}

/* Distinguish "you forgot to pick one" from "we do not deliver to this city",
   which is a dead end the customer must be told about. */
async function shippingSelectionError(tx: Tx, city: string) {
   /* Carrier methods are excluded on purpose. This probe answers "did the shop
      have any deliverable option at all", and a carrier's deliverability is
      whatever its adapter says — an adapter call per city, inside a transaction,
      to choose between two error messages. A carrier-only shop therefore reads
      `SHIPPING_NOT_AVAILABLE_FOR_CITY`; the checkout already shows the real
      reason from `/api/shipping-methods`, which does call the adapters. */
   const candidates = await tx.shippingMethod.findMany({
      where: { isActive: true, type: { not: 'CarrierCalculated' } },
      select: {
         type: true,
         amount: true,
         freeAbove: true,
         allowedCities: true,
      },
   })
   const deliverable = candidates.some(
      (candidate: ShippingMethodQuoteInput) =>
         quoteShipping(candidate, city, 0).available
   )
   return new Error(
      deliverable
         ? 'SHIPPING_METHOD_REQUIRED'
         : 'SHIPPING_NOT_AVAILABLE_FOR_CITY'
   )
}

async function resolveShipping(
   tx: Tx,
   input: {
      activeMethodCount: number
      shippingMethodId: string | null
      city: string
      items: CartLine[]
      coupon: Coupon | null
   }
): Promise<ResolvedShipping> {
   /* Only methods that can actually be priced count: a carrier-calculated row
      has no quote yet, so counting it would block every order. */
   if (!input.shippingMethodId) {
      if (input.activeMethodCount > 0) {
         throw await shippingSelectionError(tx, input.city)
      }
      return { shippingMethod: null, shippingAmount: 0 }
   }

   const shippingMethod = await tx.shippingMethod.findFirst({
      where: { id: input.shippingMethodId, isActive: true },
      include: {
         carrier: {
            select: { title: true, code: true, mode: true, settings: true },
         },
      },
   })
   if (!shippingMethod) throw new Error('SHIPPING_METHOD_UNAVAILABLE')

   const discountedSubtotal = calculateDiscountedSubtotal(
      input.items,
      input.coupon
   )
   /* `quoteShippingWithCarrier` prices hand-priced methods with the same tested
      arithmetic as before, and adds the one type that needs an adapter. The
      weight is a parameter of the request because a per-kilogram carrier cannot
      quote without it. */
   const quote = await quoteShippingWithCarrier(
      {
         ...shippingMethod,
         carrier: shippingMethod.carrier
            ? {
                 code: shippingMethod.carrier.code,
                 provider: resolveShippingCarrierProvider(
                    shippingMethod.carrier.code,
                    shippingMethod.carrier.mode,
                    shippingMethod.carrier.settings
                 ),
              }
            : null,
      },
      input.city,
      discountedSubtotal.subtotalAfterDiscount
   )
   if (!quote.available) throw new Error('SHIPPING_METHOD_UNAVAILABLE')

   return { shippingMethod, shippingAmount: quote.amount }
}

interface OrderInput {
   userId: string
   idempotencyKey: string | null
   addressId: string
   city: string
   discountCode: string
   shippingMethodId: string | null
   items: CartLine[]
   now: Date
}

/* Inventory, coupon usage, shipping quote and order totals are committed atomically. */
async function createOrderInTransaction(tx: Tx, input: OrderInput) {
   /* The coupon's own floor is checked against the same subtotal the shipping
      quote uses, so the cart it prices is the cart the customer saw. */
   const { subtotalAfterDiscount: subtotalAfterProductDiscount } =
      calculateDiscountedSubtotal(input.items, null)

   const coupon = await reserveCoupon(tx, {
      discountCode: input.discountCode,
      userId: input.userId,
      now: input.now,
      subtotalAfterProductDiscount,
   })
   await reserveInventory(tx, input.items)

   const activeMethodCount = await tx.shippingMethod.count({
      where: { isActive: true, type: { not: 'CarrierCalculated' } },
   })
   const { shippingMethod, shippingAmount } = await resolveShipping(tx, {
      activeMethodCount,
      shippingMethodId: input.shippingMethodId,
      city: input.city,
      items: input.items,
      coupon,
   })

   const store = await tx.storeSetting.findUnique({
      where: { id: 'default' },
      select: { taxEnabled: true, taxRate: true },
   })
   const costs = calculateOrderTotals(
      input.items,
      coupon,
      { enabled: store?.taxEnabled ?? true, rate: store?.taxRate ?? 0.09 },
      shippingAmount
   )

   return tx.order.create({
      data: {
         userId: input.userId,
         idempotencyKey: input.idempotencyKey ?? undefined,
         status: 'PendingPayment',
         total: costs.total,
         tax: costs.tax,
         taxRateSnapshot: costs.taxRateSnapshot,
         payable: costs.payable,
         discount: costs.discount,
         shipping: costs.shipping,
         shippingMethodId: shippingMethod?.id,
         shippingMethodName: shippingMethod?.title,
         shippingCarrierId: shippingMethod?.carrierId,
         shippingCarrierName: shippingMethod?.carrier?.title,
         discountCodeId: coupon?.id,
         addressId: input.addressId,
         orderItems: {
            create: input.items.map((item) => ({
               count: item.count,
               price: item.product.price,
               discount: item.product.discount,
               productId: item.productId,
               /* Deliberately no FK on variantId: history snapshots survive
                  even when a variant is deleted later. */
               variantId: item.variantId,
               variantTitle: item.variantTitle,
            })),
         },
      },
   })
}

interface CheckoutRequest {
   addressId: string
   city: string
   discountCode: string
   shippingMethodId: string | null
   items: CartLine[]
}

/* Validates everything the customer submitted before any inventory is touched. */
async function loadCheckoutRequest(
   userId: string,
   body: OrderBody
): Promise<CheckoutRequest | NextResponse> {
   const addressId = typeof body.addressId === 'string' ? body.addressId : null
   if (!addressId) {
      return new NextResponse('A valid shipping address is required', {
         status: 400,
      })
   }

   const address = await prisma.address.findFirst({
      where: { id: addressId, userId },
      select: { id: true, city: true },
   })
   if (!address)
      return new NextResponse('Shipping address not found', { status: 404 })

   const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
         items: {
            include: {
               product: {
                  select: {
                     price: true,
                     discount: true,
                     isAvailable: true,
                     stock: true,
                     status: true,
                     _count: { select: { variants: true } },
                  },
               },
               variant: {
                  include: {
                     optionValues: {
                        include: { optionValue: { select: { value: true } } },
                     },
                  },
               },
            },
         },
      },
   })
   if (!cart?.items?.length) {
      return new NextResponse('Your cart is empty', { status: 400 })
   }

   /* Variant rows that cannot be sold (forged variant, deleted variant, a
      variant product added without picking a variant) are dropped here; if
      that empties the sellable set the cart is treated as empty/changed. */
   const items: CartLine[] = []
   for (const row of cart.items) {
      const line = normalizeCartRow(row)
      if (line) items.push(line)
   }
   if (items.length === 0) {
      return new NextResponse(
         'One or more products are unavailable or have insufficient stock',
         { status: 409 }
      )
   }
   if (items.some((item) => isUnavailableCartLine(item))) {
      return new NextResponse(
         'One or more products are unavailable or have insufficient stock',
         {
            status: 409,
         }
      )
   }

   return {
      addressId,
      city: address.city,
      discountCode:
         typeof body.discountCode === 'string' ? body.discountCode.trim() : '',
      shippingMethodId:
         typeof body.shippingMethodId === 'string'
            ? body.shippingMethodId
            : null,
      items,
   }
}

function isUniqueViolation(error: unknown) {
   return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
   )
}

function orderErrorResponse(error: unknown): NextResponse {
   if (error instanceof Error) {
      const respond = orderErrorResponses.get(error.message)
      if (respond) return respond()
   }
   console.error('[ORDERS_POST]', error)
   return new NextResponse('Internal error', { status: 500 })
}

function parseIdempotencyKey(body: {
   idempotencyKey?: unknown
}): { valid: true; key: string | null } | { valid: false } {
   if (typeof body.idempotencyKey !== 'string') {
      return { valid: true, key: null }
   }
   return IDEMPOTENCY_KEY_PATTERN.test(body.idempotencyKey)
      ? { valid: true, key: body.idempotencyKey }
      : { valid: false }
}

export async function POST(req: Request) {
   let requestUserId: string | null = null
   let requestKey: string | null = null
   try {
      const userId = req.headers.get('X-USER-ID')
      requestUserId = userId
      if (!userId) return new NextResponse('Unauthorized', { status: 401 })

      const verdict = await consume(
         limitKey('orders-post', clientIp(req), userId),
         CHECKOUT_POLICY
      )
      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

      const banned = await rejectBannedUser(userId)
      if (banned) return banned

      const body = await readOrderBody(req)
      if (!body) return invalidOrderRequest()

      const parsedKey = parseIdempotencyKey(body)
      if (!parsedKey.valid) return invalidOrderRequest()
      const idempotencyKey = parsedKey.key
      requestKey = idempotencyKey

      // A retry with the same key returns its original order before reserving
      // inventory or consuming a discount code again.
      if (idempotencyKey) {
         const existingOrder = await findOrderByIdempotencyKey(
            userId,
            idempotencyKey
         )
         if (existingOrder)
            return NextResponse.json(existingOrder, { status: 200 })
      }

      const checkout = await loadCheckoutRequest(userId, body)
      if (checkout instanceof NextResponse) return checkout

      const order = await prisma.$transaction((tx) =>
         createOrderInTransaction(tx, {
            userId,
            idempotencyKey,
            ...checkout,
            now: new Date(),
         })
      )

      // Keep the cart until payment is verified by Tabapay.
      return NextResponse.json(order, { status: 201 })
   } catch (error) {
      // A concurrent request may win the unique-key race after both requests
      // passed the initial lookup. The losing transaction rolls back all
      // inventory/coupon changes; return the winner's committed order.
      const raced =
         requestUserId && requestKey && isUniqueViolation(error)
            ? await findOrderByIdempotencyKey(requestUserId, requestKey)
            : null
      if (raced) return NextResponse.json(raced, { status: 200 })
      return orderErrorResponse(error)
   }
}
