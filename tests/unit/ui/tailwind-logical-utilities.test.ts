import path from 'node:path'
import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

/**
 * Proof that the logical utilities the admin UI now uses actually mirror in RTL.
 *
 * `rtl-classes.test.ts` stops `pl-8` from being *written*. This file answers the
 * other half of the question — whether the replacements mean what the guard
 * claims they mean. A guard whose replacement is also wrong is worse than no
 * guard: it fails loudly on the correct spelling and quietly approves a broken
 * one.
 *
 * It compiles the project's real `globals.css` through the same Tailwind the
 * build uses, so this reads the generated CSS rather than a hardcoded table of
 * assumptions. If Tailwind ever changes what `ps-` emits, this fails here
 * instead of in a browser at 375px.
 *
 * What it cannot do: tell you how the page *looks*. That still needs a browser.
 * It can tell you, exactly, whether a class resolves to a direction-aware
 * property or to a frozen side.
 */

const LOGICAL = {
   'ps-2': /padding-inline-start/,
   'pe-2': /padding-inline-end/,
   'ms-2': /margin-inline-start/,
   'me-2': /margin-inline-end/,
   'start-0': /inset-inline-start/,
   'end-0': /inset-inline-end/,
   'text-start': /text-align:\s*start/,
   'text-end': /text-align:\s*end/,
   'border-s': /border-inline-start/,
} as const

const PHYSICAL = {
   'pl-8': /padding-left/,
   'pr-8': /padding-right/,
   'ml-8': /margin-left/,
   'left-0': /^\s*left:/,
   'text-left': /text-align:\s*left/,
} as const

/** The two bare imports Tailwind's compiler cannot resolve by itself. */
const ENTRY_STYLESHEETS: Record<string, string> = {
   tailwindcss: 'node_modules/tailwindcss/index.css',
   'tw-animate-css': 'node_modules/tw-animate-css/dist/tw-animate.css',
}

/** The rule body Tailwind generated for one utility, or `null`. */
function ruleFor(css: string, utility: string): string | null {
   /* Utilities are emitted as `.name{…}` inside `@layer utilities`. Matching the
      selector at a boundary keeps `.pl-8` from being found inside `.pl-80`. */
   const escaped = utility.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
   // eslint-disable-next-line security/detect-non-literal-regexp -- the utilities are the literals two lines above
   const pattern = new RegExp(String.raw`\.${escaped}\s*\{([^}]*)\}`)

   return pattern.exec(css)?.[1] ?? null
}

/**
 * Token names declared in one CSS block, given the line the block starts on.
 *
 * `found` is checked rather than assumed: a renamed selector would otherwise
 * make the comparison trivially pass by comparing two empty sets.
 */
function tokensIn(css: string, startPattern: RegExp): Set<string> {
   const lines = css.split('\n')
   const start = lines.findIndex((line) => startPattern.test(line))
   expect(start, `no block matching ${String(startPattern)}`).toBeGreaterThan(-1)

   const end = lines.findIndex(
      (line, index) => index > start && /^\s*\}/.test(line)
   )
   const names = lines
      .slice(start, end)
      .map((line) => /^\s*--([\w-]+)\s*:/.exec(line)?.[1])
      .filter(Boolean) as string[]

   return new Set(names)
}

describe('tailwind logical utilities', () => {
   /* Compiled once: `compile()` reads the filesystem and is the slow part. */
   let css = ''

   it('compiles the project stylesheet', async () => {
      const { compile } = await import('tailwindcss')

      const source = await readFile('src/app/globals.css', 'utf8')
      const compiler = await compile(source, {
         base: process.cwd(),
         loadStylesheet: async (id, base) => {
            const entry = ENTRY_STYLESHEETS[id]
            if (entry) {
               return {
                  path: entry,
                  base: process.cwd(),
                  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed map of two package stylesheets
                  content: await readFile(entry, 'utf8'),
               }
            }
            let resolved = path.resolve(base, id)
            if (!resolved.endsWith('.css')) resolved += '.css'

            return {
               path: resolved,
               base,
               // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved from an `@import` in globals.css
               content: await readFile(resolved, 'utf8'),
            }
         },
      })

      css = compiler.build([...Object.keys(LOGICAL), ...Object.keys(PHYSICAL)])

      expect(css.length).toBeGreaterThan(1000)
   })

   it.each(Object.entries(LOGICAL))(
      '%s compiles to a direction-aware property',
      (utility, pattern) => {
         const rule = ruleFor(css, utility)
         expect(rule, `${utility} produced no rule`).toBeTruthy()
         expect(rule, `${utility} is not direction-aware: ${String(rule)}`).toMatch(
            pattern
         )
         /* The negative half is the point: a logical utility must *not* also
            emit a physical property, or it would pad the wrong side too. */
         expect(rule).not.toMatch(
            /padding-(left|right):|margin-(left|right):|text-align:\s*(left|right)/
         )
      }
   )

   it.each(Object.entries(PHYSICAL))(
      '%s still compiles to a frozen side (which is why the guard bans it)',
      (utility, pattern) => {
         /* Not a failure of Tailwind: `pl-8` is a legitimate utility. It is a
            failure for this project, and the assertion documents that the
            banned list is banned for a real reason. */
         const rule = ruleFor(css, utility)
         expect(rule, `${utility} produced no rule`).toBeTruthy()
         expect(rule).toMatch(pattern)
         expect(rule).not.toMatch(/inline-(start|end)/)
      }
   )
})

describe('theme tokens', () => {
   /**
    * Every token declared for light must also be declared for dark, and vice
    * versa.
    *
    * This is the difference between «we support a dark theme» and «some
    * components are invisible at night». A component reads `--tone-success`;
    * if `:root` declares it and `.dark` does not, the dark block inherits
    * nothing for it — these two blocks are the only source, so the declaration
    * is simply absent and the surface renders with a missing colour. There is
    * no `dark:` variant to save it, by design: the tokens are supposed to be
    * self-contained.
    */
   it('declares the same tokens in light and dark', async () => {
      const css = await readFile('src/app/globals.css', 'utf8')
      const light = tokensIn(css, /^\s*:root\s*\{/)
      const dark = tokensIn(css, /^\s*\.dark\s*\{/)

      expect(light.size, 'the light block looks empty').toBeGreaterThan(10)
      expect([...light].filter((name) => !dark.has(name))).toEqual([])
      expect([...dark].filter((name) => !light.has(name))).toEqual([])
   })

   it('gives each semantic tone a text variant that is readable on its wash', async () => {
      /* The pattern everywhere in the admin is `bg-tone-X/12` + `text-tone-X-text`.
         A tone without its `-text` partner means a badge whose foreground is
         the plain tone — the pairing that fails contrast against its own wash. */
      const css = await readFile('src/app/globals.css', 'utf8')

      /* The four names are literals here, so building the pattern from them is
         not the open-ended case this rule is about. */
      for (const tone of ['success', 'warning', 'danger', 'info']) {
         // eslint-disable-next-line security/detect-non-literal-regexp -- tone is one of four literals in this loop
         const wash = new RegExp(String.raw`--tone-${tone}\s*:`)
         // eslint-disable-next-line security/detect-non-literal-regexp -- same four literals
         const textStep = new RegExp(String.raw`--tone-${tone}-text\s*:`)

         expect(css, `${tone} has no wash`).toMatch(wash)
         expect(css, `${tone} has no readable text step`).toMatch(textStep)
      }
   })
})
