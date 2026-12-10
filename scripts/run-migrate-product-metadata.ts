/**
 * Entry point for `migrate-product-metadata.ts`.
 *
 * The runner lives in its own file because `tsx` compiles to CJS here, where
 * top-level `await` is rejected — and a promise chain in the same module that
 * defines `main` trips `unicorn/prefer-top-level-await` regardless of how the
 * output format is configured. One file that only runs, one that only defines.
 *
 *   npx tsx scripts/run-migrate-product-metadata.ts --dry-run
 */
import { main, prisma } from './migrate-product-metadata'

/* An IIFE rather than a `.then()` chain or top-level `await`: the chain trips
   `unicorn/prefer-top-level-await`, and this project compiles scripts to CJS,
   where top-level await is a TransformError. */
async function run(): Promise<void> {
   try {
      await main()
   } catch (error: unknown) {
      console.error(error)
      process.exitCode = 1
   } finally {
      await prisma.$disconnect()
   }
}

void run()
