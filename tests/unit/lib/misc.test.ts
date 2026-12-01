import { omitUser } from '@/lib/omit'
import { generateSerial } from '@/lib/serial'
import { avaluaTableFeatures } from '@/lib/table-features'
import { getTweets } from '@/lib/twitter'
import { PrismaPg } from '@prisma/adapter-pg'

import { present } from '../support/assert'

/** The global and client shapes this file pokes at, typed without `any`. */
const globalState = globalThis as typeof globalThis & { prisma?: unknown }
interface Probe {
   options?: {
      adapter?: {
         config?: { connectionString?: string }
         connectionString?: string
      }
   }
}

describe('omitUser', () => {
   it('drops the named keys without mutating the source', () => {
      const user = { id: 'u1', email: 'a@b.co', OTP: '12345', name: 'Ada' }

      expect(omitUser(user, 'OTP')).toEqual({
         id: 'u1',
         email: 'a@b.co',
         name: 'Ada',
      })
      expect(user.OTP).toBe('12345')
   })

   it('drops several keys at once', () => {
      const user = {
         id: 'u1',
         email: 'a@b.co',
         OTP: '1',
         emailUnsubscribeToken: 't',
      }

      expect(omitUser(user, 'OTP', 'emailUnsubscribeToken')).toEqual({
         id: 'u1',
         email: 'a@b.co',
      })
   })

   it('returns an equivalent object when nothing is dropped', () => {
      const user = { id: 'u1' }

      expect(omitUser(user)).toEqual({ id: 'u1' })
      expect(omitUser(user)).not.toBe(user)
   })
})

describe('generateSerial', () => {
   it('defaults to one 5-digit numeric segment', () => {
      const serial = generateSerial({})
      expect(serial).toMatch(/^\d{5}$/)
   })

   it('produces one segment per batch item', () => {
      const serial = generateSerial({ batchCount: 3, batchSize: 4 })
      const segments = serial.split('-')

      expect(segments).toHaveLength(3)
      for (const segment of segments) expect(segment).toMatch(/^\d{4}$/)
   })

   it('produces uppercase alphanumerics when asked', () => {
      const serial = generateSerial({ alphanumeric: true, batchSize: 8 })
      expect(serial).toMatch(/^[0-9A-Z]{8}$/)
   })

   it('pads short random draws up to the requested size', () => {
      vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(
         (array) => {
            ;(array as Uint32Array)[0] = 0
            return array
         }
      )

      expect(generateSerial({ alphanumeric: true, batchSize: 6 })).toBe(
         '000000'
      )
      expect(generateSerial({ batchSize: 6 })).toBe('000000')
   })

   it('is unique across a small batch in practice', () => {
      const serials = new Set(
         Array.from({ length: 50 }, () => generateSerial({ batchSize: 10 }))
      )
      expect(serials.size).toBe(50)
   })
})

describe('avaluaTableFeatures', () => {
   it('registers the row models the tables rely on', () => {
      expect(avaluaTableFeatures).toHaveProperty('filteredRowModel')
      expect(avaluaTableFeatures).toHaveProperty('paginatedRowModel')
   })
})

/* The module captures its configuration at import time, so each test that
   cares about env imports it fresh. */
const load = async () => {
   vi.resetModules()
   return await import('@/lib/google')
}

