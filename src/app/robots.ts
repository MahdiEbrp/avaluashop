import { absoluteUrl } from '@/lib/site-url'
import { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
   return {
      rules: {
         userAgent: '*',
         allow: '/',
         /* Account and checkout areas have nothing to index and must not be
            crawled with a session cookie attached. */
         disallow: ['/admin', '/api', '/profile', '/checkout', '/cart'],
      },
      sitemap: absoluteUrl('/sitemap.xml'),
   }
}
