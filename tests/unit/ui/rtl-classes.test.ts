import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * A guard against physical-direction classes coming back into the admin UI.
 *
 * The project is RTL and Persian, so `pl-8` is not a style preference — it is
 * a bug: in RTL it pads the *wrong* side, which is how `select.tsx` ended up
 * leaving the check mark outside its own gutter and `table.tsx` left-aligning
 * every header into the right-hand margin. Both were fixed by hand once; this
 * test is what stops the next copy-paste from reintroducing them.
 *
 * Scope is deliberate: `src/components/admin/**` and the attributes admin
 * pages. The rest of `src` still carries physical classes in places where the
 * correct answer is genuinely physical — `left-1/2 -translate-x-1/2` centres a
 * dialog regardless of direction, and Radix's `data-[side=left]` describes the
 * popup's real screen side, not an inline start. Widening this to all of `src`
 * would mean suppressing those, which is how a guard starts lying.
 */

const SRC = new URL('../../../', import.meta.url).pathname
const SCOPES = [
   'src/components/admin',
   'src/app/admin/(dashboard)/attributes',
]

/**
 * Utility prefixes that must never be physical, with the logical equivalent
 * named for whoever reads the failure. The value-looking ones (`pl-`, `left-`)
 * are only real when a digit or an arbitrary value follows, so `plugin-x` and
 * `leftover` do not trip them.
 */
const BANNED_PREFIXES: [prefix: string, use: string, needsValue: boolean][] = [
   ['pl-', 'ps-', true],
   ['pr-', 'pe-', true],
   ['ml-', 'ms-', true],
   ['mr-', 'me-', true],
   ['left-', 'start-', true],
   ['right-', 'end-', true],
   ['text-left', 'text-start', false],
   ['text-right', 'text-end', false],
]

/**
 * `left-1/2` is a centring anchor, not a side: it pairs with
 * `-translate-x-1/2` and lands in the same place in both directions. Only the
 * admin dialog uses it, and moving it to `start-1/2` would be wrong.
 */
const ALLOWED = new Set(['left-1/2', 'right-1/2'])

/**
 * The literal colour scales that duplicate the `tone-*` design tokens.
 *
 * `emerald`/`amber`/`red` were a second palette in the admin: «warning» was
 * three different ambers across three files, and none of them followed a
 * change to `--tone-warning`. Semantic colour belongs on the token scale, so
 * `bg-tone-warning/12 text-tone-warning-text` is the only spelling allowed
 * *in `src/components/admin`*.
 *
 * Deliberately not applied to `src/components/home`: those tiles are a
 * decorative six-colour rotation, not semantics — replacing them with four
 * tones would make every tile the same colour, and it is the tint that keeps
 * them apart. A guard that demanded it would be wrong, not strict.
 */
const SEMANTIC_COLOUR = /(?:text|bg|border)-(?:red|emerald|amber)-\d{2,3}/

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g
const LINE_COMMENT = /(^|[^:])\/\/.*/gm
const VALUE_START = /^[\d[]/

/**
 * Replaces comments with spaces, keeping the line structure intact.
 *
 * Comments *describe* the old bug on purpose («`right-4` pinned it…»), so they
 * are blanked rather than skipped line by line: a JSX comment block spans lines
 * whose first character is neither `*` nor `/`.
 */
function blankComments(source: string): string {
   return source
      .replaceAll(BLOCK_COMMENT, (match) => match.replaceAll(/[^\n]/g, ' '))
      .replaceAll(LINE_COMMENT, (match, prefix: string) =>
         prefix.padEnd(match.length, ' ')
      )
}

/**
 * Every `x-y` token in a line, split on whitespace and quote characters.
 *
 * A token scan instead of one large regex: the pattern for `pl-8` inside a
 * quoted className is exactly the kind that backtracks super-linearly, and
 * this test runs over every admin component.
 */
function classTokens(line: string): string[] {
   return line
      .split(/[\s"'`]+/)
      .map((token) => token.replaceAll(/[)\]},;]$/g, ''))
      .filter((token) => token.length > 0)
}