describe('google oauth', () => {
   it('builds a consent URL with scopes, state parameter, and configured client id', async () => {
      process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID = 'client-123'
      process.env.NEXT_PUBLIC_GOOGLE_OAUTH_REDIRECT_URL =
         'http://localhost:3000/cb'
      const { getGoogleURL, generateOAuthState } = await load()

      const explicitState = generateOAuthState()
      expect(explicitState.length).toBeGreaterThanOrEqual(40)

      const url = new URL(getGoogleURL(explicitState))
      expect(url.origin + url.pathname).toBe(
         'https://accounts.google.com/o/oauth2/v2/auth'
      )
      expect(url.searchParams.get('client_id')).toBe('client-123')
      expect(url.searchParams.get('redirect_uri')).toBe(
         'http://localhost:3000/cb'
      )
      expect(url.searchParams.get('state')).toBe(explicitState)
      expect(url.searchParams.get('response_type')).toBe('code')
      expect(url.searchParams.get('access_type')).toBe('offline')
      expect(url.searchParams.get('prompt')).toBe('consent')
      expect(url.searchParams.get('scope')).toContain('userinfo.email')
      expect(url.searchParams.get('scope')).toContain('userinfo.profile')

      const autoStateUrl = new URL(getGoogleURL())
      expect(autoStateUrl.searchParams.get('state')).toBeTruthy()
   })

   it('posts the exchange in the request body and returns the token payload', async () => {
      delete process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID
      delete process.env.NEXT_PUBLIC_GOOGLE_OAUTH_REDIRECT_URL
      delete process.env.GOOGLE_OAUTH_SECRET
      const { getGoogleTokens } = await load()
      const fetchMock = vi.fn().mockResolvedValue(
         Response.json(
            { access_token: 'at', id_token: 'it' },
            {
               headers: { 'content-type': 'application/json' },
            }
         )
      )
      vi.stubGlobal('fetch', fetchMock)

      await expect(getGoogleTokens({ code: 'the-code' })).resolves.toEqual({
         access_token: 'at',
         id_token: 'it',
      })

      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url)).toBe('https://oauth2.googleapis.com/token')
      expect(String(init.body)).toContain('grant_type=authorization_code')
      expect(String(init.body)).toContain('code=the-code')
      expect(init).toMatchObject({ method: 'POST' })
   })

   it('rethrows transport failures with the original message', async () => {
      process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID = 'cid'
      process.env.NEXT_PUBLIC_GOOGLE_OAUTH_REDIRECT_URL =
         'http://localhost:3000/cb'
      process.env.GOOGLE_OAUTH_SECRET = 'sec'
      const { getGoogleTokens } = await load()
      vi.stubGlobal(
         'fetch',
         vi.fn().mockRejectedValue(new Error('socket hang up'))
      )

      await expect(getGoogleTokens({ code: 'x' })).rejects.toThrow(
         'socket hang up'
      )
   })

   it('rethrows non-Error rejections as a generic message', async () => {
      const { getGoogleTokens } = await load()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue('nope'))

      await expect(getGoogleTokens({ code: 'x' })).rejects.toThrow(
         'Unknown error'
      )
   })

   it('fetches the profile with the bearer access token in Authorization header', async () => {
      const { getGoogleUser } = await load()
      const fetchMock = vi.fn().mockResolvedValue(
         Response.json(
            { email: 'a@b.co' },
            {
               headers: { 'content-type': 'application/json' },
            }
         )
      )
      vi.stubGlobal('fetch', fetchMock)

      await expect(
         getGoogleUser({ id_token: 'id', access_token: 'ac' })
      ).resolves.toEqual({ email: 'a@b.co' })

      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url)).toBe(
         'https://www.googleapis.com/oauth2/v2/userinfo?alt=json'
      )
      expect(init.headers.Authorization).toBe('Bearer ac')
   })

   it('logs and rethrows profile failures', async () => {
      const { getGoogleUser } = await load()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('bad token')))
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      await expect(
         getGoogleUser({ id_token: 'i', access_token: 'a' })
      ).rejects.toThrow('bad token')
      expect(errorSpy).toHaveBeenCalledWith('Failed to fetch user')
   })

   it('normalises non-Error profile failures', async () => {
      const { getGoogleUser } = await load()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(null))
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      await expect(
         getGoogleUser({ id_token: 'i', access_token: 'a' })
      ).rejects.toThrow('Unknown error')
   })
})

