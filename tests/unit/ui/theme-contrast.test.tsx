import { AdminNote } from '@/components/admin/shared/note'
import { render, screen } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/*
 * Two things are checked here.
 *
 * 1. The note component itself renders the tokens it is supposed to. This is a
 *    change-detector on purpose: the bug being fixed was a class string, and a
 *    class string that drifts back is exactly how the bug returns.
 *
 * 2. The palette as a whole. The note broke because `secondary` — a surface
 *    token — was used as *text*, which measured 1.17:1 and was invisible. The
 *    same mistake turned up in the loading spinners (`text-muted`, 1.05:1 in
 *    the light theme). That is a class of bug, not one line, so every surface
 *    token is asserted never to appear as a text colour anywhere under src/.
 */

/*
 * Vitest serves modules through Vite, so `import.meta.url` is an http URL
 * rather than a file path under the jsdom environment. The project root is the
 * working directory, which is where vitest always runs from.
 */
const ROOT = process.cwd()
 
const css = readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8')

/**
 * Pull one balanced `{ … }` block that follows `selector`.
 *
 * `from` skips earlier, harmless mentions — `@custom-variant dark (…)` at the
 * top of the file contains the word `.dark` long before the theme block does,
 * and matching it would parse the wrong braces.
 */
function blockAfter(selector: string, from = 0): string {
   const start = css.indexOf(selector, from)
   if (start === -1) throw new Error(`selector ${selector} not found`)

   const open = css.indexOf('{', start)
   let depth = 0
   for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
         depth--
         if (depth === 0) return css.slice(open, i)
      }
   }
   throw new Error(`unterminated block for ${selector}`)
}

/*
 * Tailwind v4 keeps the theme in `@theme { --color-x: <value> }`. The value is
 * either a literal or `hsl(var(--x))`, in which case the real numbers live in
 * `:root` (light) and `.dark` (dark). Both forms are resolved here so the test
 * fails loudly if a token is dropped from the theme rather than silently
 * checking an empty string.
 */
function tokensIn(
   themeBlock: string,
   varsBlock: string,
   only: readonly string[],
): Record<string, string> {
   const out: Record<string, string> = {}
   for (const name of only) {
   // eslint-disable-next-line security/detect-non-literal-regexp -- pattern built from module-level constants, not input
      const match = new RegExp(String.raw`--color-${name}:\s*([^;]+);`).exec(themeBlock)
      if (!match) throw new Error(`--color-${name} missing from @theme`)
      const raw = match[1]
      const ref = /^hsl\(var\(--([\w-]+)\)\)$/.exec(raw.trim())
      if (!ref) {
         out[name] = raw.trim()
         continue
      }
   // eslint-disable-next-line security/detect-non-literal-regexp -- pattern built from module-level constants, not input
      const value = new RegExp(String.raw`--${ref[1]}:\s*([^;]+);`).exec(varsBlock)
      if (!value) throw new Error(`--color-${name} references missing --${ref[1]}`)
      out[name] = value[1].trim()
   }
   return out
}

/**
 * Tokens that describe a *surface*. Using one as a text colour puts text and
 * background on the same value — the exact bug. `-foreground` partners are the
 * legal alternative and are deliberately absent from this list.
 */
const SURFACE_TOKENS = ['secondary', 'muted', 'card', 'popover']

const PAIRS = SURFACE_TOKENS.map((token) => [token, `${token}-foreground`])
const WANTED = [...new Set([...PAIRS.flat(), 'foreground'])]

/*
 * `background` and `accent` are excluded from the scan on purpose, and the
 * reasons differ:
 *
 *  - `accent` carries an alpha (`348 65% 47% / 0.08`) and is used as a wash, so
 *    `text-accent` would be a tint rather than the invisible-on-itself failure.
 *  - `background` is paired with `foreground` by definition, and the one
 *    deliberate use is `bg-foreground text-background` — an inversion that is
 *    high contrast in both themes. It is an inversion, not a surface misuse.
 *
 * Both are still required to exist as tokens by the first test below, so
 * removing them from globals.css still fails.
 */

const lightTheme = tokensIn(blockAfter('@theme'), blockAfter(':root'), WANTED)
/* Skip past `@custom-variant dark (…)`, which is not a theme block. */
const darkAt = css.indexOf('@custom-variant dark')
const darkTheme = tokensIn(
   blockAfter('@theme'),
   blockAfter('.dark {', darkAt),
   WANTED,
)


