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
 * Vercel Blob serves from `<store-id>.public.blob.vercel-storage.com`.
 *
 * The store id is fixed once the store exists, but it is not in the repo (it
 * lands in the deployment's environment), so the suffix is what identifies the
 * service. A store subdomain is a DNS label: no dots, so the pattern cannot be
 * widened to `evil-public.blob.vercel-storage.com.attacker.test`.
 */
const BLOB_HOST_PATTERN = /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/

/** The raster extensions the allowlist accepts, for callers that need a list. */
export const UPLOAD_CONTENT_TYPES = [
   'image/jpeg',
   'image/png',
   'image/webp',
   'image/avif',
] as const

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
 * Whether the browser may mount Vercel Blob's uploader.
 *
 * `NEXT_PUBLIC_BLOB_UPLOAD` is the switch that makes the form prefer Blob; the
 * token itself never reaches the client, and its absence is caught by the
 * server route rather than here. Turning the switch on without a token would
 * give every upload a 503, so the panel checks both.
 */
export function isBlobUploadConfigured(): boolean {
   return Boolean(
      process.env.NEXT_PUBLIC_BLOB_UPLOAD?.trim() ||
         process.env.BLOB_READ_WRITE_TOKEN?.trim()
   )
}

function isSafeCloudinaryUrl(parsed: URL): boolean {
   if (parsed.hostname !== CLOUDINARY_HOST) return false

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

function isSafeBlobUrl(parsed: URL): boolean {
   if (!BLOB_HOST_PATTERN.test(parsed.hostname)) return false
   if (parsed.search || parsed.hash) return false

   /* `decodeURIComponent` cannot throw on the paths a Blob store serves — they
      are its own keys — and a malformed escape would fail the pattern below
      anyway, so there is no separate catch here. */
   const decodedPathname = decodeURIComponent(parsed.pathname)
   if (decodedPathname.includes('..') || decodedPathname.includes('//')) {
      return false
   }
   if (!decodedPathname.includes(`/${UPLOAD_FOLDER}/`)) return false

   return SAFE_EXTENSION_PATTERN.test(decodedPathname)
}

/**
 * Validates that an image URL is either:
 * 1. An HTTPS Cloudinary image delivery URL (`https://res.cloudinary.com/<cloud>/image/upload/...`)
 *    ending in an allowlisted raster/modern image extension (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`),
 * 2. An HTTPS Vercel Blob URL (`https://<store>.public.blob.vercel-storage.com/avalunashop/...`)
 *    with the same extension rule, or
 * 3. A clean same-origin static asset path (`/banner.jpg`) with no `..` or `//` segments.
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

   if (parsed.protocol !== 'https:') return false
   if (parsed.username || parsed.password) return false

   return isSafeCloudinaryUrl(parsed) || isSafeBlobUrl(parsed)
}

/**
 * The key shape a Blob upload may claim.
 *
 * `handleUpload` signs the pathname the browser sent — the SDK offers no way to
 * rename it — so the route validates this exact shape instead: the app's own
 * folder, a generated name with no slashes, and an extension from the
 * allowlist. Anything else is refused before a token exists.
 */
const BLOB_PATHNAME_PATTERN = new RegExp(
   `^${UPLOAD_FOLDER}/[a-z0-9]{8,64}\.(?:jpe?g|png|webp|avif)$`
)

export function isSafeBlobPathname(value: unknown): value is string {
   return typeof value === 'string' && BLOB_PATHNAME_PATTERN.test(value)
}

/**
 * A fresh key for one upload, built in the browser.
 *
 * The name is random rather than derived from the file: two products may both
 * hold `photo.jpg`, and an upload must never land on a key another row already
 * points at.
 */
export function buildBlobPathname(fileName: string): string | null {
   const extension = ALLOWED_IMAGE_FORMATS.find((format) =>
      fileName.trim().toLowerCase().endsWith(`.${format}`)
   )
   if (!extension) return null

   return `${UPLOAD_FOLDER}/${randomName()}.${extension}`
}

function randomName(): string {
   /* `getRandomValues` is the one member every browser with Web Crypto has;
      `randomUUID` is newer, so it is the fallback rather than the default. */
   const bytes = new Uint8Array(16)
   globalThis.crypto.getRandomValues(bytes)

   return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
      ''
   )
}

export const mediaUrlSchema = z
   .string()
   .trim()
   .min(1)
   .max(2048)
   .refine(isSafeMediaUrl, 'UNSAFE_MEDIA_URL')
