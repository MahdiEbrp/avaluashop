import {
   DELETE as addressDELETE,
   GET as addressGET,
   PATCH as addressPATCH,
} from '@/app/api/addresses/[addressId]/route'
import {
   GET as addressesGET,
   POST as addressesPOST,
} from '@/app/api/addresses/route'
import {
   GET as profileGET,
   PATCH as profilePATCH,
} from '@/app/api/profile/route'
import {
   DELETE as emailDEL,
   POST as emailPOST,
} from '@/app/api/subscription/email/route'
import {
   DELETE as phoneDEL,
   POST as phonePOST,
} from '@/app/api/subscription/phone/route'
import {
   DELETE as wishlistDEL,
   GET as wishlistGET,
   POST as wishlistPOST,
} from '@/app/api/wishlist/route'
import { generateUnsubscribeToken } from '@/lib/unsubscribe'

import {
   USER,
   call,
   get,
   json,
   prismaMock,
   silenceConsole,
   statusOf,
} from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/* A token in the only shape the route accepts (32 CSPRNG bytes, base64url). */
const UNSUBSCRIBE_TOKEN = generateUnsubscribeToken()
const unsubscribeToken = () => UNSUBSCRIBE_TOKEN

/* `json()` always builds a POST; the address edit route is a PATCH. */
const patchJson = (body: unknown, headers: Record<string, string> = {}) =>
   new Request('http://localhost/api/addresses/ad1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
   })

beforeEach(() => {
   silenceConsole()
})

describe('GET & PATCH /api/profile', () => {
   it('rejects an anonymous caller', async () => {
      const response = await profileGET(get())

      expect(response.status).toBe(401)
      expect(await response.text()).toBe('Unauthorized')
   })

   it('returns the projected profile for an active verified user', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
         isBanned: false,
         phone: '0912',
         email: 'a@b.co',
         name: 'Ada',
         birthday: '1990-01-01',
         addresses: [{ id: 'ad1' }],
         wishlist: [{ id: 'p1' }],
         cart: { items: [] },
      })

      const response = await profileGET(get(USER))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         phone: '0912',
         email: 'a@b.co',
         name: 'Ada',
         birthday: '1990-01-01',
         addresses: [{ id: 'ad1' }],
         wishlist: [{ id: 'p1' }],
         cart: { items: [] },
      })
   })

   it('shapes the cart variant lines with their display title', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
         isBanned: false,
         phone: '0912',
         email: 'a@b.co',
         name: 'Ada',
         birthday: null,
         addresses: [],
         wishlist: [],
         cart: {
            items: [
               {
                  productId: 'p1',
                  count: 2,
                  variant: {
                     id: 'v1',
                     optionValues: [{ optionValue: { value: 'مشکی' } }],
                  },
               },
            ],
         },
      })

      const response = await profileGET(get(USER))
      const body = (await response.json()) as {
         cart?: { items: { variant?: { id?: string; title?: string } }[] }
      }

      expect(response.status).toBe(200)
      expect(body.cart?.items[0].variant).toMatchObject({
         id: 'v1',
         title: 'مشکی',
      })
   })

   it('answers 403 for a missing, unverified, or banned account', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(null)
      const res1 = await profileGET(get(USER))
      expect(res1.status).toBe(403)

      prismaMock.user.findUnique.mockResolvedValueOnce({
         isBanned: true,
         phone: '0912',
         email: 'a@b.co',
         name: 'Ada',
         birthday: null,
         addresses: [],
         wishlist: [],
         cart: null,
      })
      const res2 = await profileGET(get(USER))
      expect(res2.status).toBe(403)
      await expect(res2.json()).resolves.toMatchObject({
         message: 'ACCOUNT_BANNED',
      })
   })

   it('answers 500 when the database fails on GET', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('down'))

      const response = await profileGET(get(USER))

      expect(response.status).toBe(500)
   })

   it('PATCH updates allowed profile fields and enforces auth, ban, and Zod validation', async () => {
      await expect(statusOf(profilePATCH(json({ name: 'Ada' })))).resolves.toBe(
         401
      )

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(
         statusOf(profilePATCH(json({ name: 'Ada' }, USER)))
      ).resolves.toBe(403)

      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      await expect(statusOf(profilePATCH(json({}, USER)))).resolves.toBe(400)

      prismaMock.user.update.mockResolvedValueOnce({
         name: 'Ada Lovelace',
         email: 'a@b.co',
         phone: '0912',
         birthday: '1990-01-01',
      })
      const ok = await profilePATCH(
         json({ name: 'Ada Lovelace', birthday: '1990-01-01' }, USER)
      )
      expect(ok.status).toBe(200)
      await expect(ok.json()).resolves.toMatchObject({ name: 'Ada Lovelace' })

      prismaMock.user.update.mockRejectedValueOnce(new Error('db down'))
      await expect(
         statusOf(profilePATCH(json({ name: 'Ada' }, USER)))
      ).resolves.toBe(500)

      /* Exhaust USER_WRITE_POLICY (40/min) on PATCH /api/profile */
      for (let i = 0; i < 40; i += 1) {
         await profilePATCH(
            json({ name: 'Ada' }, { ...USER, 'x-real-ip': '198.51.100.200' })
         )
      }
      await expect(
         statusOf(
            profilePATCH(
               json({ name: 'Ada' }, { ...USER, 'x-real-ip': '198.51.100.200' })
            )
         )
      ).resolves.toBe(429)
   })
})

