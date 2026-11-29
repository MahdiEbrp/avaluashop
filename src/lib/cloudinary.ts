import { createHash } from 'node:crypto'

import { ALLOWED_IMAGE_FORMATS, UPLOAD_FOLDER } from './cloudinary-url'

export {
   ALLOWED_IMAGE_FORMATS,
   MAX_UPLOAD_FILE_BYTES,
   UPLOAD_FOLDER,
   isSafeMediaUrl,
   mediaUrlSchema,
} from './cloudinary-url'

const SIGNABLE_KEYS = new Set([
   'allowed_formats',
   'custom_coordinates',
   'eager',
   'folder',
   'public_id',
   'source',
   'tags',
   'timestamp',
   'transformation',
   'upload_preset',
])

export interface SignedUploadConfig {
   signature: string
   timestamp: number
   apiKey: string
   cloudName: string
   folder: string
   allowedFormats: string
}

/**
 * Produces a server-side Cloudinary upload signature restricted to safe image
 * formats and the application's upload folder.
 */
export function signCloudinaryUpload(
   rawParams: Record<string, string | number | undefined> = {},
   nowSeconds = Math.floor(Date.now() / 1000)
): SignedUploadConfig {
   const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim()
   const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
   const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim()

   if (!cloudName || !apiKey || !apiSecret) {
      throw new Error('CLOUDINARY_CREDENTIALS_NOT_CONFIGURED')
   }

   const timestamp =
      typeof rawParams.timestamp === 'number' && rawParams.timestamp > 0
         ? Math.floor(rawParams.timestamp)
         : nowSeconds

   const enforcedParams: Record<string, string> = {}
   for (const [key, val] of Object.entries(rawParams)) {
      if (SIGNABLE_KEYS.has(key) && val !== undefined && val !== '') {
         enforcedParams[key] = String(val)
      }
   }

   enforcedParams.timestamp = String(timestamp)
   enforcedParams.folder = UPLOAD_FOLDER
   enforcedParams.allowed_formats = ALLOWED_IMAGE_FORMATS.join(',')

   const serialized = Object.keys(enforcedParams)
      .toSorted((a, b) => a.localeCompare(b))
      .map((key) => `${key}=${enforcedParams[key]}`)
      .join('&')

   const signature = createHash('sha256')
      .update(`${serialized}${apiSecret}`)
      .digest('hex')

   return {
      signature,
      timestamp,
      apiKey,
      cloudName,
      folder: UPLOAD_FOLDER,
      allowedFormats: enforcedParams.allowed_formats,
   }
}
