import {
   ROLE_MATRIX,
   ROLE_RANK,
   BOOT_ROLES,
   SECTIONS,
   SYSTEM_ROLE_IDS,
   effectiveLevel,
   hasPermission,
   highestRank,
   satisfies,
   visibleSections,
} from '@/lib/permissions'

/**
 * The permission matrix is the only thing between a signed-in administrator and
 * a section they were not hired to touch. What is asserted here is therefore the
 * shape of the deny, not the shape of the allow: an unknown role, an empty list
 * and an unmapped section must all answer `false`, because the failure mode of a
 * permission system is not "said no when it should have said yes" but the
 * reverse.
 */

/**
 * Locale-aware sort for role ids.
 *
 * `toSorted()` alone is rejected by `sonarjs/no-alphabetical-sort` because the
 * default comparator is implementation-defined; role ids are ASCII so the order
 * is the same, but the explicit comparator is what makes that a fact rather than
 * an assumption.
 */
const sortIds = (ids: readonly string[]): string[] =>
   ids.toSorted((a, b) => a.localeCompare(b))

describe('section list', () => {
   it('matches the admin API directories it guards', () => {
      /* Pinned as a literal so a route directory added without a matching
         section fails here rather than being silently ungrantable. */
      expect([...SECTIONS]).toEqual([
         'orders',
         'payments',
         'codes',
         'products',
         'categories',
         'brands',
         'attributes',
         'attribute-groups',
         'banners',
         'users',
         'shipping-methods',
         'tax-rates',
         'payment-providers',
         'settings',
      ])
   })

   it('has no duplicates', () => {
      expect(new Set(SECTIONS).size).toBe(SECTIONS.length)
   })
})

describe('satisfies', () => {
   it('lets write do anything', () => {
      expect(satisfies('write', 'read')).toBe(true)
      expect(satisfies('write', 'write')).toBe(true)
   })

   it('does not let read write', () => {
      expect(satisfies('read', 'write')).toBe(false)
      expect(satisfies('read', 'read')).toBe(true)
   })
})

describe('effectiveLevel', () => {
   it('answers null for no roles', () => {
      expect(effectiveLevel([], 'orders')).toBeNull()
   })

   it('answers null for an unknown role', () => {
      /* This is the guarantee that a `Role` row cannot grant access: an id that
         is not in the matrix contributes nothing, however it got there. */
      expect(effectiveLevel(['superuser'], 'settings')).toBeNull()
      expect(effectiveLevel([''], 'orders')).toBeNull()
   })

   it('answers null for a section the role does not have', () => {
      expect(effectiveLevel(['catalog'], 'orders')).toBeNull()
   })

   it('combines several roles by taking the strongest grant', () => {
      expect(effectiveLevel(['catalog'], 'products')).toBe('write')
      expect(effectiveLevel(['support'], 'orders')).toBe('read')
      expect(effectiveLevel(['support', 'sales'], 'orders')).toBe('write')
   })

   it('returns write early without looking at the rest', () => {
      expect(effectiveLevel(['catalog', 'support'], 'products')).toBe('write')
   })
})

