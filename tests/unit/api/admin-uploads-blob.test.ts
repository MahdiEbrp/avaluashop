import { sealSecretValue } from '@/lib/app-secrets'

import { handleUploadMock, resetBlobStub } from '../../stubs/vercel-blob'
import {
   POST as blobPOST,
   callbackUrl,
} from '@/app/api/admin/uploads/blob/route'

import { ADMIN, USER, json, mockUserReads, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

const TOKEN_REQUEST = (pathname: string) => ({
   type: 'blob.generate-client-token' as const,
   payload: { pathname, clientPayload: null },
})

const COMPLETED = {
   type: 'blob.upload-completed' as const,
   payload: {
      blob: {
         url: 'https://store1.public.blob.vercel-storage.com/avalunashop/abc12345.png',
         pathname: 'avalunashop/abc12345.png',
         contentType: 'image/png',
         contentDisposition: 'inline',
      },
      tokenPayload: '{}',
   },
}

const GOOD_KEY = 'avalunashop/abc12345.png'

beforeEach(() => {
   silenceConsole()
   resetBlobStub()
   mockUserReads(prismaMock, null)
})

afterEach(() => {
   vi.unstubAllEnvs()
})

describe('POST /api/admin/uploads/blob', () => {
   it('refuses a token request with no admin header', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), USER))

      expect(response.status).toBe(403)
      expect(handleUploadMock).not.toHaveBeenCalled()
   })

   it('refuses a body that is not JSON', async () => {
      const response = await blobPOST(
         new Request('http://localhost/api/admin/uploads/blob', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: '{bad',
         })
      )

      expect(response.status).toBe(400)
   })

   it('uses a token saved in the panel when the variable is absent', async () => {
      /* The key manager seals values with the encryption key; this test writes
         the row the way `PUT /api/admin/secrets` does. */
      process.env.APP_SETTINGS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
         'base64'
      )
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')
      prismaMock.appSecret.findUnique.mockResolvedValue({
         key: 'blob-read-write-token',
         isActive: true,
         valueEncrypted: sealSecretValue(
            'blob-read-write-token',
            'token-from-the-panel'
         ),
      })

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))

      expect(response.status).toBe(200)
      const options = handleUploadMock.mock.calls[0][0] as { token: string }
      expect(options.token).toBe('token-from-the-panel')
   })

   it('still trades on the variable when the secret table is unreadable', async () => {
      prismaMock.appSecret.findUnique.mockRejectedValue(
         new Error('relation does not exist')
      )
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))

      expect(response.status).toBe(200)
   })

   it('answers 503 when the store token is missing', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'BLOB_CREDENTIALS_NOT_CONFIGURED',
      })
      expect(handleUploadMock).not.toHaveBeenCalled()
   })

   it('refuses a pathname outside the app folder or with a wrong extension', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      for (const bad of [
         'other/abc12345.png',
         'avalunashop/abc12345.svg',
         'avalunashop/abc12345.html',
         'avalunashop/../../secret.png',
         'avalunashop/a/b12345678.png',
      ]) {
         const response = await blobPOST(json(TOKEN_REQUEST(bad), ADMIN))

         expect(response.status, bad).toBe(400)
         await expect(response.json()).resolves.toEqual({
            message: 'UNSUPPORTED_IMAGE_FORMAT',
         })
      }

      expect(handleUploadMock).not.toHaveBeenCalled()
   })

   it('mints a token for a well-formed key and pins the callback to the app origin', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
      vi.stubEnv('NEXT_PUBLIC_URL', 'https://shop.example.ir')

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         type: 'blob.generate-client-token',
         clientToken: 'tok',
      })

      const options = handleUploadMock.mock.calls[0][0] as {
         token: string
         onBeforeGenerateToken: (
            pathname: string
         ) => Promise<Record<string, unknown>>
      }
      expect(options.token).toBe('vercel_blob_store_secret')

      const config = await options.onBeforeGenerateToken(GOOD_KEY)
      expect(config).toMatchObject({
         allowedContentTypes: [
            'image/jpeg',
            'image/png',
            'image/webp',
            'image/avif',
         ],
         maximumSizeInBytes: 5 * 1024 * 1024,
         addRandomSuffix: false,
         allowOverwrite: false,
         callbackUrl: 'https://shop.example.ir/api/admin/uploads/blob',
      })
   })

   it('runs the no-op completion hook on both arms without writing anything', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))
      const tokenArm = handleUploadMock.mock.calls[0][0] as {
         onBeforeGenerateToken: (
            pathname: string
         ) => Promise<Record<string, unknown>>
         onUploadCompleted: () => Promise<void>
      }

      /* Tokens are minted lazily by the SDK; nothing is written until then. */
      await expect(tokenArm.onUploadCompleted()).resolves.toBeUndefined()

      handleUploadMock.mockResolvedValue({
         type: 'blob.upload-completed',
         response: 'ok',
      })
      await blobPOST(
         new Request('http://localhost/api/admin/uploads/blob', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(COMPLETED),
         })
      )

      const callbackArm = handleUploadMock.mock.calls[1][0] as {
         onBeforeGenerateToken: () => Promise<Record<string, unknown>>
         onUploadCompleted: () => Promise<void>
      }
      await expect(callbackArm.onBeforeGenerateToken()).resolves.toMatchObject({
         addRandomSuffix: false,
      })
      await expect(callbackArm.onUploadCompleted()).resolves.toBeUndefined()
      expect(prismaMock.user.create).not.toHaveBeenCalled()
   })

   it('answers the completion callback without a session, since Vercel has none', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
      handleUploadMock.mockResolvedValue({
         type: 'blob.upload-completed',
         response: 'ok',
      })

      /* No ADMIN headers: the callback carries a signed token instead. */
      const response = await blobPOST(
         new Request('http://localhost/api/admin/uploads/blob', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(COMPLETED),
         })
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         type: 'blob.upload-completed',
         response: 'ok',
      })
   })

   it('answers 400 when the token request body does not have the expected shape', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      /* `type` is right so it is treated as a token request, but the payload is
         unusable — the schema is what refuses it. */
      const response = await blobPOST(
         json({ type: 'blob.generate-client-token', payload: { pathname: 42 } }, ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'INVALID_UPLOAD_REQUEST',
      })
   })

   it('answers 400 when the callback signature does not verify', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
      handleUploadMock.mockRejectedValue(new Error('bad signature'))

      const response = await blobPOST(
         new Request('http://localhost/api/admin/uploads/blob', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(COMPLETED),
         })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'UPLOAD_CALLBACK_FAILED',
      })
   })

   it('answers 500 when the SDK fails while minting a token', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')
      handleUploadMock.mockRejectedValue(new Error('store unreachable'))

      const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'UPLOAD_TOKEN_FAILED',
      })
   })

   it('rate-limits a burst of token requests from one caller', async () => {
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_store_secret')

      /* `ADMIN_WRITE_POLICY` allows 60 a minute, so the burst has to reach
         one past that to prove the gate exists. */
      const statuses: number[] = []
      for (let attempt = 0; attempt < 61; attempt += 1) {
         const response = await blobPOST(json(TOKEN_REQUEST(GOOD_KEY), ADMIN))
         statuses.push(response.status)
      }

      expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true)
      expect(statuses.at(-1)).toBe(429)
   })

   it('falls back to the request origin when no app URL is configured', () => {
      vi.stubEnv('NEXT_PUBLIC_URL', '')

      expect(
         callbackUrl(
            new Request('https://avalunashop-git-x.vercel.app/api/admin/uploads/blob')
         )
      ).toBe(
         'https://avalunashop-git-x.vercel.app/api/admin/uploads/blob'
      )
   })
})
