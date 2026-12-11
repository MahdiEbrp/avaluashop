import {
   GET as orderGET,
   PATCH as orderPATCH,
} from '@/app/api/admin/orders/[orderId]/route'
import {
   GET as paymentGET,
   PATCH as paymentPATCH,
} from '@/app/api/admin/payments/[paymentId]/route'
import {
   DELETE as productDEL,
   GET as productGET,
   PATCH as productPATCH,
} from '@/app/api/admin/products/[productId]/route'
import {
   productCatalogInclude,
   GET as productsGET,
   POST as productsPOST,
} from '@/app/api/admin/products/route'
import {
   DELETE as userDEL,
   GET as userGET,
   PATCH as userPATCH,
} from '@/app/api/admin/users/[userId]/route'

import { mockUserReads, ADMIN, call, get, json, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/* The shipping email goes through `sendMail`; these tests assert on it, so the
   transport is a spy and never touches SMTP. */
const sendMail = vi.fn((_input: unknown) =>
   Promise.resolve({ delivered: true })
)
vi.mock('@/lib/mail', () => ({
   sendMail: (input: unknown) => sendMail(input),
}))

beforeEach(() => {
   silenceConsole()
})

describe('admin products', () => {
   const validProduct = {
      title: 'Runner',
      description: 'Lightweight',
      images: ['/runner.png'],
      price: 100,
      discount: 10,
      stock: 5,
      categoryId: 'c1',
      brandId: 'br1',
      isFeatured: true,
      isAvailable: true,
   }

   it('admin product list endpoints require a session', async () => {
      const productsGETResult = await productsGET(get())
      expect(productsGETResult.status).toBe(403)
      const productsPOSTResult = await productsPOST(json(validProduct))
      expect(productsPOSTResult.status).toBe(403)
   })

   it('GET filters by the many-to-many category and featured flag', async () => {
      prismaMock.product.findMany.mockResolvedValue([{ id: 'p1' }])

      const response = await productsGET(
         get(
            ADMIN,
            'http://localhost/api/admin/products?categoryId=c1&isFeatured=true'
         )
      )

      expect(response.status).toBe(200)
      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
         where: { categories: { some: { id: 'c1' } }, isFeatured: true },
         include: { categories: true, brand: true },
         orderBy: { createdAt: 'desc' },
      })
   })

   it('GET omits filters when query parameters are absent', async () => {
      prismaMock.product.findMany.mockResolvedValue([])

      await productsGET(get(ADMIN, 'http://localhost/api/admin/products'))

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
         where: {},
         include: { categories: true, brand: true },
         orderBy: { createdAt: 'desc' },
      })
   })

   it('GET list answers 500 on failure (admin products)', async () => {
      prismaMock.product.findMany.mockRejectedValue(new Error('down'))
      const productsGETResult2 = await productsGET(get(ADMIN))
      expect(productsGETResult2.status).toBe(500)
   })

   it('POST validates and creates a product with its required relations', async () => {
      prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.product.create.mockResolvedValue({ id: 'p1' })

      const response = await productsPOST(json(validProduct, ADMIN))

      expect(response.status).toBe(201)
      expect(prismaMock.product.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               title: 'Runner',
               images: ['/runner.png'],
               stock: 5,
               status: 'PUBLISHED',
               brand: { connect: { id: 'br1' } },
               categories: { connect: [{ id: 'c1' }] },
            }),
            include: productCatalogInclude,
         })
      )
   })

   it('POST rejects invalid product values and missing relations', async () => {
      const productsPOSTResult2 = await productsPOST(
         json({ ...validProduct, discount: 101 }, ADMIN)
      )
      expect(productsPOSTResult2.status).toBe(400)

      prismaMock.brand.findUnique.mockResolvedValue(null)
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      const productsPOSTResult3 = await productsPOST(json(validProduct, ADMIN))
      expect(productsPOSTResult3.status).toBe(400)
   })

   it('POST creates a product without description and answers 500 on a database failure', async () => {
      prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
      prismaMock.product.create.mockResolvedValueOnce({ id: 'p2' })
      const withoutDesc = { ...validProduct, description: undefined }
      const productsPOSTResult4 = await productsPOST(json(withoutDesc, ADMIN))
      expect(productsPOSTResult4.status).toBe(201)

      prismaMock.product.create.mockRejectedValueOnce(new Error('down'))
      const productsPOSTResult5 = await productsPOST(json(validProduct, ADMIN))
      expect(productsPOSTResult5.status).toBe(500)
   })

   it('single-product routes require a session', async () => {
      const productGETResult = await productGET(
         get(),
         call({ productId: 'p1' })
      )
      expect(productGETResult.status).toBe(403)
      const productDELResult = await productDEL(
         get(),
         call({ productId: 'p1' })
      )
      expect(productDELResult.status).toBe(403)
      const productPATCHResult = await productPATCH(
         json({}),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult.status).toBe(403)
   })

   it('GET returns the product or 404 for a missing row', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
      const productGETResult2 = await productGET(
         get(ADMIN),
         call({ productId: 'p1' })
      )
      expect(productGETResult2.status).toBe(200)

      prismaMock.product.findUnique.mockResolvedValue(null)
      const productGETResult3 = await productGET(
         get(ADMIN),
         call({ productId: 'missing' })
      )
      expect(productGETResult3.status).toBe(404)
      const productGETResult4 = await productGET(
         get(ADMIN),
         call({ productId: '' })
      )
      expect(productGETResult4.status).toBe(400)
   })

   it('GET by id answers 500 on failure (admin products)', async () => {
      prismaMock.product.findUnique.mockRejectedValue(new Error('down'))
      const productGETResult5 = await productGET(
         get(ADMIN),
         call({ productId: 'p1' })
      )
      expect(productGETResult5.status).toBe(500)
   })

   it('PATCH writes validated product fields', async () => {
      /* `categories` is part of the `existing` read because the publish gate
         asks about the links the save will leave behind, not only the ones the
         request mentions. */
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
         status: 'DRAFT',
         categories: [],
      })
      prismaMock.product.update.mockResolvedValue({ id: 'p1' })

      const response = await productPATCH(
         json(
            {
               title: 'Updated',
               price: 120,
               discount: 15,
               stock: 8,
               isAvailable: true,
            },
            ADMIN
         ),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.product.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'p1' },
            data: {
               title: 'Updated',
               price: 120,
               discount: 15,
               stock: 8,
               isAvailable: true,
            },
         })
      )
   })

   it('PATCH rejects a discount above price and a missing product', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
      })
      const productPATCHResult2 = await productPATCH(
         json({ price: 20, discount: 30 }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult2.status).toBe(400)

      prismaMock.product.findUnique.mockResolvedValue(null)
      const productPATCHResult3 = await productPATCH(
         json({ stock: 3 }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult3.status).toBe(404)
      const productPATCHResult4 = await productPATCH(
         json({ stock: 3 }, ADMIN),
         call({ productId: '' })
      )
      expect(productPATCHResult4.status).toBe(400)
   })

   it('PATCH validates brandId, categoryId, zero stock, and empty payloads', async () => {
      const productPATCHResult5 = await productPATCH(
         json({}, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult5.status).toBe(400)

      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
      })

      prismaMock.brand.findUnique.mockResolvedValueOnce(null)
      const productPATCHResult6 = await productPATCH(
         json({ brandId: 'missing' }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult6.status).toBe(400)

      prismaMock.brand.findUnique.mockResolvedValueOnce({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValueOnce([])
      const productPATCHResult7 = await productPATCH(
         json({ brandId: 'br1', categoryId: 'missing' }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult7.status).toBe(400)

      prismaMock.brand.findUnique.mockResolvedValueOnce({ id: 'br1' })
      prismaMock.category.findMany.mockResolvedValueOnce([{ id: 'c1' }])
      prismaMock.product.update.mockResolvedValueOnce({ id: 'p1' })
      const res = await productPATCH(
         json({ brandId: 'br1', categoryId: 'c1', stock: 0 }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(res.status).toBe(200)
      expect(prismaMock.product.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               brand: { connect: { id: 'br1' } },
               categories: { set: [{ id: 'c1' }] },
               isAvailable: false,
            }),
         })
      )
   })

   it('PATCH answers 500 on a database failure', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
      })
      prismaMock.product.update.mockRejectedValue(new Error('down'))
      const productPATCHResult8 = await productPATCH(
         json({ stock: 3 }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult8.status).toBe(500)
   })

   it('DELETE archives products that are still referenced', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
      prismaMock.orderItem.count.mockResolvedValue(1)
      prismaMock.product.update.mockResolvedValue({
         id: 'p1',
         isAvailable: false,
         stock: 0,
      })

      const response = await productDEL(get(ADMIN), call({ productId: 'p1' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toMatchObject({
         archived: true,
         stock: 0,
      })
      expect(prismaMock.product.delete).not.toHaveBeenCalled()
   })

   it('DELETE removes an unused product and handles missing ids', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
      prismaMock.product.delete.mockResolvedValue({ id: 'p1' })

      const response = await productDEL(get(ADMIN), call({ productId: 'p1' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ deleted: true })
      const productDELResult2 = await productDEL(
         get(ADMIN),
         call({ productId: '' })
      )
      expect(productDELResult2.status).toBe(400)
   })

   it('DELETE returns 404 for a missing product and 500 on failure', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null)
      const productDELResult3 = await productDEL(
         get(ADMIN),
         call({ productId: 'missing' })
      )
      expect(productDELResult3.status).toBe(404)

      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
      prismaMock.product.delete.mockRejectedValue(new Error('down'))
      const productDELResult4 = await productDEL(
         get(ADMIN),
         call({ productId: 'p1' })
      )
      expect(productDELResult4.status).toBe(500)
   })
})