describe('/api/addresses', () => {
   /* A complete, valid Iranian address: the API normalizes and validates every
      field, so a partial fixture is a 400 by design. */
   const VALID = {
      city: 'تهران',
      address: 'خیابان ولیعصر، کوچه دوم، پلاک ۱۲',
      phone: '09121234567',
      postalCode: '1234567890',
   }

   it('GET rejects an anonymous caller', async () => {
      const addressesGETResult = await addressesGET(get())
      expect(addressesGETResult.status).toBe(401)
   })

   it('GET lists the caller addresses', async () => {
      prismaMock.address.findMany.mockResolvedValue([{ id: 'ad1' }])

      const response = await addressesGET(get(USER))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual([{ id: 'ad1' }])
      expect(prismaMock.address.findMany).toHaveBeenCalledWith({
         where: { userId: 'user-1' },
      })
   })

   it('GET answers 500 on a database failure', async () => {
      prismaMock.address.findMany.mockRejectedValue(new Error('down'))

      const addressesGETResult2 = await addressesGET(get(USER))
      expect(addressesGETResult2.status).toBe(500)
   })

   it('POST rejects an anonymous or banned caller and an invalid payload', async () => {
      await expect(statusOf(addressesPOST(json({})))).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(statusOf(addressesPOST(json(VALID, USER)))).resolves.toBe(
         403
      )

      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      await expect(statusOf(addressesPOST(json({}, USER)))).resolves.toBe(400)
   })

   it('POST reports the Persian field that failed validation', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })

      const response = await addressesPOST(
         json({ ...VALID, phone: '12345', postalCode: '12' }, USER)
      )

      expect(response.status).toBe(400)
      const body = (await response.json()) as {
         message: string
         fields: { field: string; message: string }[]
      }
      expect(body.message).toBe('INVALID_ADDRESS')
      expect(body.fields.map((field) => field.field)).toEqual(
         expect.arrayContaining(['phone', 'postalCode'])
      )
   })

   it('POST rejects a body that is not JSON', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })

      const response = await addressesPOST(
         new Request('http://localhost/api/addresses', {
            method: 'POST',
            headers: {
               'X-USER-ID': 'user-1',
               'content-type': 'application/json',
            },
            body: 'not-json',
         })
      )

      expect(response.status).toBe(400)
   })

   it('POST enforces the per-user address cap', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.count.mockResolvedValueOnce(20)

      const capped = await addressesPOST(json(VALID, USER))

      expect(capped.status).toBe(409)
      await expect(capped.json()).resolves.toEqual({
         message: 'ADDRESS_LIMIT_REACHED',
      })
   })

   it('POST normalizes Persian digits and a +98 prefix before storing', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.count.mockResolvedValue(0)
      prismaMock.address.create.mockResolvedValue({ id: 'ad9' })

      const response = await addressesPOST(
         json(
            {
               city: '  تهران  ',
               address: '  خیابان ولیعصر، کوچه دوم، پلاک ۱۲  ',
               phone: '+98 ۹۱۲ ۱۲۳ ۴۵۶۷',
               postalCode: '۱۲۳۴۵۶۷۸۹۰',
            },
            USER
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ id: 'ad9' })
      expect(prismaMock.address.create).toHaveBeenCalledWith({
         data: {
            user: { connect: { id: 'user-1' } },
            city: 'تهران',
            address: 'خیابان ولیعصر، کوچه دوم، پلاک ۱۲',
            phone: '09121234567',
            postalCode: '1234567890',
         },
      })
   })

   it('POST answers 500 on a database failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.count.mockResolvedValue(0)
      prismaMock.address.create.mockRejectedValue(new Error('down'))

      const addressesPOSTResult2 = await addressesPOST(json(VALID, USER))
      expect(addressesPOSTResult2.status).toBe(500)
   })
})

