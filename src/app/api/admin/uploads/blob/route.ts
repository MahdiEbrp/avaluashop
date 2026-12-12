import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

import { readSecret } from '@/lib/app-secrets'
import {
   MAX_UPLOAD_FILE_BYTES,
   UPLOAD_CONTENT_TYPES,
   blobUploadConfigured,
   isSafeBlobPathname,
} from '@/lib/cloudinary'
import {
   ADMIN_WRITE_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { forbidden } from '@/lib/require-permission'
import { adminId } from '@/lib/require-admin'

/**
 * The address Vercel calls back on once a browser upload finishes.
 *
 * It must be this deployment, not whatever `Host` the request carries: the
 * callback is the one leg of the flow with no session, so it is pinned to the
 * configured origin. A branch preview without `NEXT_PUBLIC_URL` falls back to
 * the request's own origin, which is that preview.
 */
export function callbackUrl(req: Request): string {
   const configured = process.env.NEXT_PUBLIC_URL?.trim()
   const base = configured || new URL(req.url).origin

   return new URL('/api/admin/uploads/blob', base).toString()
}

const tokenRequestSchema = z.object({
   type: z.literal('blob.generate-client-token'),
   payload: z.object({
      pathname: z.string().min(1).max(512),
      clientPayload: z.string().nullable().optional(),
      multipart: z.boolean().optional(),
   }),
})

/**
 * `handleUpload` answers two requests on one route: the browser asking for a
 * token, and Vercel reporting that a blob finished. The second arrives without
 * a session — it carries a signed token instead — so it is handled first and
 * only ever acknowledges; nothing is written from it.
 */
export async function POST(req: Request) {
   const body = (await req.json().catch(() => null)) as HandleUploadBody | null
   if (!body) {
      return NextResponse.json(
         { message: 'INVALID_UPLOAD_REQUEST' },
         { status: 400 }
      )
   }

   /* `HandleUploadBody` is a union with a literal `type` on both arms, so this
      is a plain comparison rather than a structural probe. */
   const isTokenRequest = body.type === 'blob.generate-client-token'

   /* A token saved in the panel wins over the variable, which is the whole
      point of the key manager: rotate it without a redeploy. `blobUploadConfigured`
      still gates the UI, so the two read the same two places. */
   const extraToken = await readSecret('blob-read-write-token').catch(
      () => null
   )
   const token = extraToken ?? process.env.BLOB_READ_WRITE_TOKEN

   if (!isTokenRequest) {
      try {
         const result = await handleUpload({
            body,
            request: req,
            token,
            /* No `await` is needed and the SDK wants a promise: the checks
               are all synchronous environment reads. */
            onBeforeGenerateToken: () =>
               Promise.resolve({
                  allowedContentTypes: [...UPLOAD_CONTENT_TYPES],
                  maximumSizeInBytes: MAX_UPLOAD_FILE_BYTES,
                  addRandomSuffix: false,
               }),
            onUploadCompleted: async () => {
               /* The product row records the URL on submit, as it does for
                  Cloudinary; there is nothing to persist here. */
            },
         })

         return NextResponse.json(result, { status: 200 })
      } catch (error) {
         console.error('[ADMIN_UPLOADS_BLOB_CALLBACK]', error)
         return NextResponse.json(
            { message: 'UPLOAD_CALLBACK_FAILED' },
            { status: 400 }
         )
      }
   }

   const actor = adminId(req)
   if (!actor) return forbidden()

   const verdict = await consume(
      limitKey('admin-upload-blob', clientIp(req), actor),
      ADMIN_WRITE_POLICY
   )
   if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

   if (!blobUploadConfigured() && !token) {
      return NextResponse.json(
         { message: 'BLOB_CREDENTIALS_NOT_CONFIGURED' },
         { status: 503 }
      )
   }

   try {
      const parsed = tokenRequestSchema.parse(body)

      /* The SDK signs the pathname the browser asked for and offers no rename,
         so the key is checked against the exact shape the app generates before
         a token exists. */
      if (!isSafeBlobPathname(parsed.payload.pathname)) {
         return NextResponse.json(
            { message: 'UNSUPPORTED_IMAGE_FORMAT' },
            { status: 400 }
         )
      }

      const result = await handleUpload({
         body,
         request: req,
         token,
         onBeforeGenerateToken: (pathname) =>
            Promise.resolve({
               allowedContentTypes: [...UPLOAD_CONTENT_TYPES],
               maximumSizeInBytes: MAX_UPLOAD_FILE_BYTES,
               addRandomSuffix: false,
               allowOverwrite: false,
               callbackUrl: callbackUrl(req),
               tokenPayload: JSON.stringify({ actor, pathname }),
            }),
         onUploadCompleted: async () => {
            /* See the note on the callback branch. */
         },
      })

      return NextResponse.json(result, {
         status: 200,
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_UPLOAD_REQUEST' },
            { status: 400 }
         )
      }
      console.error('[ADMIN_UPLOADS_BLOB_POST]', error)
      return NextResponse.json(
         { message: 'UPLOAD_TOKEN_FAILED' },
         { status: 500 }
      )
   }
}
