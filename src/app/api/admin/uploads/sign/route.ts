import { forbidden } from '@/lib/require-permission'
import { signCloudinaryUpload } from '@/lib/cloudinary'
import {
   ADMIN_WRITE_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const signRequestSchema = z.object({
   paramsToSign: z
      .record(z.string(), z.union([z.string(), z.number(), z.undefined()]))
      .optional(),
})

export async function POST(req: Request) {
   const actor = adminId(req)
   if (!actor) {
      return forbidden()
   }

   const verdict = await consume(
      limitKey('admin-upload-sign', clientIp(req), actor),
      ADMIN_WRITE_POLICY
   )
   if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)

   try {
      const body = signRequestSchema.parse(await req.json())
      const signed = signCloudinaryUpload(body.paramsToSign)

      return NextResponse.json(signed, {
         status: 200,
         headers: { 'Cache-Control': 'no-store' },
      })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_UPLOAD_SIGN_REQUEST' },
            { status: 400 }
         )
      }
      if (
         error instanceof Error &&
         error.message === 'CLOUDINARY_CREDENTIALS_NOT_CONFIGURED'
      ) {
         return NextResponse.json(
            { message: 'CLOUDINARY_CREDENTIALS_NOT_CONFIGURED' },
            { status: 503 }
         )
      }
      console.error('[ADMIN_UPLOADS_SIGN_POST]', error)
      return NextResponse.json(
         { message: 'UPLOAD_SIGN_FAILED' },
         { status: 500 }
      )
   }
}
