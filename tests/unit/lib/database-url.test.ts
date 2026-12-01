import { normalizeDatabaseUrl } from '@/lib/database-url'

describe('normalizeDatabaseUrl', () => {
   it.each([
      undefined,
      '',
      'postgresql://shop:shop@127.0.0.1:5432/avaluashop?schema=public',
      'postgresql://u:p@db/avaluashop?sslmode=verify-full',
      'postgresql://u:p@db/avaluashop?sslmode=disable',
      'postgresql://u:p@db/avaluashop?sslmode=allow',
      'postgresql://u:p@db/avaluashop?sslmode=bogus',
      'postgresql://u:p@db/avaluashop?sslmode=required',
      'postgresql://u:p@db/avaluashop?sslmode_extra=require&foo=sslmode%3Drequire',
   ])('passes %j through unchanged', (input) => {
      expect(normalizeDatabaseUrl(input)).toBe(input)
   })

   it.each([
      [
         'postgresql://u:p@db.example.com/avaluashop?sslmode=prefer',
         'postgresql://u:p@db.example.com/avaluashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db.example.com/avaluashop?sslmode=require',
         'postgresql://u:p@db.example.com/avaluashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db.example.com/avaluashop?sslmode=verify-ca',
         'postgresql://u:p@db.example.com/avaluashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avaluashop?sslmode=REQUIRE',
         'postgresql://u:p@db/avaluashop?sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avaluashop?pgbouncer=true&sslmode=require&schema=public',
         'postgresql://u:p@db/avaluashop?pgbouncer=true&sslmode=verify-full&schema=public',
      ],
      [
         'postgresql://u:p@db/avaluashop?schema=public&sslmode=prefer',
         'postgresql://u:p@db/avaluashop?schema=public&sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avaluashop?sslmode=prefer&x=1&sslmode=verify-ca',
         'postgresql://u:p@db/avaluashop?sslmode=verify-full&x=1&sslmode=verify-full',
      ],
      [
         'postgresql://u:p@db/avaluashop?sslmode=require#frag',
         'postgresql://u:p@db/avaluashop?sslmode=verify-full#frag',
      ],
   ])('rewrites aliased sslmode: %j', (input, expected) => {
      expect(normalizeDatabaseUrl(input)).toBe(expected)
   })
})
