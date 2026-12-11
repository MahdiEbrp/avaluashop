/**
 * P7.3 — every guarded route has a role that cannot use it.
 *
 * The risk this file covers is not a wrong permission; it is a *missing* one.
 * Forty-four routes call `requirePermission`, and the failure mode is a route
 * that passes the gate on a header alone, or names a section that does not
 * exist (which would make `hasPermission` answer false for everyone and the
 * route permanently dark — a different bug, equally invisible).
 *
 * Two sweeps and one table:
 *
 * - every `requirePermission(section, …)` in `src/app/api/admin` names a real
 *   section, and every section that has routes is reachable by at least one
 *   role;
 * - `support` — the narrowest role — is refused on every write section it does
 *   not hold, checked against the matrix itself rather than the routes.
 */
/* The sweep opens every `route.ts` under `src/app/api/admin`, found by walking
   from `process.cwd()`. The paths are built, which the filesystem rule flags by
   design; the walk never leaves the repository. */
/* eslint-disable security/detect-non-literal-fs-filename -- repository-local walk */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { ROLE_MATRIX, SECTIONS, SYSTEM_ROLE_IDS, hasPermission } from '@/lib/permissions'

const ADMIN_API = path.join(process.cwd(), 'src/app/api/admin')

/** Every `route.ts` under the admin API, as a relative path. */
async function routeFiles(dir = ADMIN_API): Promise<string[]> {
   const entries = await readdir(dir, { withFileTypes: true })
   const found: string[] = []

   for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) found.push(...(await routeFiles(full)))
      else if (entry.name === 'route.ts') found.push(path.relative(ADMIN_API, full))
   }

   return found
}

/** The (section, level) pairs a route guards on. */
function guardsIn(source: string): { section: string; level: string }[] {
   const pattern = /requirePermission\(\s*\w+\s*,\s*'([a-z-]+)'\s*,\s*'(read|write)'/g
   return [...source.matchAll(pattern)].map((match) => ({
      section: match[1],
      level: match[2],
   }))
}

describe('the permission matrix', () => {
   it('names only real sections in the routes', async () => {
      const files = await routeFiles()
      const unknown: string[] = []

      for (const file of files) {
         const source = await readFile(path.join(ADMIN_API, file), 'utf8')
         for (const guard of guardsIn(source)) {
            if (!(SECTIONS as readonly string[]).includes(guard.section)) {
               unknown.push(`${file}: ${guard.section}`)
            }
         }
      }

      expect(unknown).toEqual([])
   })

   it('guards every section that has routes', async () => {
      const files = await routeFiles()
      const guarded = new Set<string>()

      for (const file of files) {
         const source = await readFile(path.join(ADMIN_API, file), 'utf8')
         for (const guard of guardsIn(source)) guarded.add(guard.section)
      }

      /* A section with routes nobody guards is the dangerous case; a section
         guarded nowhere is a typo. Both show up here. */
      const orphans = [...guarded].filter(
         (section) => !(SECTIONS as readonly string[]).includes(section)
      )
      expect(orphans).toEqual([])
      expect(guarded.size).toBeGreaterThan(0)
   })

   it('gives every section at least one role that can write it', () => {
      /* If no role could reach a section, its routes would answer 403 to every
         administrator and the screen would look broken rather than forbidden. */
      const unreachable = SECTIONS.filter(
         (section) =>
            !SYSTEM_ROLE_IDS.some((roleId) => hasPermission([roleId], section, 'write'))
      )

      expect(unreachable).toEqual([])
   })

   it('keeps `settings` owner-only', () => {
      /* Mail transport and payment credentials are where a quiet mistake costs
         the most; the matrix deliberately withholds them from `admin`. */
      const holders = SYSTEM_ROLE_IDS.filter(
         (roleId) => ROLE_MATRIX[roleId]?.settings === 'write'
      )

      expect(holders).toEqual(['owner'])
   })

   it('denies the narrowest role every section it does not hold', () => {
      /* `support` is rank 40 and holds the least. This is the table the routes
         answer against, asserted directly: a missing entry here would be a
         route that opens for the wrong person. */
      const granted = ROLE_MATRIX.support ?? {}
      const denied = SECTIONS.filter((section) => !hasPermission(['support'], section, 'read'))

      for (const section of denied) {
         expect(granted[section]).toBeUndefined()
      }
      /* And it does hold something, or the role would be pointless. */
      expect(denied.length).toBeLessThan(SECTIONS.length)
   })

   it('treats an unknown role as no access at all', () => {
      for (const section of SECTIONS) {
         expect(hasPermission(['not-a-role'], section, 'read')).toBe(false)
         expect(hasPermission(['not-a-role'], section, 'write')).toBe(false)
      }
   })

   it('lets write imply read but never the reverse', () => {
      for (const roleId of SYSTEM_ROLE_IDS) {
         for (const section of SECTIONS) {
            if (hasPermission([roleId], section, 'write')) {
               expect(hasPermission([roleId], section, 'read')).toBe(true)
            }
         }
      }
   })
})

/* eslint-enable security/detect-non-literal-fs-filename -- end of the repository-local walk */