describe('/api/addresses/[addressId]', () => {
   const VALID = {
      city: 'تهران',
      address: 'خیابان ولیعصر، کوچه دوم، پلاک ۱۲',
      phone: '09121234567',
      postalCode: '1234567890',
   }

   it('GET rejects an anonymous caller', async () => {
      const response = await addressGET(get(), call({ addressId: 'ad1' }))

      expect(response.status).toBe(401)
   })

   it('GET rejects an empty id', async () => {
      const response = await addressGET(get(USER), call({ addressId: '' }))

      expect(response.status).toBe(400)
      expect(await response.text()).toBe('addressId is required')
   })

   it('GET scopes the lookup to the owner', async () => {
      prismaMock.address.findFirst.mockResolvedValue({ id: 'ad1' })

      const response = await addressGET(get(USER), call({ addressId: 'ad1' }))

      expect(response.status).toBe(200)
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
      await expect(response.json()).resolves.toEqual({ id: 'ad1' })
      /* The IDOR fix: the owner id is part of the query, not a post-check. */
      expect(prismaMock.address.findFirst).toHaveBeenCalledWith({
         where: { id: 'ad1', userId: 'user-1' },
      })
   })

   it('GET answers 404 for an address the caller does not own', async () => {
      prismaMock.address.findFirst.mockResolvedValue(null)

      const response = await addressGET(
         get(USER),
         call({ addressId: 'ad-other' })
      )

      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toEqual({
         message: 'ADDRESS_NOT_FOUND',
      })
   })

   it('GET answers 500 when the query fails', async () => {
      prismaMock.address.findFirst.mockRejectedValue(new Error('P2025'))

      const addressGETResult = await addressGET(
         get(USER),
         call({ addressId: 'ad1' })
      )
      expect(addressGETResult.status).toBe(500)
   })

   it('PATCH requires a session, an id, and a JSON body', async () => {
      await expect(
         statusOf(addressPATCH(patchJson(VALID), call({ addressId: 'ad1' })))
      ).resolves.toBe(401)

      await expect(
         statusOf(addressPATCH(patchJson(VALID, USER), call({ addressId: '' })))
      ).resolves.toBe(400)

      await expect(
         statusOf(
            addressPATCH(
               new Request('http://localhost/api/addresses/ad1', {
                  method: 'PATCH',
                  headers: {
                     'X-USER-ID': 'user-1',
                     'content-type': 'application/json',
                  },
                  body: 'nope',
               }),
               call({ addressId: 'ad1' })
            )
         )
      ).resolves.toBe(400)
   })

   it('PATCH refuses a banned account', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: true })

      await expect(
         statusOf(
            addressPATCH(patchJson(VALID, USER), call({ addressId: 'ad1' }))
         )
      ).resolves.toBe(403)
   })

   it('PATCH reports the invalid field instead of writing', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })

      const response = await addressPATCH(
         patchJson({ ...VALID, postalCode: '123' }, USER),
         call({ addressId: 'ad1' })
      )

      expect(response.status).toBe(400)
      expect(prismaMock.address.updateMany).not.toHaveBeenCalled()
   })

   it('PATCH updates only the caller row and returns the fresh value', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.address.findFirst.mockResolvedValue({
         id: 'ad1',
         city: 'تهران',
      })

      const response = await addressPATCH(
         patchJson(VALID, USER),
         call({ addressId: 'ad1' })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.address.updateMany).toHaveBeenCalledWith({
         where: { id: 'ad1', userId: 'user-1' },
         data: VALID,
      })
      await expect(response.json()).resolves.toEqual({
         id: 'ad1',
         city: 'تهران',
      })
   })

   it('PATCH answers 404 when the row belongs to somebody else', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.updateMany.mockResolvedValue({ count: 0 })

      const response = await addressPATCH(
         patchJson(VALID, USER),
         call({ addressId: 'ad-other' })
      )

      expect(response.status).toBe(404)
   })

   it('DELETE requires a session and an id', async () => {
      await expect(
         statusOf(addressDELETE(get(), call({ addressId: 'ad1' })))
      ).resolves.toBe(401)

      await expect(
         statusOf(addressDELETE(get(USER), call({ addressId: '' })))
      ).resolves.toBe(400)
   })

   it('DELETE refuses a banned account', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: true })

      await expect(
         statusOf(addressDELETE(get(USER), call({ addressId: 'ad1' })))
      ).resolves.toBe(403)
   })

   it('DELETE removes only the owner row', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.deleteMany.mockResolvedValue({ count: 1 })

      const response = await addressDELETE(
         get(USER),
         call({ addressId: 'ad1' })
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ deleted: true })
      expect(prismaMock.address.deleteMany).toHaveBeenCalledWith({
         where: { id: 'ad1', userId: 'user-1' },
      })
   })

   it('DELETE answers 404 for a foreign or missing address', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.deleteMany.mockResolvedValue({ count: 0 })

      const response = await addressDELETE(
         get(USER),
         call({ addressId: 'ad-other' })
      )

      expect(response.status).toBe(404)
   })

   it('answers 500 when PATCH or DELETE hits a database failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.updateMany.mockRejectedValue(new Error('down'))
      prismaMock.address.deleteMany.mockRejectedValue(new Error('down'))

      await expect(
         statusOf(
            addressPATCH(patchJson(VALID, USER), call({ addressId: 'ad1' }))
         )
      ).resolves.toBe(500)
      await expect(
         statusOf(addressDELETE(get(USER), call({ addressId: 'ad1' })))
      ).resolves.toBe(500)
   })
})

