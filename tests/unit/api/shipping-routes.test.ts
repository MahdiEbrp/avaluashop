import {
   DELETE as methodDELETE,
   PATCH as methodPATCH,
} from '@/app/api/admin/shipping-methods/[methodId]/route'
import {
   GET as adminGET,
   POST as adminPOST,
} from '@/app/api/admin/shipping-methods/route'
import { GET as shippingGET } from '@/app/api/shipping-methods/route'
import { GET as settingsGET } from '@/app/api/store-settings/route'

import { ADMIN, call, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

beforeEach(() => {
   silenceConsole()
})

describe('GET /api/shipping-methods', () => {
   it('returns active methods and only safe carrier fields', async () => {
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            id: 'sm1',
            code: 'post-standard',
            title: 'پست',
            description: null,
            type: 'FlatRate',
            amount: 30,
            freeAbove: null,
            allowedCities: [],
            carrier: {
               id: 'c1',
               code: 'Post',
               title: 'پست',
               isActive: false,
               credentialsEncrypted: 'secret',
            },
         },
      ])

      const response = await shippingGET(
         get({}, 'http://localhost/api/shipping-methods?city=تهران')
      )
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body[0]).toMatchObject({ id: 'sm1', available: true, amount: 30 })
      expect(JSON.stringify(body)).not.toContain('credentialsEncrypted')
      expect(prismaMock.shippingMethod.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ where: { isActive: true } })
      )
   })

   it('quotes a method whose carrier is in fake mode', async () => {
      /* The fake carrier prices by weight — 45,000 Toman plus 12,000 per
         kilogram, rounded up with a 1 kg floor — so a `Carrier` method can be
         priced without a live rate feed. Before the mode column existed this
         branch had no way to be reached outside production credentials. */
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            id: 'sm1',
            code: 'post-carrier',
            title: 'پست پیشتاز',
            description: null,
            type: 'CarrierCalculated',
            amount: 0,
            freeAbove: null,
            allowedCities: [],
            /* Both halves of `canOfferCarrierRate`: an active row *and* a linked
               carrier. Either alone would quote a rate the shop cannot honour. */
            carrierId: 'c1',
            carrier: {
               id: 'c1',
               code: 'Post',
               title: 'پست',
               isActive: true,
               mode: 'Fake',
               settings: {},
            },
         },
      ])

      const response = await shippingGET(
         get({}, 'http://localhost/api/shipping-methods?city=تهران')
      )
      const body = await response.json()

      expect(response.status).toBe(200)
      /* The storefront endpoint answers whether the method can be *offered*, and
         the carrier rate itself is priced at checkout from the cart weight — this
         route has no weight to quote with, so it reports the base amount and the
         `carrierRateAvailable` flag that the checkout reads. */
      expect(body[0]).toMatchObject({
         id: 'sm1',
         available: true,
         carrierRateAvailable: true,
         unavailableReason: null,
      })
   })

   it('lists a live carrier method as unavailable without losing the others', async () => {
      /* A live carrier has no rate integration yet, so its quote rejects. The
         rejection is contained per method — the checkout still receives the
         hand-priced method beside it, and the carrier one says why it cannot be
         chosen instead of silently disappearing. */
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            id: 'sm-carrier',
            code: 'post-carrier',
            title: 'پست پیشتاز',
            description: null,
            type: 'CarrierCalculated',
            amount: 0,
            freeAbove: null,
            allowedCities: [],
            carrierId: 'c1',
            carrier: {
               id: 'c1',
               code: 'Post',
               title: 'پست',
               isActive: true,
               mode: 'Live',
               settings: {},
            },
         },
         {
            id: 'sm-flat',
            code: 'flat',
            title: 'پیک',
            description: null,
            type: 'FlatRate',
            amount: 30_000,
            freeAbove: null,
            allowedCities: [],
            carrierId: null,
            carrier: null,
         },
      ])

      const response = await shippingGET(
         get({}, 'http://localhost/api/shipping-methods?city=تهران')
      )
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body).toHaveLength(2)
      expect(body[0]).toMatchObject({
         id: 'sm-carrier',
         available: false,
         unavailableReason: 'CARRIER_QUOTE_UNAVAILABLE',
      })
      expect(body[1]).toMatchObject({ id: 'sm-flat', available: true })
   })

   it('marks methods outside their city and live carrier quotes as unavailable', async () => {
      prismaMock.shippingMethod.findMany.mockResolvedValue([
         {
            id: 'sm1',
            type: 'FlatRate',
            amount: 10,
            freeAbove: null,
            allowedCities: ['تهران'],
            carrier: null,
         },
         {
            id: 'sm2',
            type: 'CarrierCalculated',
            amount: 0,
            freeAbove: null,
            allowedCities: [],
            carrier: null,
         },
      ])

      const response = await shippingGET(
         get({}, 'http://localhost/api/shipping-methods?city=کرج')
      )
      const body = await response.json()

      expect(body[0].unavailableReason).toBe('CITY_NOT_SUPPORTED')
      expect(body[1].unavailableReason).toBe('CARRIER_QUOTE_UNAVAILABLE')
   })

   it('answers 500 when the database is unavailable', async () => {
      prismaMock.shippingMethod.findMany.mockRejectedValue(new Error('down'))
      const shippingGETResult = await shippingGET(get())
      expect(shippingGETResult.status).toBe(500)
   })
})