describe('getTweets', () => {
   afterEach(() => {
      vi.unstubAllGlobals()
      delete process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID
   })

   const payload = {
      data: [
         {
            id: 't1',
            text: 'hello',
            author_id: 'a1',
            attachments: { media_keys: ['m1'] },
            referenced_tweets: [{ id: 't0', type: 'quoted' }],
         },
         { id: 't0', text: 'original', author_id: 'a2' },
      ],
      includes: {
         users: [
            { id: 'a1', username: 'one' },
            { id: 'a2', username: 'two' },
         ],
         tweets: [{ id: 't0', text: 'original', author_id: 'a2' }],
         media: [{ media_key: 'm1', type: 'photo' }],
      },
   }

   it('returns an empty list without calling Twitter when there are no ids', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      await expect(getTweets([])).resolves.toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('expands authors, media and referenced tweets', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))

      const tweets = await getTweets(['t1', 't0'])

      /* Newest first: the module unshifts as it walks the payload. */
      expect(tweets).toHaveLength(2)
      const quoted = present(tweets[1])
      expect(quoted.id).toBe('t1')
      expect(quoted.author).toEqual({ id: 'a1', username: 'one' })
      expect(quoted.media).toEqual([{ media_key: 'm1', type: 'photo' }])
      /* `referenced_tweets` is `unknown` on the wire shape this test feeds in. */
      const referenced = (quoted.referenced_tweets ?? []) as {
         type: string
         id: string
      }[]
      expect(present(referenced[0])).toMatchObject({
         type: 'quoted',
         id: 't0',
      })
   })

   it('survives a tweet without attachments or references', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValue(
            Response.json({
               data: [{ id: 't9', text: 'plain', author_id: 'a1' }],
               includes: { users: [{ id: 'a1' }], tweets: [], media: [] },
            })
         )
      )

      const [tweet] = await getTweets(['t9'])

      expect(tweet.media).toEqual([])
      expect(tweet.referenced_tweets).toEqual([])
   })

   it('returns an empty list when the API has no data', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})))

      await expect(getTweets(['t'])).resolves.toEqual([])
   })

   it('asks for the documented expansions', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: [] }))
      vi.stubGlobal('fetch', fetchMock)

      await getTweets(['a', 'b'])

      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url)).toContain('ids=a%2Cb')
      expect(init.headers.Authorization).toBe(
         `Bearer ${process.env.TWITTER_API_KEY}`
      )
   })
})

describe('lib/prisma', () => {
   afterEach(() => {
      vi.resetModules()
      delete globalState.prisma
   })

   it('creates one client with the pg adapter and reuses it', async () => {
      const { default: prisma } = await import('@/lib/prisma')
      const { default: again } = await import('@/lib/prisma')

      expect(prisma).toBe(again)
      expect(globalState.prisma).toBe(prisma)
      expect((prisma as unknown as Probe).options).toBeDefined()
   })

   it('omits every stored authentication secret by default', async () => {
      /* A forgotten `select` must never serialise an OTP hash or an
         administrator password hash; the sign-in routes opt in explicitly. */
      const { GLOBAL_SENSITIVE_OMIT } = await import('@/lib/prisma')

      expect(GLOBAL_SENSITIVE_OMIT.owner).toMatchObject({
         otpHash: true,
         passwordHash: true,
      })
      expect(GLOBAL_SENSITIVE_OMIT.user).toMatchObject({ otpHash: true })
      expect(GLOBAL_SENSITIVE_OMIT.author).toMatchObject({ otpHash: true })
   })

   it('wires the adapter with the pooled connection string', async () => {
      const { default: prisma } = await import('@/lib/prisma')
      const adapter = (prisma as unknown as Probe).options?.adapter

      expect(adapter).toBeInstanceOf(PrismaPg)
      expect(
         adapter?.config?.connectionString ?? adapter?.connectionString
      ).toBe(process.env.DATABASE_URL)
   })

   it('sizes the pool from DATABASE_POOL_MAX and ignores nonsense', async () => {
      /* A serverless platform starts many processes; the default is deliberately
         small and only an operator who knows their pooler may raise it. */
      const poolOf = async (raw?: string) => {
         if (raw) process.env.DATABASE_POOL_MAX = raw
         else delete process.env.DATABASE_POOL_MAX
         vi.resetModules()
         delete globalState.prisma
         const { default: prisma } = await import('@/lib/prisma')
         const adapter = (prisma as unknown as Probe).options?.adapter as {
            config?: { max?: number }
         }
         return adapter.config?.max
      }

      await expect(poolOf()).resolves.toBe(10)
      await expect(poolOf('40')).resolves.toBe(40)
      /* Out of range, zero, and garbage all fall back to the default. */
      await expect(poolOf('0')).resolves.toBe(10)
      await expect(poolOf('500')).resolves.toBe(10)
      await expect(poolOf('many')).resolves.toBe(10)

      delete process.env.DATABASE_POOL_MAX
   })
})
