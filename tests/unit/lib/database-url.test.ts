import { normalizeDatabaseUrl } from '@/lib/database-url'

describe('normalizeDatabaseUrl', () => {
   it.each([
      undefined,
      '',
      'postgresql://shop:shop@127.0.0.1:5432/avalunashop?schema=public',
      'postgresql://u:p@db/avalunashop?sslmode=verify-full',
      'postgresql://u:p@db/avalunashop?sslmode=disable',
      'postgresql://u:p@db/avalunashop?sslmode=allow',
      'postgresql://u:p@db/avalunashop?sslmode=bogus',
      'postgresql://u:p@db/avalunashop?sslmode=required',
      'postgresql://u:p@db/avalunashop?sslmode_extra=require&foo=sslmode%3Drequire',
   ])('passes %j through unchanged', (input) => {
      expect(normalizeDatabaseUrl(input)).toBe(input)
   })

   it.each([
      [
         'postgresql://u:p@db.example.com/avalunashop?sslmode=prefer',
         'postgresql://u:p@db.example.com/avalunashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db.example.com/avalunashop?sslmode=require',
         'postgresql://u:p@db.example.com/avalunashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db.example.com/avalunashop?sslmode=verify-ca',
         'postgresql://u:p@db.example.com/avalunashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avalunashop?sslmode=REQUIRE',
         'postgresql://u:p@db/avalunashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avalunashop?pgbouncer=true&sslmode=require&schema=public',
         'postgresql://u:p@db/avalunashop?pgbouncer=true&sslmode=verify-full&schema=public',
      ],
      [
         'postgresql://u:p@db/avalunashop?schema=public&sslmode=prefer',
         'postgresql://u:p@db/avalunashop?schema=public&sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avalunashop?sslmode=prefer&x=1&sslmode=verify-ca',
         'postgresql://u:p@db/avalunashop?sslmode=verify-full&x=1&sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avalunashop?sslmode=require#frag',
         'postgresql://u:p@db/avalunashop?sslmode=verify-full#frag',
      ],
   ])('rewrites aliased sslmode: %j', (input, expected) => {
      expect(normalizeDatabaseUrl(input)).toBe(expected)
   })
})
