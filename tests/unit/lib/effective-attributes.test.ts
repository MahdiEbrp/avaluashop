import {
   categoryDistances,
   type CategoryAttributeLink,
   type CategoryNode,
   type GlobalAttribute,
   isEffectiveForCategory,
   resolveEffectiveAttributes,
} from '@/lib/effective-attributes'

/**
 * A three-level tree:
 *
 *   موبایل
 *     └ سامسونگ
 *         └ سری گلکسی
 */
const NODES: CategoryNode[] = [
   { id: 'mobile', parentId: null },
   { id: 'samsung', parentId: 'mobile' },
   { id: 'galaxy', parentId: 'samsung' },
   { id: 'laptop', parentId: null },
]

function link(
   overrides: Partial<CategoryAttributeLink> & { categoryId: string }
): CategoryAttributeLink {
   const id = overrides.attributeId ?? 'a1'

   return {
      attributeId: id,
      isRequired: overrides.isRequired ?? false,
      sortOrder: overrides.sortOrder ?? 0,
      ...overrides,
      attribute: {
         id,
         name: overrides.attribute?.name ?? 'ویژگی',
         key: overrides.attribute?.key ?? 'attr',
         type: overrides.attribute?.type ?? 'TEXT',
         unit: null,
         isActive: overrides.attribute?.isActive ?? true,
         isGlobal: overrides.attribute?.isGlobal ?? false,
         isFilterable: false,
         isRequired: overrides.attribute?.isRequired ?? false,
         showOnProductPage: true,
         groupId: null,
         ...overrides.attribute,
      },
   }
}

function global(
   overrides: Partial<GlobalAttribute> & { id: string }
): GlobalAttribute {
   return {
      name: overrides.id,
      key: overrides.id,
      type: 'TEXT',
      unit: null,
      isActive: true,
      isGlobal: true,
      isFilterable: false,
      isRequired: false,
      showOnProductPage: true,
      groupId: null,
      ...overrides,
   }
}

describe('categoryDistances', () => {
   it('walks up from the leaf to the root', () => {
      const distances = categoryDistances(['galaxy'], NODES)

      expect(distances.get('galaxy')).toBe(0)
      expect(distances.get('samsung')).toBe(1)
      expect(distances.get('mobile')).toBe(2)
      /* A sibling branch is not reachable. */
      expect(distances.has('laptop')).toBe(false)
   })

   it('keeps the shortest distance when two branches meet', () => {
      /* Both categories reach `mobile`, the direct one at distance 0. */
      const distances = categoryDistances(['galaxy', 'mobile'], NODES)

      expect(distances.get('mobile')).toBe(0)
   })

   it('improves a distance a previous walk left too large', () => {
      /* ['samsung','galaxy'] visits samsung at 0 first (which sets galaxy to
         1 on the way up), then galaxy at 0 — the second walk must correct it
         rather than stop at the known row. */
      const distances = categoryDistances(['samsung', 'galaxy'], NODES)

      expect(distances.get('galaxy')).toBe(0)
      expect(distances.get('samsung')).toBe(0)
   })

   it('does not loop on a cycle', () => {
      const cyclic: CategoryNode[] = [
         { id: 'a', parentId: 'b' },
         { id: 'b', parentId: 'a' },
      ]

      const distances = categoryDistances(['a'], cyclic)

      expect(distances.get('a')).toBe(0)
      expect(distances.get('b')).toBe(1)
   })

   it('is empty for no categories', () => {
      expect(categoryDistances([], NODES).size).toBe(0)
   })
})