/** The logical replacement a physical token should have been, if any. */
function physicalToken(token: string): string | undefined {
   if (ALLOWED.has(token)) return undefined

   for (const [prefix, use, needsValue] of BANNED_PREFIXES) {
      if (!token.startsWith(prefix)) continue
      /* `needsValue` separates `pl-8` from `plugin-x`; `text-left` is complete
         on its own. */
      if (!needsValue) return use
      if (VALUE_START.test(token.slice(prefix.length))) return use
   }

   return undefined
}

async function walk(directory: string): Promise<string[]> {
   /* `security/detect-non-literal-fs-filename` is right to flag a variable
      path in general. Here every directory comes from `SCOPES` above, joined
      to this file's own location — never from user input — so the rule is
      suppressed at these two call sites only. */
   // eslint-disable-next-line security/detect-non-literal-fs-filename -- SCOPES are repo-relative literals
   const entries = await readdir(directory, { withFileTypes: true })
   const files = await Promise.all(
      entries.map(async (entry) => {
         const full = path.join(directory, entry.name)
         if (entry.isDirectory()) return walk(full)
         return /\.tsx?$/.test(entry.name) ? [full] : []
      })
   )
   return files.flat()
}

describe('admin UI uses logical direction classes', () => {
   it('has no physical padding, alignment or anchoring utilities', async () => {
      const offences: string[] = []

      for (const scope of SCOPES) {
         const files = await walk(path.join(SRC, scope))

         for (const file of files) {
            // eslint-disable-next-line security/detect-non-literal-fs-filename -- walked from the literal SCOPES above
            const source = await readFile(file, 'utf8')

            for (const [index, line] of blankComments(source).split('\n').entries()) {
               for (const token of classTokens(line)) {
                  const use = physicalToken(token)
                  if (!use) continue

                  offences.push(
                     `${path.relative(SRC, file)}:${index + 1}  ${token} → ${use}`
                  )
               }
            }
         }
      }

      expect(offences, 'physical direction classes in an RTL UI').toEqual([])
   })

   it('uses the tone tokens for semantic colour in the admin', async () => {
      const offences: string[] = []
      const files = await walk(path.join(SRC, 'src/components/admin'))

      for (const file of files) {
         // eslint-disable-next-line security/detect-non-literal-fs-filename -- walked from a literal root
         const source = await readFile(file, 'utf8')

         for (const [index, line] of blankComments(source).split('\n').entries()) {
            const match = SEMANTIC_COLOUR.exec(line)
            if (!match) continue

            offences.push(
               `${path.relative(SRC, file)}:${index + 1}  ${match[0]} → tone-*`
            )
         }
      }

      expect(offences, 'literal colour scales duplicating the tone tokens').toEqual([])
   })
})

/**
 * The dashboard's revenue chart is the one place where money is drawn rather
 * than written, and it shipped with `<YAxis hide>`. A hidden vertical axis on a
 * money chart is not a layout choice: the reader can see that the line went up
 * and cannot see by how much, so every value has to be recovered one tooltip at
 * a time. That is exactly the kind of regression a render test cannot catch —
 * jsdom gives `ResponsiveContainer` a zero size, so no ticks exist to assert on
 * and the assertion passes whether the axis is hidden or not. Reading the
 * source is the only honest check.
 */
describe('dashboard revenue chart axis', () => {
   it('keeps the vertical axis visible and formatted compactly', async () => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- literal path, joined to the repo root
      const source = await readFile(
         path.join(SRC, 'src/components/admin/dashboard/revenue-chart.tsx'),
         'utf8'
      )
      const code = blankComments(source)

      const yAxis = /<YAxis\b[^>]*\/?>/.exec(code)?.[0]
      expect(yAxis, 'revenue-chart.tsx has no <YAxis> to check').toBeTruthy()

      expect(code, 'the revenue chart hides its money axis again').not.toMatch(
         /<YAxis\s[^>]*\bhide\b/
      )
      expect(yAxis, 'axis ticks must be compact: ۲٫۵ میلیون, not ۲٬۵۰۰٬۰۰۰').toContain(
         'tickFormatter={compactTick}'
      )
      expect(yAxis, 'compactTick must go through Intl, not a hand-written table').not.toMatch(
         /tickFormatter=\{\(?value/
      )
   })
})
