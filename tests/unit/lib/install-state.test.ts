import {
   INSTALLATION_STATE_ID,
   UNINSTALLED,
   classifyDatabaseError,
   isInstalled,
   legacyInstallationDetected,
   readInstallationState,
} from '@/lib/install-state'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const COMPLETED_AT = new Date('2026-05-01T10:00:00.000Z')

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* the state reader logs; assertions are on the returned snapshot */
   })
}

beforeEach(() => {
   prismaMock.installationState.findUnique.mockResolvedValue(null)
   prismaMock.user.count.mockResolvedValue(0)
})

describe('classifyDatabaseError', () => {
   it('recognises a missing table by Prisma code, driver code and message', () => {
      expect(
         classifyDatabaseError(
            Object.assign(new Error('boom'), { code: 'P2021' })
         )
      ).toEqual({ reason: 'schema_not_applied', detail: 'SCHEMA_NOT_APPLIED' })

      expect(
         classifyDatabaseError(
            Object.assign(new Error('boom'), { code: '42P01' })
         ).reason
      ).toBe('schema_not_applied')

      expect(
         classifyDatabaseError(
            new Error('relation "InstallationState" does not exist')
         ).reason
      ).toBe('schema_not_applied')

      expect(
         classifyDatabaseError(new Error('table Owner does not exist')).reason
      ).toBe('schema_not_applied')
   })

   it('reads a column-level failure as an unapplied schema too', () => {
      expect(
         classifyDatabaseError(
            Object.assign(new Error('boom'), { code: 'P2022' })
         ).reason
      ).toBe('schema_not_applied')
      expect(
         classifyDatabaseError(
            Object.assign(new Error('boom'), { code: '42703' })
         ).reason
      ).toBe('schema_not_applied')
   })

   it('walks the cause chain and the adapter error kind', () => {
      expect(
         classifyDatabaseError(
            new Error('wrapped', {
               cause: Object.assign(new Error('inner'), { code: 'P2021' }),
            })
         ).reason
      ).toBe('schema_not_applied')

      expect(
         classifyDatabaseError({
            meta: { driverAdapterError: { kind: 'P2021' } },
         }).reason
      ).toBe('schema_not_applied')

      expect(classifyDatabaseError({ meta: { code: 'P2021' } }).reason).toBe(
         'schema_not_applied'
      )
   })

   it('reports an unreachable database with the underlying code', () => {
      expect(
         classifyDatabaseError(
            Object.assign(new Error('connect ECONNREFUSED'), { code: 'P1001' })
         )
      ).toEqual({ reason: 'database_unreachable', detail: 'P1001' })
   })

   it('defaults to unreachable for anything it cannot name', () => {
      expect(classifyDatabaseError('weird')).toEqual({
         reason: 'database_unreachable',
         detail: 'DATABASE_UNAVAILABLE',
      })
      expect(classifyDatabaseError(new Error('socket hang up'))).toEqual({
         reason: 'database_unreachable',
         detail: 'DATABASE_UNAVAILABLE',
      })
   })

   it('stops walking a cyclic cause chain', () => {
      const outer = new Error('outer') as Error & { cause?: unknown }
      const middle = new Error('middle') as Error & { cause?: unknown }
      const inner = new Error('inner') as Error & { cause?: unknown }
      outer.cause = middle
      middle.cause = inner
      inner.cause = outer

      expect(classifyDatabaseError(outer).reason).toBe('database_unreachable')
   })
})

describe('legacyInstallationDetected', () => {
   it('only accepts owners when no wizard record exists at all', () => {
      expect(legacyInstallationDetected(null, 1)).toBe(true)
      expect(legacyInstallationDetected(null, 0)).toBe(false)
      /* A record — even an incomplete one — is authoritative. */
      expect(legacyInstallationDetected({ completedAt: null }, 3)).toBe(false)
   })
})