describe('admin orders', () => {
   it('requires a session', async () => {
      const orderGETResult = await orderGET(get(), call({ orderId: 'o1' }))
      expect(orderGETResult.status).toBe(403)
      const orderPATCHResult = await orderPATCH(
         json({}),
         call({ orderId: 'o1' })
      )
      expect(orderPATCHResult.status).toBe(403)
   })

   it('GET returns the order or 404', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      const orderGETResult2 = await orderGET(
         get(ADMIN),
         call({ orderId: 'o1' })
      )
      expect(orderGETResult2.status).toBe(200)

      prismaMock.order.findUnique.mockResolvedValue(null)
      const orderGETResult3 = await orderGET(
         get(ADMIN),
         call({ orderId: 'nope' })
      )
      expect(orderGETResult3.status).toBe(404)
   })

   it('GET by id answers 500 on failure (admin orders)', async () => {
      prismaMock.order.findUnique.mockRejectedValue(new Error('down'))

      const orderGETResult4 = await orderGET(
         get(ADMIN),
         call({ orderId: 'o1' })
      )
      expect(orderGETResult4.status).toBe(500)
   })

   it('PATCH validates the status enum and money fields', async () => {
      const response = await orderPATCH(
         json({ status: 'Teleported', shipping: -1, payable: 'abc' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'INVALID ORDER',
      })
   })

   it('PATCH accepts a nullable tracking number', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      prismaMock.order.update.mockResolvedValue({
         id: 'o1',
         shippingTrackingNumber: 'TRK-123',
      })

      const response = await orderPATCH(
         json({ shippingTrackingNumber: 'TRK-123' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: { shippingTrackingNumber: 'TRK-123' },
      })
   })

   it('PATCH rejects a tracking number longer than 100 characters', async () => {
      const response = await orderPATCH(
         json({ shippingTrackingNumber: 'x'.repeat(101) }, ADMIN),
         call({ orderId: 'o1' })
      )
      expect(response.status).toBe(400)
   })

   it('PATCH clears the tracking number when the operator empties the field', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      prismaMock.order.update.mockResolvedValue({
         id: 'o1',
         shippingTrackingNumber: null,
      })

      const response = await orderPATCH(
         json({ shippingTrackingNumber: ' '.repeat(3) }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: { shippingTrackingNumber: null },
      })
   })

   it('PATCH trims the tracking number before saving it', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      prismaMock.order.update.mockResolvedValue({ id: 'o1' })

      await orderPATCH(
         json({ shippingTrackingNumber: '  TRK-1  ' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(prismaMock.order.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: { shippingTrackingNumber: 'TRK-1' },
      })
   })

   it('PATCH accepts clearing an existing tracking number with null', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      prismaMock.order.update.mockResolvedValue({
         id: 'o1',
         shippingTrackingNumber: null,
      })

      const response = await orderPATCH(
         json({ shippingTrackingNumber: null }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: { shippingTrackingNumber: null },
      })
   })

   it('PATCH drops fields the order schema does not own', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 'o1' })
      prismaMock.order.update.mockResolvedValue({ id: 'o1' })

      const response = await orderPATCH(
         json({ shippingTrackingNumber: 'TRK-1', bogus: 1 }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.update).toHaveBeenCalledWith({
         where: { id: 'o1' },
         data: { shippingTrackingNumber: 'TRK-1' },
      })
   })

   it('PATCH rejects an empty patch', async () => {
      const response = await orderPATCH(
         json({}, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(400)
   })

   it('PATCH advances a paid order to shipped only with a tracking number', async () => {
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Processing',
            isPaid: true,
            shippingTrackingNumber: null,
         })
         /* The notification lookup, then the response body. */
         .mockResolvedValueOnce({
            number: 42,
            shippingTrackingNumber: 'TRK-1',
            user: { email: 'sara@example.com' },
         })
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Shipped',
            shippingTrackingNumber: 'TRK-1',
         })
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
         where: {
            id: 'o1',
            status: 'Processing',
            isPaid: true,
            shippingTrackingNumber: null,
         },
         data: { status: 'Shipped', shippingTrackingNumber: 'TRK-1' },
      })
      /* The customer learns the parcel is on its way, with the tracking code. */
      expect(sendMail).toHaveBeenCalledTimes(1)
      expect(sendMail).toHaveBeenCalledWith(
         expect.objectContaining({
            to: 'sara@example.com',
            html: expect.stringContaining('TRK-1'),
         })
      )
   })

   it('PATCH still reports success when the shipping email fails', async () => {
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Processing',
            isPaid: true,
            shippingTrackingNumber: null,
         })
         .mockResolvedValueOnce({
            number: 42,
            shippingTrackingNumber: 'TRK-1',
            user: { email: 'sara@example.com' },
         })
         .mockResolvedValueOnce({ id: 'o1', status: 'Shipped' })
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
      sendMail.mockRejectedValueOnce(new Error('MAIL_SMTP_TIMEOUT'))

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )

      /* The fulfilment is committed; a mail outage is logged, not surfaced. */
      expect(response.status).toBe(200)
   })

   it('PATCH skips the shipping email when the order row has vanished', async () => {
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Processing',
            isPaid: true,
            shippingTrackingNumber: null,
         })
         .mockResolvedValueOnce(null)
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(sendMail).not.toHaveBeenCalled()
   })

   it('PATCH survives a failing notification lookup', async () => {
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Processing',
            isPaid: true,
            shippingTrackingNumber: null,
         })
         .mockRejectedValueOnce(new Error('db down'))
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH refuses to mark an order paid directly', async () => {
      const response = await orderPATCH(
         json({ isPaid: true }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(400)
      expect(prismaMock.order.update).not.toHaveBeenCalled()
   })

   it('PATCH requires payment verification before shipping', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         status: 'Processing',
         isPaid: false,
         shippingTrackingNumber: null,
      })

      const response = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(409)
      expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
   })

   it('PATCH requires a tracking number before shipping', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         status: 'Processing',
         isPaid: true,
         shippingTrackingNumber: null,
      })

      const response = await orderPATCH(
         json({ status: 'Shipped' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(400)
      expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
   })

   it('PATCH rejects transitions outside the fulfilment workflow', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         status: 'Processing',
         isPaid: true,
         shippingTrackingNumber: null,
      })

      const response = await orderPATCH(
         json({ status: 'Delivered' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(409)
   })

   it('PATCH marks a shipped order completed when delivered', async () => {
      prismaMock.order.findUnique
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Shipped',
            isPaid: true,
            shippingTrackingNumber: 'TRK-1',
         })
         .mockResolvedValueOnce({
            id: 'o1',
            status: 'Delivered',
            isCompleted: true,
         })
      prismaMock.order.updateMany.mockResolvedValue({ count: 1 })

      const response = await orderPATCH(
         json({ status: 'Delivered' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
         where: {
            id: 'o1',
            status: 'Shipped',
            isPaid: true,
            shippingTrackingNumber: 'TRK-1',
         },
         data: { status: 'Delivered', isCompleted: true },
      })
   })

   it('PATCH rejects clearing the tracking number on a shipped or delivered order', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         status: 'Shipped',
         isPaid: true,
         shippingTrackingNumber: 'TRK-1',
      })

      const clearedOnShipped = await orderPATCH(
         json({ status: 'Shipped', shippingTrackingNumber: '' }, ADMIN),
         call({ orderId: 'o1' })
      )
      expect(clearedOnShipped.status).toBe(400)

      const clearedOnDeliver = await orderPATCH(
         json({ status: 'Delivered', shippingTrackingNumber: '' }, ADMIN),
         call({ orderId: 'o1' })
      )
      expect(clearedOnDeliver.status).toBe(400)
      expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
      expect(prismaMock.order.update).not.toHaveBeenCalled()
   })

   it('PATCH answers 409 when a concurrent edit changes the order state', async () => {
      prismaMock.order.findUnique.mockResolvedValue({
         id: 'o1',
         status: 'Processing',
         isPaid: true,
         shippingTrackingNumber: 'TRK-1',
      })
      prismaMock.order.updateMany.mockResolvedValue({ count: 0 })

      const response = await orderPATCH(
         json({ status: 'Shipped' }, ADMIN),
         call({ orderId: 'o1' })
      )

      expect(response.status).toBe(409)
   })

   it('PATCH answers 404 for a missing order', async () => {
      prismaMock.order.findUnique.mockResolvedValue(null)

      const orderPATCHResult2 = await orderPATCH(
         json({ shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )
      expect(orderPATCHResult2.status).toBe(404)
   })

   it('PATCH answers 500 on failure', async () => {
      prismaMock.order.findUnique.mockRejectedValue(new Error('down'))

      const orderPATCHResult3 = await orderPATCH(
         json({ shippingTrackingNumber: 'TRK-1' }, ADMIN),
         call({ orderId: 'o1' })
      )
      expect(orderPATCHResult3.status).toBe(500)
   })
})

