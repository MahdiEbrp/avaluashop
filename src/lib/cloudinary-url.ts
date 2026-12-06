import { z } from 'zod'

export const ALLOWED_IMAGE_FORMATS = [
   'jpg',
   'jpeg',
   'png',
   'webp',
   'avif',
] as const

export const MAX_UPLOAD_FILE_BYTES = 5 * 1024 * 1024
export const UPLOAD_FOLDER = 'avalunashop'

const SAFE_EXTENSION_PATTERN = /\.(?:jpe?g|png|webp|avif)$/i
const SAFE_LOCAL_PATH_PATTERN = /^\/[a-z0-9/_-]+\.(?:jpe?g|png|webp|avif)$/i
const CLOUDINARY_HOST = 'res.cloudinary.com'

/**
 * Whether the browser may mount Cloudinary's upload widget.
 *
 * `NEXT_PUBLIC_*` is inlined at build time, so this is decided when the bundle
 * is built, not per request. When Cloudinary is not configured the widget
 * throws during render and takes the whole route's React tree with it — an
 * optional integration must degrade to a disabled button instead.
 */
export function isCloudinaryUploadConfigured(): boolean {
   return Boolean(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim())
}

/**
 * Validates that an image URL is either:
 * 1. An HTTPS Cloudinary image delivery URL (`https://res.cloudinary.com/<cloud>/image/upload/...`)
 *    ending in an allowlisted raster/modern image extension (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`), or
 * 2. A clean same-origin static asset path (`/banner.jpg`) with no `..` or `//` segments.
 *
 * Explicitly blocks `.svg`, `.html`, `.pdf`, `javascript:`, `data:`, `http:`,
 * and untrusted external hosts.
 */
export function isSafeMediaUrl(value: string): boolean {
   const trimmed = value.trim()
   if (!trimmed || trimmed.length > 2048) return false

   if (trimmed.startsWith('/')) {
      if (trimmed.startsWith('//') || trimmed.includes('..')) return false
      return SAFE_LOCAL_PATH_PATTERN.test(trimmed)
   }

   let parsed: URL
   try {
      parsed = new URL(trimmed)
   } catch {
      return false
   }

   if (parsed.protocol !== 'https:' || parsed.hostname !== CLOUDINARY_HOST) {
      return false
   }
   if (parsed.username || parsed.password) return false

   let decodedPathname: string
   try {
      decodedPathname = decodeURIComponent(parsed.pathname)
   } catch {
      return false
   }
   if (decodedPathname.includes('..') || decodedPathname.includes('//')) {
      return false
   }

   const configuredCloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim()
   const segments = decodedPathname.split('/').filter(Boolean)
   // Expected: /<cloud_name>/image/upload/.../<asset>.<ext>
   if (segments.length < 4) return false
   if (configuredCloud && segments[0] !== configuredCloud) return false
   if (segments[1] !== 'image' || segments[2] !== 'upload') return false

   return SAFE_EXTENSION_PATTERN.test(decodedPathname)
}

export const mediaUrlSchema = z
   .string()
   .trim()
   .min(1)
   .max(2048)
   .refine(isSafeMediaUrl, 'UNSAFE_MEDIA_URL')
