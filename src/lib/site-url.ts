/**
 * Canonical site URL.
 *
 * One source of truth for every absolute URL the app emits — metadata,
 * `sitemap.xml`, `robots.txt`, OAuth callbacks, payment redirects and the links
 * inside transactional email. The old code hard-coded
 * `https://avalunashop.vercel.app` in some files and read `NEXT_PUBLIC_URL`
 * (unset in production) in others, which produced `undefined/products/…` in the
 * sitemap and broken email links.
 *
 * A trailing slash is stripped so `new URL(path, siteUrl)` never emits `//`.
 */

export const FALLBACK_SITE_URL = 'https://avalunashop.vercel.app'

function trimTrailingSlashes(value: string): string {
   /* `endsWith`/`slice` instead of a `\/+$` regex: the anchored quantifier can
      backtrack over a long run of slashes, which a deployed URL is not worth. */
   let end = value.length
   while (end > 0 && value.codePointAt(end - 1) === 0x2F) end -= 1

   return value.slice(0, end)
}

/**
 * Resolve the canonical origin.
 *
 * `NEXT_PUBLIC_URL` wins because it is the value inlined into client bundles and
 * therefore the one a browser will actually use; `APP_URL` and
 * `NEXT_PUBLIC_APP_URL` remain supported for deployments that only set those.
 * An unparseable value falls back rather than crashing metadata generation.
 */
export function resolveSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
   const candidate =
      env.NEXT_PUBLIC_URL || env.APP_URL || env.NEXT_PUBLIC_APP_URL || ''

   if (!candidate) return FALLBACK_SITE_URL

   try {
      const parsed = new URL(candidate)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
         return FALLBACK_SITE_URL
      }

      return (
         trimTrailingSlashes(parsed.origin) +
         trimTrailingSlashes(parsed.pathname)
      )
   } catch {
      return FALLBACK_SITE_URL
   }
}

/** Absolute URL for an app path, e.g. `absoluteUrl('/terms')`. */
export function absoluteUrl(path: string, base = resolveSiteUrl()): string {
   const normalizedPath = path.startsWith('/') ? path : `/${path}`

   return `${base}${normalizedPath}`
}

/**
 * Validate an in-app redirect target taken from a query string.
 *
 * Only a same-site absolute path is allowed: `//evil.example` and
 * `https://evil.example` both parse as external and would turn the login page
 * into an open redirect. Anything else falls back to the home page.
 */
export function safeNextPath(raw: unknown, fallback = '/'): string {
   if (typeof raw !== 'string' || raw === '') return fallback
   if (raw.length > 512) return fallback
   if (!raw.startsWith('/')) return fallback
   /* `//host` and `/\host` are protocol-relative and leave the site. */
   if (raw.startsWith('//') || raw.startsWith('/\\')) return fallback
   if (raw.includes('\u0000')) return fallback

   /* Defence in depth: every input that could make `new URL` throw is already
      rejected above, but a future relaxation of those guards must not turn the
      login page into a crash. */
   /* v8 ignore next 8 */
   try {
      const parsed = new URL(raw, FALLBACK_SITE_URL)
      if (parsed.origin !== FALLBACK_SITE_URL) return fallback

      return `${parsed.pathname}${parsed.search}${parsed.hash}`
   } catch {
      return fallback
   }
}
