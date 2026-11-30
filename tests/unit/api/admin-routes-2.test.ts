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
   GET as productsGET,
   POST as productsPOST,
} from '@/app/api/admin/products/route'
import {
   DELETE as userDEL,
   GET as userGET,
   PATCH as userPATCH,
} from '@/app/api/admin/users/[userId]/route'

import { ADMIN, call, get, json, prismaMock, silenceConsole } from './helpers'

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
      expect(productsGETResult.status).toBe(401)
      const productsPOSTResult = await productsPOST(json(validProduct))
      expect(productsPOSTResult.status).toBe(401)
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
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      prismaMock.product.create.mockResolvedValue({ id: 'p1' })

      const response = await productsPOST(json(validProduct, ADMIN))

      expect(response.status).toBe(201)
      expect(prismaMock.product.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               title: 'Runner',
               images: ['/runner.png'],
               stock: 5,
               brand: { connect: { id: 'br1' } },
               categories: { connect: { id: 'c1' } },
            }),
            include: { categories: true, brand: true },
         })
      )
   })

   it('POST rejects invalid product values and missing relations', async () => {
      const productsPOSTResult2 = await productsPOST(
         json({ ...validProduct, discount: 101 }, ADMIN)
      )
      expect(productsPOSTResult2.status).toBe(400)

      prismaMock.brand.findUnique.mockResolvedValue(null)
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
      const productsPOSTResult3 = await productsPOST(json(validProduct, ADMIN))
      expect(productsPOSTResult3.status).toBe(400)
   })

   it('POST creates a product without description and answers 500 on a database failure', async () => {
      prismaMock.brand.findUnique.mockResolvedValue({ id: 'br1' })
      prismaMock.category.findUnique.mockResolvedValue({ id: 'c1' })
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
      expect(productGETResult.status).toBe(401)
      const productDELResult = await productDEL(
         get(),
         call({ productId: 'p1' })
      )
      expect(productDELResult.status).toBe(401)
      const productPATCHResult = await productPATCH(
         json({}),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult.status).toBe(401)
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
      prismaMock.product.findUnique.mockResolvedValue({
         id: 'p1',
         price: 100,
         discount: 10,
         stock: 5,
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
      prismaMock.category.findUnique.mockResolvedValueOnce(null)
      const productPATCHResult7 = await productPATCH(
         json({ brandId: 'br1', categoryId: 'missing' }, ADMIN),
         call({ productId: 'p1' })
      )
      expect(productPATCHResult7.status).toBe(400)

      prismaMock.brand.findUnique.mockResolvedValueOnce({ id: 'br1' })
      prismaMock.category.findUnique.mockResolvedValueOnce({ id: 'c1' })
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
      expect(orderGETResult.status).toBe(401)
      const orderPATCHResult = await orderPATCH(
         json({}),
         call({ orderId: 'o1' })
      )
      expect(orderPATCHResult.status).toBe(401)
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
      expect(paymentGETResult.status).toBe(401)
      const paymentPATCHResult = paymentPATCH(
         json({ status: 'Paid' }),
         call({ paymentId: 'pay1' })
      )
      expect(paymentPATCHResult.status).toBe(401)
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
      const response = paymentPATCH(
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
      expect(userGETResult.status).toBe(401)
      const userPATCHResult = await userPATCH(json({}), call({ userId: 'u1' }))
      expect(userPATCHResult.status).toBe(401)
      const userDELResult = await userDEL(get(), call({ userId: 'u1' }))
      expect(userDELResult.status).toBe(401)
   })

   it('GET never selects the OTP or tokens', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })

      await userGET(get(ADMIN), call({ userId: 'u1' }))

      const [[args]] = prismaMock.user.findUnique.mock.calls as unknown as [
         [{ select: Record<string, boolean> }],
      ]

      expect(args.select).not.toHaveProperty('OTP')
      expect(args.select).not.toHaveProperty('emailUnsubscribeToken')
   })

   it('GET answers 404 for a missing user', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)

      const userGETResult2 = await userGET(get(ADMIN), call({ userId: 'x' }))
      expect(userGETResult2.status).toBe(404)
   })

   it('GET by id answers 500 on failure (admin users)', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('down'))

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
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
      prismaMock.user.update.mockResolvedValue({ id: 'u1', name: 'Ada' })

      const response = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )

      expect(response.status).toBe(200)
   })

   it('PATCH answers 404 for a missing user', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)

      const userPATCHResult4 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'x' })
      )
      expect(userPATCHResult4.status).toBe(404)
   })

   it('PATCH maps a unique-constraint violation to 409', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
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
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const userPATCHResult5 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult5.status).toBe(500)
   })

   it('PATCH answers 500 for a non-object rejection', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
      prismaMock.user.update.mockRejectedValue(null)

      const userPATCHResult6 = await userPATCH(
         json({ name: 'Ada' }, ADMIN),
         call({ userId: 'u1' })
      )
      expect(userPATCHResult6.status).toBe(500)
   })

   it('DELETE answers 404 for a missing user', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)

      const userDELResult2 = await userDEL(get(ADMIN), call({ userId: 'x' }))
      expect(userDELResult2.status).toBe(404)
   })

   it('DELETE refuses to erase a customer with orders', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
      prismaMock.order.count.mockResolvedValue(2)

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(409)
      expect(prismaMock.user.delete).not.toHaveBeenCalled()
   })

   it('DELETE removes a customer with no orders', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' })
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.user.delete.mockResolvedValue({ id: 'u1' })

      const response = await userDEL(get(ADMIN), call({ userId: 'u1' }))

      expect(response.status).toBe(200)
   })

   it('DELETE answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('down'))

      const userDELResult3 = await userDEL(get(ADMIN), call({ userId: 'u1' }))
      expect(userDELResult3.status).toBe(500)
   })
})
