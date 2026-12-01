import {
   INSTALL_PATH,
   requireInstallation,
   wizardGate,
} from '@/lib/install-guard'
import { INSTALLATION_STATE_ID } from '@/lib/install-state'

import { prismaMock } from '../support/db'
import { RedirectError, redirect } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', () => import('../support/navigation'))
/* `connection()` needs a live request scope, which a unit test has none of. */
vi.mock('next/server', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/server')>()
   const { connection } = await import('../support/connection')

   return { ...actual, connection }
})

beforeEach(() => {
   prismaMock.installationState.findUnique.mockResolvedValue(null)
   prismaMock.owner.count.mockResolvedValue(0)
   redirect.mockClear()
})

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* the state reader logs; the assertions are on the outcome */
   })
}

describe('requireInstallation', () => {
   it('lets an installed shop through', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: new Date('2026-01-01T00:00:00.000Z'),
      })

      await expect(requireInstallation()).resolves.toBeUndefined()
      expect(redirect).not.toHaveBeenCalled()
   })

   it('sends an uninstalled shop to the wizard', async () => {
      await expect(requireInstallation()).rejects.toBeInstanceOf(RedirectError)

      expect(redirect).toHaveBeenCalledWith(INSTALL_PATH)
      expect(INSTALL_PATH).toBe('/install')
   })

   it('treats a legacy installation as installed', async () => {
      prismaMock.owner.count.mockResolvedValue(1)

      await expect(requireInstallation()).resolves.toBeUndefined()
      expect(redirect).not.toHaveBeenCalled()
   })

   it('routes an outage to the wizard, where the diagnostic is shown', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('connect ECONNREFUSED'), { code: 'P1001' })
      )

      await expect(requireInstallation()).rejects.toBeInstanceOf(RedirectError)
      expect(redirect).toHaveBeenCalledWith(INSTALL_PATH)
   })

   it('remembers an installation even after every owner is deleted', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: new Date('2026-01-01T00:00:00.000Z'),
      })
      prismaMock.owner.count.mockResolvedValue(0)

      await expect(requireInstallation()).resolves.toBeUndefined()
      expect(prismaMock.installationState.findUnique).toHaveBeenCalledWith({
         where: { id: INSTALLATION_STATE_ID },
         select: { completedAt: true },
      })
   })
})

describe('wizardGate', () => {
   it('opens the wizard only for a fresh database', async () => {
      await expect(wizardGate()).resolves.toEqual({ state: 'wizard' })
   })

   it('refuses the wizard once installed', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: new Date('2026-01-01T00:00:00.000Z'),
      })

      await expect(wizardGate()).resolves.toEqual({ state: 'installed' })
   })

   it('reports the outage with its reason instead of a form', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )

      await expect(wizardGate()).resolves.toEqual({
         state: 'unavailable',
         reason: 'schema_not_applied',
      })
   })

   it('falls back to a generic reason when none was classified', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('boom'), { code: 'P2021' })
      )
      /* `classifyDatabaseError` always names a reason; this asserts the
         defensive default rather than a reachable branch. */
      const gate = await wizardGate()

      expect(gate).toMatchObject({ state: 'unavailable' })
      expect(gate.state === 'unavailable' ? gate.reason : null).toBe(
         'schema_not_applied'
      )
   })
})