describe('admin payments', () => {
   it('requires a session for reads and settlement attempts', async () => {
      const paymentGETResult = await paymentGET(
         get(),
         call({ paymentId: 'pay1' })
      )
      expect(paymentGETResult.status).toBe(403)
      /* `PATCH` stopped being synchronous when it started asking the database
         which sections the caller holds a role for. */
      const paymentPATCHResult = await paymentPATCH(
         json({ status: 'Paid' }),
         call({ paymentId: 'pay1' })
      )
      expect(paymentPATCHResult.status).toBe(403)
   })

   it('GET returns the payment or 404', async () => {
      prismaMock.payment.findUnique.mockResolvedValue({ id: 'pay1' })
      const paymentGETResult2 = await paymentGET(
         get(ADMIN),
         call({ paymentId: 'pay1' })
      )
      expect(paymentGETResult2.status).toBe(200)

      prismaMock.payment.findUnique.mockResolvedValue(null)
      const paymentGETResult3 = await paymentGET(
         get(ADMIN),
         call({ paymentId: 'x' })
      )
      expect(paymentGETResult3.status).toBe(404)
   })

   it('GET by id answers 500 on failure (admin payments)', async () => {
      prismaMock.payment.findUnique.mockRejectedValue(new Error('down'))

      const paymentGETResult4 = await paymentGET(
         get(ADMIN),
         call({ paymentId: 'pay1' })
      )
      expect(paymentGETResult4.status).toBe(500)
   })

   it.each([
      [{ status: 'Paid', isSuccessful: true }],
      [{ status: 'Failed' }],
      [{ payable: 1 }],
      [{ fee: 1 }],
      [{ status: 'Paid', refId: 'forged', cardHash: 'x' }],
   ])('rejects admin settlement mutation %o', async (body) => {
      const response = await paymentPATCH(
         json(body, ADMIN),
         call({ paymentId: 'pay1' })
      )

      expect(response.status).toBe(405)
      await expect(response.json()).resolves.toEqual({
         message: 'PAYMENT_SETTLEMENT_READ_ONLY',
      })
      expect(response.headers.get('allow')).toBe('GET')
      expect(prismaMock.payment.update).not.toHaveBeenCalled()
      expect(prismaMock.payment.findUnique).not.toHaveBeenCalled()
   })
})

