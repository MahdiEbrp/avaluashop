/**
 * One contract for the admin surface: every guarded route answers 403.
 *
 * The conversion from `adminId(req)` to `requirePermission` changed the status
 * code of a refused admin request, and the tests were updated one file at a
 * time — which meant a route could keep answering 401 while its neighbours
 * answered 403, and nothing failed until someone read the diff. This test reads
 * the routes themselves and asserts the shape, so the next route copied from an
 * older one fails here instead of in production.
 *
 * It does not try to prove the *gate* is called (that is
 * `no-unguarded-admin-route.test.ts`); it proves the refusal is the agreed one.
 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ADMIN_API = path.join(process.cwd(), 'src/app/api/admin')

/**
 * `security/detect-non-literal-fs-filename` only accepts a literal path. Every
 * read below is inside this repository by construction: `ADMIN_API` is derived
 * from the repository root, and the filenames come from listing that directory.
 * The disable is two narrow wrappers, not the whole file, so a read added
 * anywhere else in this test still fails lint.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- path is repo-relative, built from the working directory
const listDir = (dir: string) => readdir(dir, { withFileTypes: true })

/**
 * Comments, removed so documentation cannot trip the scan.
 *
 * Walked rather than matched: a regex over «a block comment anywhere» is the
 * classic super-linear case, and this file runs on every `route.ts` in the tree.
 */
function stripComments(source: string): string {
   const out: string[] = []
   let inBlock = false

   for (const line of source.split('\n')) {
      if (inBlock) {
         const end = line.indexOf('*/')
         if (end === -1) continue
         inBlock = false
         out.push(line.slice(end + 2))
         continue
      }

      const start = line.indexOf('/*')
      const slash = line.indexOf('//')
      const lineCommentFirst = slash !== -1 && (start === -1 || slash < start)
      if (lineCommentFirst) {
         out.push(line.slice(0, slash))
      } else if (start === -1) {
         out.push(line)
      } else {
         const end = line.indexOf('*/', start)
         if (end === -1) {
            inBlock = true
            out.push(line.slice(0, start))
         } else {
            out.push(line.slice(0, start) + line.slice(end + 2))
         }
      }
   }

   return out.join('\n')
}
// eslint-disable-next-line security/detect-non-literal-fs-filename -- path is repo-relative, built from the working directory
const readSource = (file: string) => readFile(file, 'utf8')

/**
 * The routes that are deliberately outside the contract, each for a reason that
 * is about authentication rather than authorisation.
 *
 * - `uploads/sign` has no section of its own and still reads the actor through
 *   the older `adminId` helper. It refuses with `forbidden()` like the rest, but
 *   a future reader changing that helper should hear it from its own test, not
 *   from this sweep.
 * - `auth/password` and `auth/otp/email/verify` are the sign-in endpoints. They
 *   run *before* there is a session, so "not signed in" is a 401 there and must
 *   stay one — a 403 would tell a caller with a bad password that their
 *   credentials were fine but their role was not.
 */
const EXEMPT = new Set([
   path.join('uploads', 'sign', 'route.ts'),
   path.join('auth', 'password', 'route.ts'),
   path.join('auth', 'otp', 'email', 'verify', 'route.ts'),
])

async function routeFiles(dir: string, prefix = ''): Promise<string[]> {
   const entries = await listDir(dir)
   const out: string[] = []
   for (const entry of entries) {
      const next = path.join(dir, entry.name)
      const key = prefix ? path.join(prefix, entry.name) : entry.name
      if (entry.isDirectory()) out.push(...(await routeFiles(next, key)))
      else if (entry.name === 'route.ts') out.push(key)
   }
   return out
}

describe('admin route refusal contract', () => {
   it('never answers 401 from a guarded admin route', async () => {
      const files = await routeFiles(ADMIN_API)
      const offenders: string[] = []

      for (const relative of files) {
         if (EXEMPT.has(relative)) continue
         const source = stripComments(await readSource(path.join(ADMIN_API, relative)))
         /* A literal 401 is the old contract. `getErrorResponse(401, …)` and
            `{ status: 401 }` both count. Comments are stripped first: a route
            that *explains* it answers 409 and not 401 would otherwise fail
            this sweep for saying so. */
         if (/\b401\b/.test(source)) offenders.push(relative)
      }

      expect(offenders).toEqual([])
   })

   it('refuses through `forbidden()` rather than a hand-built response', async () => {
      const files = await routeFiles(ADMIN_API)
      const offenders: string[] = []

      for (const relative of files) {
         if (EXEMPT.has(relative)) continue
         const source = await readSource(path.join(ADMIN_API, relative))
         /* `forbidden()` is the single place the body shape is decided; a route
            that builds its own 403 drifts from it the moment the shape moves. */
         const hasGate = /requirePermission\s*\(/.test(source)
         if (hasGate && !/\bforbidden\b/.test(source)) offenders.push(relative)
      }

      expect(offenders).toEqual([])
   })
})