describe('hasPermission', () => {
   it('denies by default', () => {
      expect(hasPermission([], 'settings', 'read')).toBe(false)
      expect(hasPermission(['nonsense'], 'settings', 'read')).toBe(false)
   })

   it('lets the owner do everything', () => {
      for (const section of SECTIONS) {
         expect(hasPermission(['owner'], section, 'write')).toBe(true)
      }
   })

   it('keeps settings away from a plain administrator', () => {
      expect(hasPermission(['admin'], 'settings', 'read')).toBe(false)
      expect(hasPermission(['admin'], 'settings', 'write')).toBe(false)
      // ... but everything else is theirs.
      expect(hasPermission(['admin'], 'products', 'write')).toBe(true)
      expect(hasPermission(['admin'], 'users', 'write')).toBe(true)
   })

   it('keeps orders away from catalogue staff', () => {
      expect(hasPermission(['catalog'], 'orders', 'read')).toBe(false)
      expect(hasPermission(['catalog'], 'products', 'write')).toBe(true)
   })

   it('makes support read-only', () => {
      expect(hasPermission(['support'], 'orders', 'read')).toBe(true)
      expect(hasPermission(['support'], 'orders', 'write')).toBe(false)
      expect(hasPermission(['support'], 'users', 'read')).toBe(true)
      expect(hasPermission(['support'], 'users', 'write')).toBe(false)
   })

   it('gives sales nothing outside its three sections', () => {
      expect(hasPermission(['sales'], 'orders', 'write')).toBe(true)
      expect(hasPermission(['sales'], 'codes', 'write')).toBe(true)
      expect(hasPermission(['sales'], 'products', 'read')).toBe(false)
      expect(hasPermission(['sales'], 'users', 'read')).toBe(false)
   })
})

describe('visibleSections', () => {
   it('is empty for no roles', () => {
      expect(visibleSections([])).toEqual([])
   })

   it('follows SECTIONS order, not role order', () => {
      const sections = visibleSections(['catalog'])
      expect(sections).toEqual([
         'products',
         'categories',
         'brands',
         'attributes',
         'attribute-groups',
      ])
   })

   it('unions several roles without duplicates', () => {
      const sections = visibleSections(['catalog', 'sales'])
      expect(new Set(sections).size).toBe(sections.length)
      expect(sections).toContain('orders')
      expect(sections).toContain('products')
   })

   it('covers every section for the owner', () => {
      expect(visibleSections(['owner'])).toEqual([...SECTIONS])
   })
})

describe('rank', () => {
   it('has a rank for every role in the matrix and no others', () => {
      expect(sortIds(Object.keys(ROLE_RANK))).toEqual(sortIds(SYSTEM_ROLE_IDS))
   })

   it('seeds every boot role with the same rank and a matching label key', () => {
      expect(sortIds(BOOT_ROLES.map((role) => role.id))).toEqual(sortIds(SYSTEM_ROLE_IDS))
      for (const role of BOOT_ROLES) {
         expect(role.rank).toBe(ROLE_RANK[role.id])
         expect(role.labelKey).toBe(`adminUsers.role_${role.id}`)
      }
   })

   it('ranks owner above everyone and support below everyone', () => {
      const ranks = SYSTEM_ROLE_IDS.map((role) => ROLE_RANK[role])
      expect(ROLE_RANK.owner).toBe(Math.max(...ranks))
      expect(ROLE_RANK.support).toBe(Math.min(...ranks))
   })

   it('takes the highest rank held, so a small role cannot hide a large one', () => {
      expect(highestRank(['support'])).toBe(40)
      expect(highestRank(['support', 'owner'])).toBe(100)
      expect(highestRank([])).toBe(0)
      expect(highestRank(['unknown'])).toBe(0)
   })
})

describe('matrix completeness', () => {
   it('gives the owner every section', () => {
      for (const section of SECTIONS) {
         expect(ROLE_MATRIX.owner?.[section]).toBe('write')
      }
   })

   it('never grants an unknown level', () => {
      for (const [roleId, grants] of Object.entries(ROLE_MATRIX)) {
         for (const [section, level] of Object.entries(grants)) {
            expect(SECTIONS, `${roleId}.${section}`).toContain(section)
            expect(['read', 'write'], `${roleId}.${section}`).toContain(level)
         }
      }
   })

   it('lists exactly the five boot roles the migration seeds', () => {
      /* The seed in prisma/sql (merge migration) inserts these five ids. A
         mismatch means a role is grantable in code but absent from the panel,
         or shown in the panel while granting nothing. */
      expect(sortIds(SYSTEM_ROLE_IDS)).toEqual([
         'admin',
         'catalog',
         'owner',
         'sales',
         'support',
      ])
   })
})