describe('admin users', () => {
   it('requires a session', async () => {
      const userGETResult = await userGET(get(), call({ userId: 'u1' }))
      expect(userGETResult.status).toBe(403)
      const userPATCHResult = await userPATCH(json({}), call({ userId: 'u1' }))
      expect(userPATCHResult.status).toBe(403)
      const userDELResult = await userDEL(get(), call({ userId: 'u1' }))
      expect(userDELResult.status).toBe(403)
   })

   it('GET never selects the OTP or tokens', async () => {
      mockUserReads(prismaMock, { id: 'u1' })

      await userGET(get(ADMIN), call({ userId: 'u1' }))

      const [[args]] = prismaMock.user.findUnique.mock.calls as unknown as [
         [{ select: Record<string, boolean> }],
      ]

      expect(args.select).not.toHaveProperty('OTP')
      expect(args.select).not.toHaveProperty('emailUnsubscribeToken')
   })

   it('GET answers 404 for a missing user', async () => {
      /* `null` for the body's own read only. Clearing the whole mock would
         also zero the gate's lookup, and the route would answer 403 before it
         ever asked whether the user exists — a different test. */
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         return Promise.resolve(null)
      })

      const userGETResult2 = await userGET(get(ADMIN), call({ userId: 'x' }))
      expect(userGETResult2.status).toBe(404)
   })

   it('GET by id answers 500 on failure (admin users)', async () => {
      /* Only the body's read fails. A blanket rejection would also fail the
         gate, which answers 403 — a different test, and one that would pass
         even if the route had no error handling at all. */
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         return Promise.reject(new Error('down'))
      })

      const userGETResult3 = await userGET(get(ADMIN), call({ userId: 'u1' }))
      expect(userGETResult3.status).toBe(500)
   })

   it('PATCH validates the payload', async () => {
      const userPATCHResult2 = await userPATCH(
         json({ email: 'not-an-email' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult2.status).toBe(400)
      const userPATCHResult3 = await userPATCH(
         json({}, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult3.status).toBe(400)
   })

   it('PATCH updates an existing user', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', name: 'Ada' })

      const response = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH answers 404 for a missing user', async () => {
      mockUserReads(prismaMock, null)

      const userPATCHResult4 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'x' })
      )
      expect(userPATCHResult4.status).toBe(404)
   })

   it('PATCH records a ban as USER_BAN, not as a name edit', async () => {
      /* The audit trail is what an incident review reads. A ban logged as
         `UPDATE` hides the one row that matters. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', isBanned: true })

      const response = await userPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
      const actions = (
         prismaMock.auditLog.create.mock.calls as unknown as [
            { data: { action: string } },
         ][]
      ).map(([args]) => args.data.action)
      expect(actions).toContain('USER_BAN')
   })

   it('PATCH records an unban as USER_UNBAN', async () => {
      mockUserReads(prismaMock, { id: 'u1', isBanned: true })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', isBanned: false })

      const response = await userPATCH(
         json({ isBanned: false }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
      const actions = (
         prismaMock.auditLog.create.mock.calls as unknown as [
            { data: { action: string } },
         ][]
      ).map(([args]) => args.data.action)
      expect(actions).toContain('USER_UNBAN')
   })

   it('PATCH leaves the audit action plain when nothing about the ban moved', async () => {
      /* `isBanned: true` on an account already banned is a no-op for the ban
         flag; logging it as `USER_BAN` would claim an action nobody took. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: true })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', name: 'Ada' })

      await userPATCH(json({ name: 'Ada' }, ADMIN), call({ userId: 'u1' }))

      const actions = (
         prismaMock.auditLog.create.mock.calls as unknown as [
            { data: { action: string } },
         ][]
      ).map(([args]) => args.data.action)
      expect(actions).not.toContain('USER_BAN')
      expect(actions).not.toContain('USER_UNBAN')
   })

   /* The three ways the access rules can refuse a ban. They arrive through the
      PATCH path because that is where the rules are consulted for a customer
      record; the roles route asks the same function separately. */
   it.each([
      {
         name: 'refuses to ban the primary owner',
         reason: 'an untouchable owner is the only way back into a broken install',
         message: 'PRIMARY_OWNER_IMMUTABLE',
         install: { primaryOwnerId: 'u1' },
         owners: 1,
         actor: 'other-admin',
      },
      {
         name: 'refuses to strip the last owner',
         reason: 'one owner left; losing it locks the shop out of settings for good',
         message: 'LAST_OWNER',
         install: { primaryOwnerId: 'someone-else' },
         owners: 0,
         actor: 'other-admin',
      },
      {
         name: 'refuses to let an administrator take their own access away',
         reason: 'the session is the one being revoked, so the recovery is a support call',
         message: 'SELF_ACCESS_CHANGE',
         install: { primaryOwnerId: 'someone-else' },
         owners: 1,
         actor: 'u1',
      },
   ])('$name', async ({ install, owners, actor, message, reason }) => {
      expect(reason).toBeTruthy()
      /* The gate must report the same id the request carries, or the route
         answers 403 before the access rules are ever consulted. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false }, actor)
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'owner' }])
      prismaMock.installationState.findUnique.mockResolvedValue(install)
      prismaMock.userRole.count.mockResolvedValue(owners)

      const response = await userPATCH(
         json({ isBanned: true }, { 'X-USER-ID': actor, 'X-USER-ROLE': 'admin' }),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(message === 'LAST_OWNER' ? 409 : 403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message })
      )
   })

   it('PATCH accepts a phone with no email, and vice versa', async () => {
      /* The contact rule is «at least one way to reach them». The refine has
         three arms: no email, no phone, or both — asserting the pair is what
         keeps a later edit from quietly requiring both again. */
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.user.update.mockResolvedValue({ id: 'u1' })

      const phoneOnly = await userPATCH(
         json({ phone: '09121234567' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(phoneOnly.status).toBe(200)

      const emailOnly = await userPATCH(
         json({ email: 'a@b.co' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(emailOnly.status).toBe(200)

      /* Both cleared is the shape the refine exists to refuse. */
      const neither = await userPATCH(
         json({ email: '', phone: '' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(neither.status).toBe(400)
   })

   it('PATCH writes an audit row even for a first change', async () => {
      /* `changes: before ? {...} : ...` — the `before` read is used by the diff.
         When the row is a customer the route still records what was written, so
         an incident review can see it. */
      mockUserReads(prismaMock, { id: 'u1', name: 'Ada', email: null, phone: null, isBanned: false })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', name: 'Ada' })

      const response = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.auditLog.create).toHaveBeenCalled()
   })

   it('PATCH proceeds on a customer without a `installationState` row', async () => {
      /* A freshly-installed shop before the wizard writes the row: the access
         rules must treat that as «no primary owner» rather than throwing. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false })
      prismaMock.installationState.findUnique.mockResolvedValue(null)
      prismaMock.user.update.mockResolvedValue({ id: 'u1', isBanned: true })

      const response = await userPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH refuses an account that vanished between the reads', async () => {
      /* The gate answered, the body read answered, and then the lockout check
         asked again and found nothing. A named 404, not a null dereference in
         the access rules. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false })
      let calls = 0
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         calls += 1
         /* First read is the diff's `before`; the lockout read is the third. */
         if (calls >= 2) return Promise.resolve(null)
         return Promise.resolve({
            id: 'u1',
            name: 'Ada',
            email: null,
            phone: null,
            isBanned: false,
         })
      })

      const response = await userPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'USER NOT FOUND' })
      )
   })

   it('PATCH 404s when the diff read finds the row gone', async () => {
      /* The lockout check saw it a moment ago; a concurrent delete removed it
         before the audit diff could read it. 404 rather than a P2025 out of the
         transaction, which the client would show as «server error». */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false })
      let afterGate = 0
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         afterGate += 1
         if (afterGate >= 3) return Promise.resolve(null)
         return Promise.resolve({ id: 'u1', isBanned: false })
      })

      const response = await userPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(404)
   })

   it('PATCH treats a missing installation row as «no primary owner»', async () => {
      /* A shop whose install wizard has not written the row yet. The optional
         chain is what keeps the rules from throwing instead of refusing. */
      mockUserReads(prismaMock, { id: 'u1', isBanned: false })
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'support' }])
      prismaMock.installationState.findUnique.mockResolvedValue(null)
      prismaMock.userRole.count.mockResolvedValue(0)
      prismaMock.user.update.mockResolvedValue({ id: 'u1', isBanned: true })

      const response = await userPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH maps a unique-constraint violation to 409', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.user.update.mockRejectedValue(
         Object.assign(new Error('dup'), { code: 'P2002' })
      )

      const response = await userPATCH(
         json({ email: 'a@b.co' }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toMatchObject({
         message: 'EMAIL OR PHONE ALREADY IN USE',
      })
   })

   it('PATCH answers 500 for anything else', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const userPATCHResult5 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult5.status).toBe(500)
   })

   it('PATCH answers 500 for a non-object rejection', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.user.update.mockRejectedValue(null)

      const userPATCHResult6 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult6.status).toBe(500)
   })

   it('DELETE answers 404 for a missing user', async () => {
      mockUserReads(prismaMock, null)

      const userDELResult2 = await userDEL(get(ADMIN), call({ userId: 'x' }))
      expect(userDELResult2.status).toBe(404)
   })

   it('DELETE refuses to erase a customer with orders', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.order.count.mockResolvedValue(2)

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(409)
      expect(prismaMock.user.delete).not.toHaveBeenCalled()
   })

   it('DELETE removes a customer with no orders', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.user.delete.mockResolvedValue({ id: 'u1' })

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(200)
   })

   it('DELETE refuses to erase the primary owner', async () => {
      /* Same lock-out guard as a ban, on the path that is irreversible. */
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'owner' }])
      prismaMock.installationState.findUnique.mockResolvedValue({
         primaryOwnerId: 'u1',
      })
      prismaMock.userRole.count.mockResolvedValue(1)

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PRIMARY_OWNER_IMMUTABLE' })
      )
      expect(prismaMock.user.delete).not.toHaveBeenCalled()
   })

   it('DELETE refuses to erase the last owner', async () => {
      mockUserReads(prismaMock, { id: 'u1' })
      prismaMock.userRole.findMany.mockResolvedValue([{ roleId: 'owner' }])
      prismaMock.installationState.findUnique.mockResolvedValue({
         primaryOwnerId: 'someone-else',
      })
      prismaMock.userRole.count.mockResolvedValue(0)

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(409)
      expect(prismaMock.user.delete).not.toHaveBeenCalled()
   })

   it('DELETE answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         return Promise.reject(new Error('down'))
      })

      const userDELResult3 = await userDEL(get(ADMIN), call({ userId: 'u1' }))
      expect(userDELResult3.status).toBe(500)
   })
})