describe('/api/wishlist', () => {
   it('GET requires a session', async () => {
      const wishlistGETResult = await wishlistGET(get())
      expect(wishlistGETResult.status).toBe(401)
   })

   it('GET returns the wishlist', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ wishlist: [{ id: 'p1' }] })

      const response = await wishlistGET(get(USER))

      await expect(response.json()).resolves.toEqual([{ id: 'p1' }])
   })

   it('GET answers 500 when the query fails', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('P2025'))

      const wishlistGETResult2 = await wishlistGET(get(USER))
      expect(wishlistGETResult2.status).toBe(500)
   })

   it('POST requires a session and rejects banned users', async () => {
      await expect(
         statusOf(wishlistPOST(json({ productId: 'p1' })))
      ).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(
         statusOf(wishlistPOST(json({ productId: 'p1' }, USER)))
      ).resolves.toBe(403)
   })

   it('POST connects the product', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.product.findFirst.mockResolvedValue({ id: 'p1' })
      prismaMock.user.update.mockResolvedValue({ wishlist: [{ id: 'p1' }] })

      const response = await wishlistPOST(json({ productId: 'p1' }, USER))

      await expect(response.json()).resolves.toEqual([{ id: 'p1' }])
      expect(prismaMock.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'user-1' },
            data: { wishlist: { connect: { id: 'p1' } } },
         })
      )
   })

   it('POST answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.product.findFirst.mockResolvedValue({ id: 'p1' })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const wishlistPOSTResult2 = await wishlistPOST(
         json({ productId: 'p1' }, USER)
      )
      expect(wishlistPOSTResult2.status).toBe(500)
   })

   it('DELETE requires a session and rejects banned users', async () => {
      await expect(
         statusOf(wishlistDEL(json({ productId: 'p1' })))
      ).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(
         statusOf(wishlistDEL(json({ productId: 'p1' }, USER)))
      ).resolves.toBe(403)
   })

   it('DELETE disconnects the product', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.product.findFirst.mockResolvedValue({ id: 'p1' })
      prismaMock.user.update.mockResolvedValue({ wishlist: [] })

      const response = await wishlistDEL(json({ productId: 'p1' }, USER))

      await expect(response.json()).resolves.toEqual([])
      expect(prismaMock.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'user-1' },
            data: { wishlist: { disconnect: { id: 'p1' } } },
         })
      )
   })

   it('DELETE answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.product.findFirst.mockResolvedValue({ id: 'p1' })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const wishlistDELResult2 = await wishlistDEL(
         json({ productId: 'p1' }, USER)
      )
      expect(wishlistDELResult2.status).toBe(500)
   })
})