describe('GET /api/store-settings', () => {
   it('returns persisted tax settings', async () => {
      prismaMock.storeSetting.findUnique.mockResolvedValue({
         taxEnabled: false,
         taxRate: 0.12,
         taxLabel: 'مالیات',
         currency: 'IRT',
      })

      const settingsGETResult = await settingsGET()
      await expect(settingsGETResult.json()).resolves.toEqual({
         taxEnabled: false,
         taxRate: 0.12,
         taxLabel: 'مالیات',
         currency: 'IRT',
      })
   })

   it('returns safe defaults before settings are initialized', async () => {
      prismaMock.storeSetting.findUnique.mockResolvedValue(null)

      const settingsGETResult2 = await settingsGET()
      await expect(settingsGETResult2.json()).resolves.toMatchObject({
         taxEnabled: true,
         taxRate: 0.09,
         currency: 'IRT',
      })
   })

   it('answers 500 when the database is unavailable', async () => {
      prismaMock.storeSetting.findUnique.mockRejectedValue(new Error('down'))
      const settingsGETResult3 = await settingsGET()
      expect(settingsGETResult3.status).toBe(500)
   })
})

describe('admin shipping method routes', () => {
   it('requires a verified admin session', async () => {
      const adminGETResult = await adminGET(get())
      expect(adminGETResult.status).toBe(401)
      const adminPOSTResult = await adminPOST(json({}))
      expect(adminPOSTResult.status).toBe(401)
      const methodPATCHResult = await methodPATCH(
         json({ isActive: false }),
         call({ methodId: 'sm1' })
      )
      expect(methodPATCHResult.status).toBe(401)
      const methodDELETEResult = await methodDELETE(
         get(),
         call({ methodId: 'sm1' })
      )
      expect(methodDELETEResult.status).toBe(401)
   })

   it('lists methods in display order', async () => {
      prismaMock.shippingMethod.findMany.mockResolvedValue([{ id: 'sm1' }])
      const adminGETResult2 = await adminGET(get(ADMIN))
      expect(adminGETResult2.status).toBe(200)
      expect(prismaMock.shippingMethod.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
         })
      )
   })

   it('validates and creates a normalized method', async () => {
      prismaMock.shippingMethod.create.mockResolvedValue({ id: 'sm1' })
      const response = await adminPOST(
         json(
            {
               code: 'post-standard',
               title: 'پست پیشتاز',
               type: 'FlatRate',
               amount: 25_000,
               allowedCities: [' تهران ', 'تهران'],
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.shippingMethod.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            code: 'post-standard',
            amount: 25_000,
            allowedCities: ['تهران'],
            isActive: true,
            sortOrder: 0,
         }),
      })
   })

   it('requires a threshold for a FreeAbove method', async () => {
      const response = await adminPOST(
         json(
            {
               code: 'free-over',
               title: 'ارسال رایگان',
               type: 'FreeAbove',
               /* Required by the schema, so it must be present for the *threshold*
                  rule to be the thing that fails. */
               amount: 0,
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      expect(prismaMock.shippingMethod.create).not.toHaveBeenCalled()
   })

   it('stores a blank description as null too', async () => {
      /* The panel sends `''` when the field was cleared, and `null` when it was
         never there. Both mean the same thing to the customer: nothing to show. */
      prismaMock.shippingMethod.create.mockResolvedValue({ id: 'sm1' })

      await adminPOST(
         json(
            {
               code: 'flat',
               title: 'پیک',
               type: 'FlatRate',
               amount: 30_000,
               description: ' '.repeat(3),
            },
            ADMIN
         )
      )

      expect(prismaMock.shippingMethod.create).toHaveBeenCalledWith({
         data: expect.objectContaining({ description: null }),
      })
   })

   it('stores the threshold on a FreeAbove method', async () => {
      /* The one type that keeps its `freeAbove`; every other type stores null, or
         the pricing would apply a promotion the operator never configured. */
      prismaMock.shippingMethod.create.mockResolvedValue({ id: 'sm1' })

      await adminPOST(
         json(
            {
               code: 'free-over',
               title: 'ارسال رایگان',
               type: 'FreeAbove',
               amount: 0,
               freeAbove: 500_000,
            },
            ADMIN
         )
      )

      expect(prismaMock.shippingMethod.create).toHaveBeenCalledWith({
         data: expect.objectContaining({ freeAbove: 500_000 }),
      })
   })

   it('stores an omitted description as null, not as an empty string', async () => {
      /* "Absent" and "blank" have to stay the same thing, or the panel renders an
         empty paragraph where it should render nothing. */
      prismaMock.shippingMethod.create.mockResolvedValue({ id: 'sm1' })

      await adminPOST(
         json(
            { code: 'flat', title: 'پیک', type: 'FlatRate', amount: 30_000 },
            ADMIN
         )
      )

      expect(prismaMock.shippingMethod.create).toHaveBeenCalledWith({
         data: expect.objectContaining({ description: null }),
      })
   })

   it('refuses a threshold on a method that does not use one', async () => {
      /* The mirror of the carrier rule: a flat-rate row with a `freeAbove` would
         show a promotion the pricing never applies. */
      const response = await adminPOST(
         json(
            {
               code: 'flat',
               title: 'پیک',
               type: 'FlatRate',
               amount: 30_000,
               freeAbove: 500_000,
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'FREE_THRESHOLD_NOT_APPLICABLE',
      })
   })

   it('answers 409 for a duplicate code', async () => {
      prismaMock.shippingMethod.create.mockRejectedValue(
         Object.assign(new Error('duplicate'), { code: 'P2002' })
      )

      const response = await adminPOST(
         json(
            { code: 'flat', title: 'پیک', type: 'FlatRate', amount: 30_000 },
            ADMIN
         )
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_CODE_EXISTS',
      })
   })

   it('answers 500 for any other write failure, with its stable code', async () => {
      prismaMock.shippingMethod.create.mockRejectedValue(new Error('DB_DOWN'))

      const response = await adminPOST(
         json(
            { code: 'flat', title: 'پیک', type: 'FlatRate', amount: 30_000 },
            ADMIN
         )
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'SHIPPING_METHOD_SAVE_FAILED',
      })
   })

   it('requires a carrier for a CarrierCalculated method', async () => {
      /* Without a carrier there is nothing to quote, and a row priced at its
         stored amount would ship for free. */
      const response = await adminPOST(
         json(
            {
               code: 'post-carrier',
               title: 'پست پیشتاز',
               type: 'CarrierCalculated',
               amount: 0,
            },
            ADMIN
         )
      )

      /* One stable code, not the raw validation detail: the panel shows the
         message, and the specific field is not part of the API contract. */
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_SHIPPING_METHOD',
      })
      expect(prismaMock.shippingMethod.create).not.toHaveBeenCalled()
   })

   it('refuses a carrier on a method that is not carrier-priced', async () => {
      /* A flat-rate method with a carrier attached is a contradiction: the panel
         would show a carrier the price ignores, and the checkout would disagree
         with the panel about which rate applies. */
      const response = await adminPOST(
         json(
            {
               code: 'flat',
               title: 'پیک',
               type: 'FlatRate',
               amount: 30_000,
               carrierId: 'c1',
            },
            ADMIN
         )
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_SHIPPING_METHOD',
      })
      expect(prismaMock.shippingMethod.create).not.toHaveBeenCalled()
   })

   it('creates a CarrierCalculated method with its carrier', async () => {
      prismaMock.shippingMethod.create.mockResolvedValue({ id: 'sm1' })

      const response = await adminPOST(
         json(
            {
               code: 'post-carrier',
               title: 'پست پیشتاز',
               type: 'CarrierCalculated',
               amount: 0,
               /* Padded on purpose: the schema trims, so this is what proves the
                  truthy side of the normalisation is reachable. */
               description: '  تحویل ۳ روز کاری  ',
               carrierId: 'c1',
            },
            ADMIN
         )
      )

      expect(response.status).toBe(201)
      expect(prismaMock.shippingMethod.create).toHaveBeenCalledWith({
         data: expect.objectContaining({
            carrierId: 'c1',
            description: 'تحویل ۳ روز کاری',
         }),
      })
   })

   it('rejects invalid or malformed method data', async () => {
      const adminPOSTResult2 = await adminPOST(
         json(
            { code: 'Bad Code', title: 'x', type: 'FlatRate', amount: 1 },
            ADMIN
         )
      )
      expect(adminPOSTResult2.status).toBe(400)
      const malformed = new Request(
         'http://localhost/api/admin/shipping-methods',
         {
            method: 'POST',
            headers: ADMIN,
            body: '{',
         }
      )
      const adminPOSTResult3 = await adminPOST(malformed)
      expect(adminPOSTResult3.status).toBe(400)
   })

   it('rejects duplicate codes', async () => {
      prismaMock.shippingMethod.create.mockRejectedValue({ code: 'P2002' })
      const response = await adminPOST(
         json(
            {
               code: 'post-standard',
               title: 'پست',
               type: 'FlatRate',
               amount: 10,
            },
            ADMIN
         )
      )
      expect(response.status).toBe(409)
   })

   it('patches a method and rejects a missing method', async () => {
      prismaMock.shippingMethod.findUnique.mockResolvedValue({
         id: 'sm1',
         type: 'FlatRate',
         freeAbove: null,
      })
      prismaMock.shippingMethod.update.mockResolvedValue({
         id: 'sm1',
         isActive: false,
      })
      const response = await methodPATCH(
         json({ isActive: false }, ADMIN),
         call({ methodId: 'sm1' })
      )
      expect(response.status).toBe(200)

      prismaMock.shippingMethod.findUnique.mockResolvedValue(null)
      const methodPATCHResult2 = await methodPATCH(
         json({ isActive: false }, ADMIN),
         call({ methodId: 'missing' })
      )
      expect(methodPATCHResult2.status).toBe(404)
   })

   it('requires a threshold when switching to free-above', async () => {
      prismaMock.shippingMethod.findUnique.mockResolvedValue({
         id: 'sm1',
         type: 'FlatRate',
         freeAbove: null,
      })
      const methodPATCHResult3 = await methodPATCH(
         json({ type: 'FreeAbove' }, ADMIN),
         call({ methodId: 'sm1' })
      )
      expect(methodPATCHResult3.status).toBe(400)
   })

   it('soft-disables a method so historical orders remain intact', async () => {
      prismaMock.shippingMethod.findUnique.mockResolvedValue({ id: 'sm1' })
      prismaMock.shippingMethod.update.mockResolvedValue({
         id: 'sm1',
         isActive: false,
      })
      const response = await methodDELETE(get(ADMIN), call({ methodId: 'sm1' }))
      expect(response.status).toBe(200)
      expect(prismaMock.shippingMethod.update).toHaveBeenCalledWith({
         where: { id: 'sm1' },
         data: { isActive: false },
      })
   })

   it('answers 500 when persistence fails', async () => {
      prismaMock.shippingMethod.findMany.mockRejectedValue(new Error('down'))
      const adminGETResult3 = await adminGET(get(ADMIN))
      expect(adminGETResult3.status).toBe(500)
   })
})
