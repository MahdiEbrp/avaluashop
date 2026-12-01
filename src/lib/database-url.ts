/**
 * Makes the `sslmode` parameter of a Postgres connection string explicit.
 *
 * `pg-connection-string` treats `prefer`, `require` and `verify-ca` as aliases
 * for `verify-full` on pg v8, and logs a `SECURITY WARNING` for each of them;
 * pg-connection-string v3 / pg v9 will instead adopt standard libpq semantics
 * (weaker guarantees) for those values. Rewriting the aliased values here
 * keeps the exact behavior this server has always had — full certificate and
 * hostname verification — while silencing the warning, no matter which URL a
 * managed provider issues (Neon, Supabase and RDS all default to
 * `sslmode=require`).
 *
 * What is deliberately *not* touched: `verify-full` (already explicit),
 * `disable` (an operator's explicit local choice), a missing `sslmode`
 * (local development stays as-is), and anything that is not a `sslmode`
 * query parameter (e.g. `?foo=sslmode=require` or `sslmode_extra=require`).
 * An absent/empty value passes through unchanged so misconfiguration still
 * fails loudly in the driver instead of here.
 */
export function normalizeDatabaseUrl(
   url: string | undefined
): string | undefined {
   if (!url) return url

   return url.replaceAll(
      /([?&]sslmode=)(prefer|require|verify-ca)(?=&|#|$)/gi,
      '$1verify-full'
   )
}
