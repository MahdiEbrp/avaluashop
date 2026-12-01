import InstallPage, { metadata } from '@/app/install/page'
import { APP_VERSION } from '@/lib/app-version'
import { MAIL_SETTING_ID } from '@/lib/mail-settings'
import { render, screen } from '@testing-library/react'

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
/* The wizard itself has its own suite; here only the props the page derives
   from the database and the gate are under test. */
vi.mock('@/app/install/components/install-wizard', () => ({
   InstallWizard: (props: {
      unavailable: string | null
      version: string
      mailPasswordStored: boolean
   }) => (
      <div
         data-testid="wizard"
         data-unavailable={props.unavailable ?? 'none'}
         data-version={props.version}
         data-mail-password={String(props.mailPasswordStored)}
      />
   ),
}))

const COMPLETED_AT = new Date('2026-02-01T09:30:00.000Z')
/* A sealed-blob-shaped string; the page must only ever report its presence. */
const SEALED_BLOB = 'v2.sealed.blob' // NOSONAR — a fixture, not a credential

beforeEach(() => {
   prismaMock.installationState.findUnique.mockResolvedValue(null)
   prismaMock.owner.count.mockResolvedValue(0)
   prismaMock.mailSetting.findUnique.mockResolvedValue(null)
   redirect.mockClear()
})

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* the state reader logs; assertions are on what the page renders */
   })
}

function gate() {
   return screen.getByTestId('wizard')
}

async function renderPage() {
   render(await InstallPage())
}

describe('/install metadata', () => {
   it('is never indexed and never cached', () => {
      expect(metadata.robots).toEqual({ index: false, follow: false })
      expect(metadata.title).toBeTruthy()
      expect(metadata.description).toBeTruthy()
   })
})

describe('/install page', () => {
   it('renders the wizard for a fresh deployment', async () => {
      await renderPage()

      expect(gate()).toHaveAttribute('data-unavailable', 'none')
      expect(gate()).toHaveAttribute('data-version', APP_VERSION)
   })

   it('sends an installed deployment to the administrator login', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: COMPLETED_AT,
      })

      await expect(InstallPage()).rejects.toBeInstanceOf(RedirectError)
      expect(redirect).toHaveBeenCalledWith('/admin/login')
   })

   it('tells the wizard a mail password is already sealed', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         passwordEncrypted: SEALED_BLOB,
      })

      await renderPage()

      expect(gate()).toHaveAttribute('data-mail-password', 'true')
      expect(prismaMock.mailSetting.findUnique).toHaveBeenCalledWith({
         where: { id: MAIL_SETTING_ID },
         select: { passwordEncrypted: true },
      })
   })

   it('never leaks the sealed password into the markup', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         passwordEncrypted: SEALED_BLOB,
      })

      await renderPage()

      expect(document.body.innerHTML).not.toContain(SEALED_BLOB)
   })

   it('asks for the password when the settings row holds none', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         passwordEncrypted: null,
      })

      await renderPage()

      expect(gate()).toHaveAttribute('data-mail-password', 'false')
   })

   it('still renders the wizard when the settings row cannot be read', async () => {
      silence()
      prismaMock.mailSetting.findUnique.mockRejectedValue(
         new Error('column does not exist')
      )

      await renderPage()

      expect(gate()).toHaveAttribute('data-mail-password', 'false')
      expect(gate()).toHaveAttribute('data-unavailable', 'none')
   })

   it('shows a schema diagnostic instead of a form when the schema is missing', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )

      await renderPage()

      expect(gate()).toHaveAttribute('data-unavailable', 'schema_not_applied')
      expect(gate()).toHaveAttribute('data-mail-password', 'false')
      expect(prismaMock.mailSetting.findUnique).not.toHaveBeenCalled()
   })

   it('shows a database diagnostic when the database is unreachable', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('cannot reach server'), { code: 'P1001' })
      )

      await renderPage()

      expect(gate()).toHaveAttribute('data-unavailable', 'database_unreachable')
   })

   it('does not redirect when the database is unreachable', async () => {
      silence()
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('cannot reach server'), { code: 'P1001' })
      )

      await renderPage()

      expect(redirect).not.toHaveBeenCalled()
   })
})