describe('resolveEffectiveAttributes', () => {
   it('inherits a root attribute into a third-level product', () => {
      /* A product in «سری گلکسی» answers the fields defined on «موبایل». */
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [link({ categoryId: 'mobile', attributeId: 'a-mobile' })]
      )

      expect(resolved.map((row) => row.id)).toEqual(['a-mobile'])
      expect(resolved[0].sourceCategoryId).toBe('mobile')
      expect(resolved[0].distance).toBe(2)
   })

   it('collects the attributes of every level', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({ categoryId: 'mobile', attributeId: 'a1', sortOrder: 0 }),
            link({ categoryId: 'samsung', attributeId: 'a2', sortOrder: 1 }),
            link({ categoryId: 'galaxy', attributeId: 'a3', sortOrder: 2 }),
         ]
      )

      expect(resolved.map((row) => row.id)).toEqual(['a1', 'a2', 'a3'])
   })

   it('adds a global attribute that is linked to nothing', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [],
         [global({ id: 'g-brand', name: 'برند' })]
      )

      expect(resolved.map((row) => row.id)).toEqual(['g-brand'])
      expect(resolved[0].sourceCategoryId).toBeNull()
   })

   it('drops an inactive global and a category entry listed as global', () => {
      /* `globals` is the active global set from the caller, but a stale row
         can still arrive: an archived one is not offered anywhere, and a row
         that is not flagged global must not be smuggled in this way. */
      const resolved = resolveEffectiveAttributes(['galaxy'], NODES, [], [
         global({ id: 'archived', isActive: false }),
         global({ id: 'not-global', isGlobal: false }),
      ])

      expect(resolved).toEqual([])
   })

   it('keeps the nearest category’s isRequired on a conflict', () => {
      /* Required at the root, optional on the leaf: the leaf wins, because
         that is the more specific statement about *this* product. */
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({
               categoryId: 'mobile',
               attributeId: 'a1',
               isRequired: true,
               sortOrder: 0,
            }),
            link({
               categoryId: 'galaxy',
               attributeId: 'a1',
               isRequired: false,
               sortOrder: 5,
            }),
         ]
      )

      expect(resolved).toHaveLength(1)
      expect(resolved[0].isRequired).toBe(false)
      expect(resolved[0].sourceCategoryId).toBe('galaxy')
      expect(resolved[0].distance).toBe(0)
   })

   it('lets a nearer link turn an optional root attribute into a required one', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({ categoryId: 'mobile', attributeId: 'a1' }),
            link({ categoryId: 'galaxy', attributeId: 'a1', isRequired: true }),
         ]
      )

      expect(resolved[0].isRequired).toBe(true)
   })

   it('merges two unrelated categories without duplicating an attribute', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy', 'laptop'],
         NODES,
         [
            link({ categoryId: 'mobile', attributeId: 'a1' }),
            link({ categoryId: 'laptop', attributeId: 'a1', isRequired: true }),
            link({ categoryId: 'laptop', attributeId: 'a2', sortOrder: 1 }),
         ]
      )

      /* `a1` is reachable from both: one row, and the closer `laptop` link
         is the one that decides. */
      expect(resolved.map((row) => row.id).toSorted((a, b) => a.localeCompare(b))).toEqual(['a1', 'a2'])
      expect(resolved.find((row) => row.id === 'a1')?.sourceCategoryId).toBe(
         'laptop'
      )
   })

   it('drops an inactive definition but keeps its siblings', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({
               categoryId: 'mobile',
               attributeId: 'retired',
               attribute: { isActive: false } as never,
            }),
            link({ categoryId: 'mobile', attributeId: 'live', sortOrder: 1 }),
         ]
      )

      expect(resolved.map((row) => row.id)).toEqual(['live'])
   })

   it('breaks a tie by sortOrder when two categories sit at the same distance', () => {
      /* Same attribute, same distance, different order: the smaller number is
         the section's intended position, so it wins. */
      const resolved = resolveEffectiveAttributes(
         ['mobile'],
         NODES,
         [
            link({ categoryId: 'mobile', attributeId: 'a1', sortOrder: 5 }),
            link({ categoryId: 'mobile', attributeId: 'a1', sortOrder: 2 }),
         ],
         []
      )

      expect(resolved).toHaveLength(1)
      expect(resolved[0].sortOrder).toBe(2)
   })

   it('prefers a real link over the global entry for the same attribute', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [link({ categoryId: 'mobile', attributeId: 'a1', isRequired: true })],
         [global({ id: 'a1', name: 'سریع' })]
      )

      expect(resolved).toHaveLength(1)
      expect(resolved[0].sourceCategoryId).toBe('mobile')
      expect(resolved[0].isRequired).toBe(true)
   })

   it('treats a definition-level isRequired as required even with an optional link', () => {
      /* The definition can be marked required globally; a link that does not
         say otherwise must not silently un-require it. */
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({
               categoryId: 'mobile',
               attributeId: 'a1',
               attribute: { isRequired: true } as never,
            }),
         ]
      )

      expect(resolved[0].isRequired).toBe(true)
   })

   it('sorts by the winning link’s order, then by distance, then by name', () => {
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [
            link({ categoryId: 'galaxy', attributeId: 'late', sortOrder: 9 }),
            link({ categoryId: 'mobile', attributeId: 'early', sortOrder: 1 }),
         ]
      )

      expect(resolved.map((row) => row.id)).toEqual(['early', 'late'])
   })

   it('orders two attributes of one category by name as the last resort', () => {
      /* Same section, same distance: nothing left but the label, and it is
         compared in Persian collation, not by code point. */
      const resolved = resolveEffectiveAttributes(
         ['mobile'],
         NODES,
         [
            link({
               categoryId: 'mobile',
               attributeId: 'b',
               sortOrder: 0,
               attribute: { name: 'ب' } as never,
            }),
            link({
               categoryId: 'mobile',
               attributeId: 'a',
               sortOrder: 0,
               attribute: { name: 'آ' } as never,
            }),
         ],
         []
      )

      expect(resolved.map((row) => row.name)).toEqual(['آ', 'ب'])
   })

   it('lets a link and a global that share an attribute rank a global last', () => {
      /* The same definition arrives twice — once as a real link and once in
         the global list. The link is the more specific answer, so the global
         must lose the comparison even though both are «current». */
      const resolved = resolveEffectiveAttributes(
         ['galaxy'],
         NODES,
         [link({ categoryId: 'mobile', attributeId: 'a1', isRequired: true })],
         [global({ id: 'a1' })]
      )

      expect(resolved).toHaveLength(1)
      expect(resolved[0].sourceCategoryId).toBe('mobile')
      expect(resolved[0].isRequired).toBe(true)
   })

   it('returns nothing when no category reaches a link', () => {
      const resolved = resolveEffectiveAttributes(
         ['laptop'],
         NODES,
         [link({ categoryId: 'mobile', attributeId: 'a1' })]
      )

      expect(resolved).toEqual([])
   })

   it('is stable across calls', () => {
      const args = [
         ['galaxy'],
         NODES,
         [
            link({ categoryId: 'mobile', attributeId: 'b', sortOrder: 0 }),
            link({ categoryId: 'galaxy', attributeId: 'a', sortOrder: 0 }),
         ],
      ] as const

      expect(resolveEffectiveAttributes(...args)).toEqual(
         resolveEffectiveAttributes(...args)
      )
   })
})

describe('isEffectiveForCategory', () => {
   const resolved = resolveEffectiveAttributes(
      ['galaxy'],
      NODES,
      [link({ categoryId: 'mobile', attributeId: 'a1' })]
   )

   it('accepts an inherited attribute', () => {
      expect(
         isEffectiveForCategory(
            { id: 'a1', isGlobal: false, isActive: true },
            resolved
         )
      ).toBe(true)
   })

   it('accepts a global attribute with no link', () => {
      expect(
         isEffectiveForCategory(
            { id: 'g1', isGlobal: true, isActive: true },
            resolved
         )
      ).toBe(true)
   })

   it('rejects an attribute of another branch', () => {
      expect(
         isEffectiveForCategory(
            { id: 'other', isGlobal: false, isActive: true },
            resolved
         )
      ).toBe(false)
   })

   it('rejects an archived global attribute', () => {
      expect(
         isEffectiveForCategory(
            { id: 'g1', isGlobal: true, isActive: false },
            resolved
         )
      ).toBe(false)
   })
})