const stubRelations = () => {
   prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
   prismaMock.category.findMany.mockResolvedValue([{ id: 'c1' }])
   prismaMock.product.create.mockResolvedValue({ id: 'p1' })
   prismaMock.productOption.create.mockResolvedValue({ id: 'opt1' })
}

/* A required «رنگ» hung off c1. `categoryId`, `sortOrder` and the full
   attribute shape are load-bearing: the resolver places a link by the category
   it hangs off and reads every column it reports, so a partial row is dropped
   silently and the gate answers 200. */
const REQUIRED_ROW = {
   categoryId: 'c1',
   sortOrder: 0,
   isRequired: false,
   attribute: {
      id: 'a1',
      name: 'رنگ',
      key: 'rang',
      type: 'TEXT',
      unit: null,
      isRequired: true,
      isActive: true,
      isGlobal: false,
      isFilterable: false,
      showOnProductPage: true,
      groupId: null,
   },
}

describe('admin products — catalog sync', () => {
   const validProduct = {
      title: 'Runner',
      description: 'Lightweight',
      images: ['/runner.png'],
      price: 100,
      discount: 10,
      stock: 5,
      categoryId: 'c1',
      brandId: 'br1',
      isFeatured: true,
      isAvailable: true,
   }

   const colorOptionRow = {
      id: 'opt1',
      title: 'رنگ',
      sortOrder: 0,
      values: [{ id: 'val1', value: 'مشکی', colorCode: null, sortOrder: 0 }],
   }

   it('GET honours the status filter and rejects unknown statuses', async () => {
      prismaMock.product.findMany.mockResolvedValue([])

      const published = await productsGET(
         get(ADMIN, 'http://localhost/api/admin/products?status=PUBLISHED')
      )
      expect(published.status).toBe(200)
      expect(prismaMock.product.findMany).toHaveBeenLastCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({ status: 'PUBLISHED' }),
         })
      )

      /* An empty status means "no filter", not "parse error". */
      const blank = await productsGET(
         get(ADMIN, 'http://localhost/api/admin/products?status=')
      )
      expect(blank.status).toBe(200)
      expect(prismaMock.product.findMany).toHaveBeenLastCalledWith(
         expect.objectContaining({
            where: expect.not.objectContaining({ status: expect.anything() }),
         })
      )

      const bogus = await productsGET(
         get(ADMIN, 'http://localhost/api/admin/products?status=NOPE')
      )
      expect(bogus.status).toBe(500)
   })

   it('POST rejects the same MULTI_SELECT option twice instead of writing it twice', async () => {
      stubRelations()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         {
            id: 'def1',
            type: 'MULTI_SELECT',
            options: [{ id: 'opt-red' }, { id: 'opt-blue' }],
         },
      ])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               attributeValues: [
                  { definitionId: 'def1', optionIds: ['opt-red', 'opt-red'] },
               ],
            },
            ADMIN
         )
      )

      /* `ProductAttributeValue` is unique on (productId, definitionId,
         optionId), so writing the pair twice would come back as an opaque
         500 from the index. The repeated option is a bad request, and it is
         answered as one before any row is written. */
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({
         message: 'DUPLICATE_OPTION_SELECTION',
      })
      expect(prismaMock.productAttributeValue.createMany).not.toHaveBeenCalled()
   })

   it('POST rejects two drafts for the same attribute, which would collide on the key', async () => {
      stubRelations()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               attributeValues: [
                  { definitionId: 'def1', text: 'آلومینیوم' },
                  { definitionId: 'def1', text: 'پلاستیک' },
               ],
            },
            ADMIN
         )
      )

      /* An attribute has one value per product; a second draft is a client bug
         that would otherwise surface as a unique-index 500 mid-transaction. */
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({
         message: 'DUPLICATE_ATTRIBUTE_VALUE',
      })
      expect(prismaMock.productAttributeValue.createMany).not.toHaveBeenCalled()
   })

   it('POST still writes several distinct options of one MULTI_SELECT attribute', async () => {
      stubRelations()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         {
            id: 'def1',
            type: 'MULTI_SELECT',
            options: [{ id: 'opt-red' }, { id: 'opt-blue' }],
         },
      ])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               attributeValues: [
                  { definitionId: 'def1', optionIds: ['opt-red', 'opt-blue'] },
               ],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      /* The regression a `(productId, definitionId)` key would cause: the
         second option of the same attribute must remain writable. */
      expect(
         prismaMock.productAttributeValue.createMany.mock.calls[0][0].data
      ).toHaveLength(2)
   })

   it('POST syncs attribute values, options and variants in one transaction', async () => {
      stubRelations()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([colorOptionRow])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               attributeValues: [{ definitionId: 'def1', text: 'آلومینیوم' }],
               options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
               variants: [{ values: ['مشکی'], sku: 'S1', stock: 2 }],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.productAttributeValue.createMany).toHaveBeenCalledWith(
         expect.objectContaining({
            data: [
               expect.objectContaining({
                  productId: 'p1',
                  valueText: 'آلومینیوم',
               }),
            ],
         })
      )
      expect(prismaMock.productVariant.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               productId: 'p1',
               sku: 'S1',
               optionValues: { create: [{ optionValueId: 'val1' }] },
            }),
         })
      )
   })

   it('POST creates option axes without variants', async () => {
      stubRelations()
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([colorOptionRow])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.productOption.create).toHaveBeenCalled()
      expect(prismaMock.productVariant.create).not.toHaveBeenCalled()
   })

   it('POST rejects variants without option axes', async () => {
      stubRelations()
      prismaMock.productOption.findMany.mockResolvedValue([])

      const response = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               variants: [{ values: ['مشکی'] }],
            },
            ADMIN
         )
      )

      /* Variants need at least one axis to align their values with. */
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ message: 'VARIANT_SHAPE' })
   })

   it('POST answers 422 when a PUBLISHED product misses required attributes', async () => {
      stubRelations()
      prismaMock.categoryAttribute.findMany.mockResolvedValue([REQUIRED_ROW])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([])

      const response = await productsPOST(json(validProduct, ADMIN))

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({
         message: 'REQUIRED_ATTRIBUTES_MISSING',
         missing: ['رنگ'],
      })
   })

   it('POST maps sync errors: unknown variant values are 400, duplicate SKUs 409', async () => {
      stubRelations()
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([colorOptionRow])
      const unknownValue = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
               variants: [{ values: ['قرمز'] }],
            },
            ADMIN
         )
      )
      expect(unknownValue.status).toBe(400)
      expect(await unknownValue.json()).toEqual({
         message: 'VARIANT_VALUE_NOT_FOUND',
      })

      const duplicateSku = await productsPOST(
         json(
            {
               ...validProduct,
               status: 'DRAFT',
               options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }],
               variants: [
                  { values: ['مشکی'], sku: 'same' },
                  { values: ['مشکی'], sku: 'same' },
               ],
            },
            ADMIN
         )
      )
      expect(duplicateSku.status).toBe(409)
      expect(await duplicateSku.json()).toEqual({ message: 'DUPLICATE_SKU' })
   })

   it('POST 409s on unique-key races and 500s on other failures', async () => {
      stubRelations()
      prismaMock.product.create.mockRejectedValue({ code: 'P2002' })
      const race = await productsPOST(json(validProduct, ADMIN))
      expect(race.status).toBe(409)
      expect(await race.json()).toEqual({ message: 'SKU_ALREADY_EXISTS' })

      stubRelations()
      prismaMock.product.create.mockRejectedValue({ code: 'P2003' })
      const other = await productsPOST(json(validProduct, ADMIN))
      expect(other.status).toBe(500)
   })

   it('PATCH syncs attribute values on a draft, where the gate stays open', async () => {
      /* A draft is allowed to be incomplete — that is what a draft is — so the
         gate does not interrogate it. The name used to call this "without
         touching the status gate", which was true only because the gate ran on
         `status` being present in the body; it now runs on the product's
         resulting state, and this case passes because that state is DRAFT. */
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
         status: 'DRAFT',
         categories: [],
      })
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { id: 'def1', type: 'TEXT', options: [] },
      ])
      prismaMock.product.update.mockResolvedValue({ id: 'p1' })

      const response = await productPATCH(
         json(
            { attributeValues: [{ definitionId: 'def1', text: 'آلومینیوم' }] },
            ADMIN
         ),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.productAttributeValue.deleteMany).toHaveBeenCalledWith({
         where: { productId: 'p1' },
      })
      expect(prismaMock.productAttributeValue.createMany).toHaveBeenCalled()
   })

   it('PATCH creates option axes without variants', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
         status: 'DRAFT',
         categories: [],
         /* A real product row always carries these relations; the route reads
            the untouched half of the catalog state from them. */
         options: [],
         variants: [],
      })
      prismaMock.productOption.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([colorOptionRow])
      prismaMock.productOption.create.mockResolvedValue({ id: 'opt1' })
      prismaMock.product.update.mockResolvedValue({ id: 'p1' })

      const response = await productPATCH(
         json(
            { options: [{ title: 'رنگ', values: [{ value: 'مشکی' }] }] },
            ADMIN
         ),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.productOption.create).toHaveBeenCalled()
      expect(prismaMock.productVariant.create).not.toHaveBeenCalled()
   })

   it('PATCH maps sync errors: shape mismatches 400, duplicate SKUs 409', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
         status: 'DRAFT',
         categories: [],
         options: [],
         variants: [],
      })

      const shape = await productPATCH(
         json({ variants: [{ values: ['مشکی'] }] }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(shape.status).toBe(400)
      expect(await shape.json()).toEqual({ message: 'VARIANT_SHAPE' })

      const duplicateSku = await productPATCH(
         json(
            {
               variants: [
                  { values: ['مشکی'], sku: 'same' },
                  { values: ['سفید'], sku: 'same' },
               ],
            },
            ADMIN
         ),
         call({ productId: 'p1' })
      )
      expect(duplicateSku.status).toBe(409)
      expect(await duplicateSku.json()).toEqual({ message: 'DUPLICATE_SKU' })
   })

   it('PATCH answers 422 when publishing without required attributes', async () => {
      prismaMock.product.findUnique
         .mockResolvedValueOnce({
            id: 'p1',
            price: 100,
            discount: 10,
            stock: 5,
            status: 'DRAFT',
         })
         .mockResolvedValueOnce({ categories: [{ id: 'c1' }] })
      prismaMock.categoryAttribute.findMany.mockResolvedValue([REQUIRED_ROW])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([])

      const response = await productPATCH(
         json({ status: 'PUBLISHED' }, ADMIN),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({
         message: 'REQUIRED_ATTRIBUTES_MISSING',
         missing: ['رنگ'],
      })
   })

   it('PATCH tolerates a vanished product row when checking required attributes', async () => {
      prismaMock.product.findUnique
         .mockResolvedValueOnce({
            id: 'p1',
            price: 100,
            discount: 10,
            stock: 5,
            status: 'DRAFT',
         })
         /* The gate's category lookup finds nothing (concurrent delete):
            the fallback empty list keeps the gate from crashing. */
         .mockResolvedValueOnce(null)
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])
      prismaMock.product.update.mockResolvedValue({ id: 'p1' })

      const response = await productPATCH(
         json({ status: 'PUBLISHED' }, ADMIN),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH prefers the submitted category when checking required attributes', async () => {
      /* The product sits in c1 and the save moves it to c9, where «رنگ» is
         required. Judged against c1 the gate would pass; against c9 it must
         not. Both rows are handed to the resolver and only c9 is in the tree. */
      /* One shape answers every read: the `existing` row, the category links
         the save would leave, and the write's own lookups. */
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
         status: 'DRAFT',
         categories: [{ id: 'c9' }],
         options: [],
         variants: [],
      })
      /* c9 is the only category the product will be linked to, so this one row
         answers both callers: the write's existence check (one id requested,
         one row back) and the gate's resolver (all ids available). */
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c9', parentId: null },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         { ...REQUIRED_ROW },
         { ...REQUIRED_ROW, categoryId: 'c9' },
      ])
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([])
      prismaMock.product.update.mockResolvedValue({ id: 'p1' })

      const response = await productPATCH(
         json({ status: 'PUBLISHED', categoryId: 'c9' }, ADMIN),
         call({ productId: 'p1' })
      )

      expect(response.status).toBe(422)
      await expect(response.json()).resolves.toEqual({
         message: 'REQUIRED_ATTRIBUTES_MISSING',
         missing: ['رنگ'],
      })
   })
})