describe('readInstallationState', () => {
   it('reports an installation that the wizard completed', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: COMPLETED_AT,
      })

      const snapshot = await readInstallationState()

      expect(snapshot).toEqual({
         status: 'installed',
         completedAt: COMPLETED_AT,
         legacy: false,
         reason: null,
         detail: null,
      })
      expect(prismaMock.user.count).not.toHaveBeenCalled()
   })

   it('reports an uninstalled database when the record exists but is empty', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: null,
      })

      await expect(readInstallationState()).resolves.toEqual(UNINSTALLED)
      /* The record is authoritative: owners are not consulted. */
      expect(prismaMock.user.count).not.toHaveBeenCalled()
   })

   it('reports an uninstalled database when there is no record and no owner', async () => {
      await expect(readInstallationState()).resolves.toEqual(UNINSTALLED)
      expect(prismaMock.installationState.findUnique).toHaveBeenCalledWith(
         expect.objectContaining({ where: { id: INSTALLATION_STATE_ID } })
      )
   })

   it('recognises a legacy installation that predates the wizard', async () => {
      prismaMock.user.count.mockResolvedValue(1)

      await expect(readInstallationState()).resolves.toEqual({
         status: 'installed',
         completedAt: null,
         legacy: true,
         reason: null,
         detail: null,
      })
   })

   it('never treats a database outage as "not installed"', async () => {
      const errorSpy = silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('connect ECONNREFUSED'), { code: 'P1001' })
      )

      await expect(readInstallationState()).resolves.toEqual({
         status: 'unavailable',
         completedAt: null,
         legacy: false,
         reason: 'database_unreachable',
         detail: 'P1001',
      })

      /* The wizard handles this by showing `unavailable`, so no response ever
         reaches `onRequestError`. This line is the failure's only record, so it
         has to be the searchable kind — a bare `[INSTALL_STATE]` tag with a
         stack cannot be grouped or alerted on. */
      expect(errorSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(errorSpy.mock.calls[0][0]))).toMatchObject({
         event: 'request_error',
         severity: 'error',
         routePath: '/api/install/status',
         errorCode: 'P1001',
      })
   })

   it('never treats a missing table as "not installed" either', async () => {
      const errorSpy = silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )

      await expect(readInstallationState()).resolves.toMatchObject({
         status: 'unavailable',
         reason: 'schema_not_applied',
         detail: 'SCHEMA_NOT_APPLIED',
      })
      expect(errorSpy).toHaveBeenCalled()
   })

   it('counts administrators, not customers, when detecting a legacy install', async () => {
      /* The merge made `User` hold both. A shop with a thousand shoppers and no
         administrator must still report `uninstalled`, or the wizard never runs
         and the operator has no way in. */
      await readInstallationState()

      const [{ where }] = prismaMock.user.count.mock.calls[0] as [{ where: unknown }]
      expect(where).toEqual({ NOT: { isCustomer: true } })

      prismaMock.user.count.mockResolvedValue(1000)
      /* The count is the whole signal; `legacyInstallationDetected` is where it
         turns into a verdict. */
      expect(legacyInstallationDetected(null, 1000)).toBe(true)
   })

   it('classifies an outage during the legacy owner count too', async () => {
      const errorSpy = silence()
      prismaMock.user.count.mockRejectedValue(
         Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })
      )

      await expect(readInstallationState()).resolves.toMatchObject({
         status: 'unavailable',
         reason: 'database_unreachable',
         detail: 'ETIMEDOUT',
      })
      expect(errorSpy).toHaveBeenCalled()
   })
})

/** A snapshot with nothing but the state under test set. */
function snapshot(status: 'uninstalled' | 'installed' | 'unavailable') {
   return {
      status,
      completedAt: null,
      legacy: false,
      reason: null,
      detail: null,
   }
}

describe('state predicates', () => {
   it('isInstalled is true only for the installed state', () => {
      expect(isInstalled(snapshot('uninstalled'))).toBe(false)
      expect(isInstalled(snapshot('installed'))).toBe(true)
      expect(isInstalled(snapshot('unavailable'))).toBe(false)
   })
})
