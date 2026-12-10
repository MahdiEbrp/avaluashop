# Local dev shims

Not part of the application. Nothing in `src/` imports anything here, and the
build does not reference it.

## Generating the Prisma client without binaries.prisma.sh

`prisma generate` in this project does not need a query engine: the schema uses
`provider = "prisma-client"`, which emits TypeScript that talks to Postgres
through `@prisma/adapter-pg`. Prisma 7.10 still *checks* for a `schema-engine`
binary before it will run, and downloads it from `binaries.prisma.sh` — which is
unreachable from a sandbox with a restricted network.

The check is only "does the resolved path exist and execute". A stub that exits
successfully satisfies it, and no engine is ever called:

```sh
printf '#!/bin/sh\nexit 0\n' > /tmp/schema-engine-stub
chmod +x /tmp/schema-engine-stub
PRISMA_SCHEMA_ENGINE_BINARY=/tmp/schema-engine-stub npx prisma generate
```

Caveat worth knowing: this generates the client, it does not push the schema.
`prisma db push` genuinely needs the engine's diffing, so a fresh database still
has to be created some other way (the app's own `prisma/sql/` migrations, or a
real engine on a machine that can download one).

A WebAssembly build of the same engine (`@prisma/schema-engine-wasm`) exists and
speaks the same JSON-RPC protocol, but wiring it up as a shim was attempted here
and abandoned: the engine wants a driver-adapter object whose exact shape is not
documented, and every attempt failed inside the wasm with
`Option::unwrap_throw()` on a `None`. Worth knowing it is possible; not worth
shipping a half-working version.

## Running Postgres without a system install

```sh
npx @electric-sql/pglite-socket -d /tmp/pglite-data -p 5432 -h 127.0.0.1
```

PGlite is Postgres compiled to WebAssembly, served over the real wire protocol,
so `pg` and Prisma's adapter connect to it as they would to a server. Useful for
a sandbox with no `postgres` binary and no Docker. It is a single-connection-at-
a-time engine by default; pass `-m 20` for concurrency.

## The headless browser

`@sparticuz/chromium` ships a Chromium build inside its npm tarball and unpacks
to `/tmp/chromium`, which works without root. It does **not** work without the
glibc system libraries it was linked against: this image is missing
`libnspr4.so` and `libnss3.so`, and Chromium exits before the first page loads.
Neither library is on npm, and `deb.debian.org` is unreachable, so a real
browser — and therefore a real visual check — is not possible in this sandbox.
