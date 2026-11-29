import { GET as addressGET } from '@/app/api/addresses/[addressId]/route'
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

   it('POST rejects an anonymous or banned caller, invalid payload, and >20 addresses', async () => {
      await expect(statusOf(addressesPOST(json({})))).resolves.toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      await expect(
         statusOf(
            addressesPOST(
               json(
                  {
                     address: 'Main St',
                     city: 'Tehran',
                     phone: '0912',
                     postalCode: '12345',
                  },
                  USER
               )
            )
         )
      ).resolves.toBe(403)

      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      await expect(statusOf(addressesPOST(json({}, USER)))).resolves.toBe(400)

      prismaMock.address.count.mockResolvedValueOnce(20)
      const capped = await addressesPOST(
         json(
            {
               address: 'Main St',
               city: 'Tehran',
               phone: '0912',
               postalCode: '12345',
            },
            USER
         )
      )
      expect(capped.status).toBe(409)
   })

   it('POST creates an address for the caller', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.count.mockResolvedValue(0)
      prismaMock.address.create.mockResolvedValue({ id: 'ad9' })

      const response = await addressesPOST(
         json(
            {
               address: 'Main St',
               city: 'Tehran',
               phone: '0912',
               postalCode: '12345',
            },
            USER
         )
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ id: 'ad9' })
      expect(prismaMock.address.create).toHaveBeenCalledWith({
         data: {
            user: { connect: { id: 'user-1' } },
            city: 'Tehran',
            address: 'Main St',
            phone: '0912',
            postalCode: '12345',
         },
      })
   })

   it('POST answers 500 on a database failure', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: false })
      prismaMock.address.count.mockResolvedValue(0)
      prismaMock.address.create.mockRejectedValue(new Error('down'))

      const addressesPOSTResult2 = await addressesPOST(
         json(
            {
               address: 'Main St',
               city: 'Tehran',
               phone: '0912',
               postalCode: '12345',
            },
            USER
         )
      )
      expect(addressesPOSTResult2.status).toBe(500)
   })
})

describe('GET /api/addresses/[addressId]', () => {
   it('rejects an anonymous caller', async () => {
      const response = await addressGET(get(), call({ addressId: 'ad1' }))

      expect(response.status).toBe(401)
   })

   it('rejects an empty id', async () => {
      const response = await addressGET(get(USER), call({ addressId: '' }))

      expect(response.status).toBe(400)
      expect(await response.text()).toBe('addressId is required')
   })

   it('returns the address', async () => {
      prismaMock.address.findUniqueOrThrow.mockResolvedValue({ id: 'ad1' })

      const response = await addressGET(get(USER), call({ addressId: 'ad1' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ id: 'ad1' })
   })

   it('answers 500 when the address is missing', async () => {
      prismaMock.address.findUniqueOrThrow.mockRejectedValue(new Error('P2025'))

      const addressGETResult = await addressGET(
         get(USER),
         call({ addressId: 'ad1' })
      )
      expect(addressGETResult.status).toBe(500)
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
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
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
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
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
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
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
      prismaMock.product.findUnique.mockResolvedValue({ id: 'p1' })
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

      const response = await emailDEL(json({ emailUnsubscribeToken: 'tok' }))

      await expect(response.json()).resolves.toEqual({
         email: 'a@b.co',
         isEmailSubscribed: false,
      })
      expect(prismaMock.user.update).toHaveBeenCalledWith({
         where: { emailUnsubscribeToken: 'tok' },
         data: { isEmailSubscribed: false },
         select: { email: true, isEmailSubscribed: true },
      })

      await expect(
         statusOf(emailDEL(json({ emailUnsubscribeToken: '' })))
      ).resolves.toBe(400)
   })

   it('DELETE answers 500 for an unknown token and 429 on flood', async () => {
      prismaMock.user.update.mockRejectedValue(new Error('P2025'))

      const emailDELResult = await emailDEL(
         json({ emailUnsubscribeToken: 'nope' })
      )
      expect(emailDELResult.status).toBe(500)

      for (let i = 0; i < 19; i += 1) {
         await emailDEL(json({ emailUnsubscribeToken: 'nope' }))
      }
      await expect(
         statusOf(emailDEL(json({ emailUnsubscribeToken: 'nope' })))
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
