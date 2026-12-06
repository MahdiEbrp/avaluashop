/**
 * The migration ledger: which SQL files have been applied, and when.
 *
 * Until now `scripts/vercel-build.sh` ran every file in `prisma/sql/` on every
 * build. That works because every migration is written to be idempotent, but it
 * has two costs: the deploy does work it does not need to, and nothing records
 * *when* a change reached production — so "did that index land?" can only be
 * answered by querying for its side effects.
 *
 * ---------------------------------------------------------------------------
 * What this deliberately does NOT do
 * ---------------------------------------------------------------------------
 *
 * It does not skip files already in the ledger. That is the obvious design and
 * it is a trap in this project: the search index gained its `pg_trgm` guard
 * *inside* an already-applied file. Re-running it fixes a database that lacked
 * the extension. Skipping it would silently leave that index missing forever,
 * and the only symptom would be a slow query — the exact class of silent
 * failure this codebase keeps producing.
 *
 * So the ledger here is an audit record, not a gate. It answers "when did this
 * reach production" without changing what the build applies. Gating on it is
 * possible once migrations can no longer be revised after the fact, and that is
 * a process change, not a code change.
 *
 * `MIGRATION_LEDGER_SKIP=1` opts into the gate. It exists so the behaviour can
 * be measured before it is trusted, not because it is the recommended default.
 */

/** Table name. Leading underscore keeps it out of the Prisma model namespace. */
export const LEDGER_TABLE = '_SqlMigration'

/**
 * True when the caller asked to skip already-recorded files.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
export function shouldSkipApplied(env = process.env) {
   return env.MIGRATION_LEDGER_SKIP === '1'
}

/**
 * Split the discovered files into ones to apply and ones already recorded.
 *
 * `apply` is every file unless the caller opted into skipping; `recorded` is
 * used for the log line either way, so an operator can see what was known.
 *
 * @param {readonly string[]} files every discovered migration path, in apply order
 * @param {readonly string[]} applied filenames already present in the ledger
 * @param {boolean} [skipApplied]
 * @returns {{ apply: string[], skipped: string[], recorded: string[] }}
 */
export function partitionMigrations(files, applied, skipApplied = false) {
   const known = new Set(applied)
   const basename = (path) => path.split('/').pop() ?? path
   const recorded = files.filter((file) => known.has(basename(file)))

   if (!skipApplied) return { apply: [...files], skipped: [], recorded }

   return {
      apply: files.filter((file) => !known.has(basename(file))),
      skipped: files.filter((file) => known.has(basename(file))),
      recorded,
   }
}

/** `CREATE TABLE IF NOT EXISTS` for the ledger itself. */
export const LEDGER_DDL = `
CREATE TABLE IF NOT EXISTS "${LEDGER_TABLE}" (
   "name" TEXT PRIMARY KEY,
   "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
)
`.trim()

/**
 * Statement recording one applied file. `ON CONFLICT DO NOTHING` keeps the
 * first application's timestamp: the point of the record is when the change
 * first reached the database, not the last time a build replayed it.
 *
 * @param {string} file
 * @returns {{ text: string, values: string[] }}
 */
export function recordStatement(file) {
   const name = file.split('/').pop() ?? file
   return {
      text: `INSERT INTO "${LEDGER_TABLE}" ("name") VALUES ($1) ON CONFLICT ("name") DO NOTHING`,
      values: [name],
   }
}