const SRC_DIR = path.join(ROOT, 'src')
const sources = collect(SRC_DIR, /\.(tsx?|css)$/)

/** Read one source file with its block comments stripped. */
function readSource(file: string): string {
   // eslint-disable-next-line security/detect-non-literal-fs-filename -- file comes from walking src/
   return readFileSync(file, 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '')
}

describe('theme tokens', () => {
   test('both themes define every surface token and its foreground partner', () => {
      for (const pair of PAIRS) {
         for (const token of pair) {
            expect(lightTheme, `light/${token}`).toHaveProperty([token])
            expect(darkTheme, `dark/${token}`).toHaveProperty([token])
         }
      }
   })

   test('foreground partners are not just the surface value repeated', () => {
      // A pair that resolves to the same value is unreadable by construction
      // and is how `text-secondary` slipped through review in the first place.
      for (const [name, theme] of [
         ['light', lightTheme],
         ['dark', darkTheme],
      ] as const) {
         for (const [surface, text] of PAIRS) {
            expect(theme[surface], `${name}/${surface}`).not.toEqual(theme[text])
         }
      }
   })

   test.each(SURFACE_TOKENS)(
      'surface token "%s" is never used as a text colour under src/',
      (token) => {
         // `text-<token>`, optionally with a `dark:` prefix or `/alpha`, but not
         // `text-<token>-foreground` — a different and legal token.
   // eslint-disable-next-line security/detect-non-literal-regexp -- pattern built from module-level constants, not input
         const pattern = new RegExp(String.raw`text-${token}(?![\w-])`, 'g')

         const offenders: string[] = []
         for (const file of sources) {
            // Strip block comments: the doc comment in note.tsx *describes*
            // the bug by quoting `dark:text-secondary` and must not trip it.
                      
            const body = readSource(file)
            for (const match of body.matchAll(pattern)) {
               const line = body.slice(0, match.index).split('\n').length
               offenders.push(`${path.relative(SRC_DIR, file)}:${line}`)
            }
         }

         expect(offenders).toEqual([])
      },
   )

   /*
    * `border-border` is white at 9% in dark and black at 9% in light — a hair
    * over 1.2:1 against any surface. It is the right token for a divider that
    * only needs to be felt, and the wrong one for an edge that is supposed to
    * outline a block. Both the admin notes and the cart's login notice were
    * relying on it, so a `role="note"` block that declares no border colour of
    * its own is flagged here.
    */
   test('every role="note" block declares a visible border colour', () => {
      const offenders: string[] = []

      for (const file of sources) {
         const body = readSource(file)
         for (const match of body.matchAll(/role="note"/g)) {
            // The opening tag runs from the nearest `<` to the matching `>`.
            const tagStart = body.lastIndexOf('<', match.index)
            const tagEnd = body.indexOf('>', match.index)
            const tag = body.slice(tagStart, tagEnd + 1)
            const line = body.slice(0, match.index).split('\n').length

            // An `AdminNote` carries its own classes, so only raw tags matter.
            if (tagStart === -1 || tag.includes('<AdminNote')) continue

            const hasVisible = /border-(?!border[\s"']|0\b|transparent)[\w-]+/.test(
               tag,
            )
            if (!hasVisible) offenders.push(`${path.relative(SRC_DIR, file)}:${line}`)
         }
      }

      expect(offenders).toEqual([])
   })

   test('the note keeps its tone on both surfaces', () => {
      render(<AdminNote>note body</AdminNote>)
      const note = screen.getByRole('note')

      // Tone pair on the border, surface on the background, readable text on
      // top. Dark adds only its own surface: the tokens are already themed.
      expect(note.className).toContain('border-tone-warning-text/80')
      expect(note.className).toContain('bg-secondary/40')
      expect(note.className).toContain('text-secondary-foreground')
      expect(note.className).toContain('dark:bg-brand-ink/30')

      // The original bug: dark mode overrode the text to a surface token.
      expect(note.className).not.toMatch(/text-secondary(?!-)/)
   })
})

/** Recursive file walk — the repo has no glob dependency at test time. */
function collect(dir: string, pattern: RegExp): string[] {
   const out: string[] = []
   // eslint-disable-next-line security/detect-non-literal-fs-filename -- recursion from src/
   for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = path.join(dir, entry.name)
      if (entry.isDirectory()) out.push(...collect(child, pattern))
      else if (pattern.test(entry.name)) out.push(child)
   }
   return out
}
