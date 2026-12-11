import { reportRequestError } from '@/lib/observability/errors'
import prisma from '@/lib/prisma'

/**
 * The single source of truth for "is this deployment installed?".
 *
 * There are exactly three answers, and they must never be conflated:
 *
 *   - `uninstalled` — the database answers, the install tables exist, and
 *     `InstallationState.completedAt` is null (or the singleton row does not
 *     exist yet). Only in this state may the wizard run.
 *   - `installed`   — `InstallationState.completedAt` is set, or the database
 *     predates the wizard and already holds an administrator. Installation is
 *     permanent: deleting every Owner does not re-open it, because the marker
 *     is a separate row.
 *   - `unavailable` — the database cannot be reached, or the install tables
 *     have not been created. The wizard must *not* run here: it would create
 *     an administrator in a database that is about to be reset, or claim
 *     success while nothing was written. The operator gets a diagnostic.
 */

export const INSTALLATION_STATE_ID = 'default'

export type InstallationStatus = 'uninstalled' | 'installed' | 'unavailable'

export interface InstallationSnapshot {
   status: InstallationStatus
   /** Set only for `installed`. */
   completedAt: Date | null
   /** `installed` and found through the legacy-adoption rule below. */
   legacy: boolean
   /** Machine-readable reason for `unavailable`; `null` otherwise. */
   reason: 'database_unreachable' | 'schema_not_applied' | null
   /** Short diagnostic code for `unavailable`; never contains credentials. */
   detail: string | null
}

export const UNINSTALLED: InstallationSnapshot = {
   status: 'uninstalled',
   completedAt: null,
   legacy: false,
   reason: null,
   detail: null,
}

/**
 * Prisma `P2021`/`P2022` and Postgres `42P01`/`42703` mean "the table or column
 * is not there" — the schema was not applied. `P1001`/`P1002`/`P1017` and the
 * driver's socket errors mean the database itself is out of reach.
 */
const MISSING_RELATION =
   // eslint-disable-next-line sonarjs/super-linear-regex -- anchored keyword + non-greedy tail on short driver messages; no nesting
   /(?:relation|table|column)\s+.*?\s+does not exist/i

export interface DatabaseFailure {
   reason: 'database_unreachable' | 'schema_not_applied'
   detail: string
}

function codesOf(error: unknown): string[] {
   const codes: string[] = []
   let current: unknown = error

   /* Prisma wraps the driver error in `cause` (and, with a driver adapter, in
      `meta.driverAdapterError`), so the whole chain is inspected. */
   for (
      let depth = 0;
      depth < 4 && current !== null && typeof current === 'object';
      depth += 1
   ) {
      const record = current as {
         code?: unknown
         cause?: unknown
         meta?: { code?: unknown; driverAdapterError?: { kind?: unknown } }
      }

      if (typeof record.code === 'string') codes.push(record.code.toUpperCase())
      if (typeof record.meta?.code === 'string') {
         codes.push(record.meta.code.toUpperCase())
      }
      if (typeof record.meta?.driverAdapterError?.kind === 'string') {
         codes.push(record.meta.driverAdapterError.kind.toUpperCase())
      }

      current = record.cause
   }

   return codes
}

/**
 * Maps a thrown database error onto the third state. Anything not clearly a
 * missing table is reported as a connectivity problem, because "stop and show
 * a diagnostic" is always the safe answer for the wizard.
 */
export function classifyDatabaseError(error: unknown): DatabaseFailure {
   const codes = codesOf(error)
   const message = error instanceof Error ? error.message : String(error)

   if (
      MISSING_RELATION.test(message) ||
      codes.some((code) => ['P2021', 'P2022', '42P01', '42703'].includes(code))
   ) {
      return { reason: 'schema_not_applied', detail: 'SCHEMA_NOT_APPLIED' }
   }

   return {
      reason: 'database_unreachable',
      detail: codes[0] ?? 'DATABASE_UNAVAILABLE',
   }
}

/**
 * The legacy rule, deliberately narrow: owners are only accepted as proof of a
 * previous installation when the deployment has no wizard record at all. Once
 * the record exists it is the only authority, so deleting Owners can never be
 * mistaken for "never installed".
 */
export function legacyInstallationDetected(
   state: { completedAt: Date | null } | null,
   ownerCount: number
): boolean {
   return state === null && ownerCount > 0
}

/**
 * Reads the installation state. Database failures are classified instead of
 * swallowed: an unreachable database or a missing table must never look like
 * "not installed yet".
 */
export async function readInstallationState(): Promise<InstallationSnapshot> {
   try {
      const state = await prisma.installationState.findUnique({
         where: { id: INSTALLATION_STATE_ID },
         select: { completedAt: true },
      })

      if (state?.completedAt) {
         return {
            status: 'installed',
            completedAt: state.completedAt,
            legacy: false,
            reason: null,
            detail: null,
         }
      }

      if (state) return UNINSTALLED

      /* No wizard record: a fresh database, or one installed before the wizard
         existed. An administrator is the only evidence available.

         Counted as "not a customer" rather than by role, so the answer does not
         depend on the Role/UserRole rows having been seeded yet: this runs on
         the boot path, before any migration has necessarily been applied, and a
         lookup that throws here would turn a working deployment into
         `unavailable`. `Owner` no longer exists — see
         prisma/sql/2027-01-05-merge-owner-into-user.sql. */
      const owners = await prisma.user.count({ where: { NOT: { isCustomer: true } } })
      if (!legacyInstallationDetected(state, owners)) return UNINSTALLED

      return {
         status: 'installed',
         completedAt: null,
         legacy: true,
         reason: null,
         detail: null,
      }
   } catch (error) {
      /* A database that cannot answer is a real 5xx-class condition, but the
         caller (the install wizard, the storefront guard) handles it by showing
         `unavailable`, so no response reaches `onRequestError` and this is the
         only line the failure gets. It is structured like every other one. */
      reportRequestError(
         error,
         {},
         { routeType: 'route', routePath: '/api/install/status' }
      )

      const { reason, detail } = classifyDatabaseError(error)

      return {
         status: 'unavailable',
         completedAt: null,
         legacy: false,
         reason,
         detail,
      }
   }
}

/** Installation is permanent; this is the answer every guard checks first. */
export function isInstalled(snapshot: InstallationSnapshot): boolean {
   return snapshot.status === 'installed'
}