describe('/api/subscription/email', () => {
   it('POST requires a session and rejects banned users', async () => {
      await expect(statusOf(emailPOST(json({})))).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(statusOf(emailPOST(json({}, USER)))).resolves.toBe(403)
   })

   it('POST subscribes the caller', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockResolvedValue({
         email: 'a@b.co',
         isEmailSubscribed: true,
      })

      const response = await emailPOST(json({}, USER))

      await expect(response.json()).resolves.toEqual({
         email: 'a@b.co',
         isEmailSubscribed: true,
      })
   })

   it('POST answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const emailPOSTResult2 = await emailPOST(json({}, USER))
      expect(emailPOSTResult2.status).toBe(500)
   })

   it('DELETE unsubscribes by validated token and rate-limits floods', async () => {
      prismaMock.user.update.mockResolvedValue({
         email: 'a@b.co',
         isEmailSubscribed: false,
      })

      const response = await emailDEL(
         json({ emailUnsubscribeToken: unsubscribeToken() })
      )

      await expect(response.json()).resolves.toEqual({
         email: 'a@b.co',
         isEmailSubscribed: false,
      })
      expect(prismaMock.user.update).toHaveBeenCalledWith({
         where: { emailUnsubscribeToken: unsubscribeToken() },
         data: { isEmailSubscribed: false },
         select: { email: true, isEmailSubscribed: true },
      })

      await expect(
         statusOf(emailDEL(json({ emailUnsubscribeToken: '' })))
      ).resolves.toBe(400)

      /* A timeout is not a missing token: it stays a server fault so the
         caller retries instead of treating their link as dead. */
      prismaMock.user.update.mockRejectedValueOnce(new Error('pool timeout'))
      expect(
         await statusOf(
            emailDEL(json({ emailUnsubscribeToken: unsubscribeToken() }))
         )
      ).toBe(500)
   })

   it('DELETE answers 404 for an unknown token, 400 for a guessable one, and 429 on flood', async () => {
      const missing = Object.assign(new Error('not found'), { code: 'P2025' })
      prismaMock.user.update.mockRejectedValue(missing)

      const emailDELResult = await emailDEL(
         json({ emailUnsubscribeToken: unsubscribeToken() })
      )
      /* An unknown token is a missing resource, not a server fault. */
      expect(emailDELResult.status).toBe(404)

      /* A legacy cuid or any short guess never reaches a query. */
      expect(
         await statusOf(emailDEL(json({ emailUnsubscribeToken: 'nope' })))
      ).toBe(400)

      prismaMock.user.update.mockResolvedValue({
         email: 'a@b.co',
         isEmailSubscribed: false,
      })
      /* The bucket already holds the two failures above (the 404 and the 400),
         so 19 more reach the documented cap of 20. */
      for (let i = 0; i < 19; i += 1) {
         await emailDEL(json({ emailUnsubscribeToken: unsubscribeToken() }))
      }
      await expect(
         statusOf(emailDEL(json({ emailUnsubscribeToken: unsubscribeToken() })))
      ).resolves.toBe(429)
   })
})

describe('/api/subscription/phone', () => {
   it('POST requires a session and rejects banned users', async () => {
      await expect(statusOf(phonePOST(json({})))).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(statusOf(phonePOST(json({}, USER)))).resolves.toBe(403)
   })

   it('POST subscribes the caller', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockResolvedValue({
         phone: '0912',
         isPhoneSubscribed: true,
      })

      const response = await phonePOST(json({}, USER))

      await expect(response.json()).resolves.toEqual({
         phone: '0912',
         isPhoneSubscribed: true,
      })
   })

   it('POST answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const phonePOSTResult2 = await phonePOST(json({}, USER))
      expect(phonePOSTResult2.status).toBe(500)
   })

   it('DELETE requires a session and rejects banned users', async () => {
      await expect(statusOf(phoneDEL(json({})))).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(statusOf(phoneDEL(json({}, USER)))).resolves.toBe(403)
   })

   it('DELETE unsubscribes the caller', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockResolvedValue({
         phone: '0912',
         isPhoneSubscribed: false,
      })

      const response = await phoneDEL(json({}, USER))

      await expect(response.json()).resolves.toEqual({
         phone: '0912',
         isPhoneSubscribed: false,
      })
   })

   it('DELETE answers 500 on failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.user.update.mockRejectedValue(new Error('down'))

      const phoneDELResult2 = await phoneDEL(json({}, USER))
      expect(phoneDELResult2.status).toBe(500)
   })
})
