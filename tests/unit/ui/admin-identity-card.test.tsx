/**
 * «هویت و تماس» — the read-only facts card.
 *
 * Nothing here changes state, so the tests are about the *pairs*: every proof
 * row has a verified and an unverified face, and every optional fact has a value
 * and an empty face. A card that only ever shows the happy path teaches an
 * operator to read «no badge» as «fine».
 */
import { IdentityCard } from '@/app/admin/(dashboard)/users/[userId]/components/identity-card'
import type { AdminUserDetail } from '@/lib/admin/user-detail'
import { render, screen } from '@testing-library/react'

/** The card takes its translator as a prop; echo the key so assertions name it. */
const t = (key: string) => key

const base = {
   id: 'u1',
   name: 'سارا',
   email: 'sara@example.com',
   phone: '09121234567',
   isEmailVerified: true,
   isPhoneVerified: true,
   isEmailSubscribed: true,
   isPhoneSubscribed: true,
   birthday: '1370/01/01',
   referralCode: 'FRIEND10',
   createdAt: new Date('2024-03-01T10:00:00Z'),
   updatedAt: new Date('2024-04-02T11:30:00Z'),
} as unknown as AdminUserDetail

describe('identity card', () => {
   it('shows a verified badge for each proved contact', () => {
      render(<IdentityCard user={base} t={t} />)

      expect(screen.getAllByText('verified')).toHaveLength(2)
      expect(screen.queryByText('unverifiedBadge')).not.toBeInTheDocument()
   })

   it('shows an unverified badge when nothing has been proved', () => {
      render(
         <IdentityCard
            user={{ ...base, isEmailVerified: false, isPhoneVerified: false }}
            t={t}
         />
      )

      expect(screen.getAllByText('unverifiedBadge')).toHaveLength(2)
      expect(screen.queryByText('verified')).not.toBeInTheDocument()
   })

   it('marks a subscribed contact and stays quiet otherwise', () => {
      const { rerender } = render(<IdentityCard user={base} t={t} />)
      expect(screen.getAllByText('subscribed')).toHaveLength(2)

      rerender(
         <IdentityCard
            user={{ ...base, isEmailSubscribed: false, isPhoneSubscribed: false }}
            t={t}
         />
      )
      expect(screen.queryByText('subscribed')).not.toBeInTheDocument()
   })

   it('falls back to a dash for each missing value', () => {
      /* Four dashes, not one: a shared placeholder tells the reader which fact is
         missing, which is the whole point of showing them separately. */
      render(
         <IdentityCard
            user={{ ...base, email: '', phone: '', birthday: '', referralCode: '' }}
            t={t}
         />
      )

      expect(screen.getAllByText('—')).toHaveLength(4)
   })

   it('shows the referral code in a monospace, LTR run', () => {
      /* Latin code inside an RTL page: without `dir="ltr"` it renders mirrored
         and an operator reading it back to a customer gets it wrong. */
      const { container } = render(<IdentityCard user={base} t={t} />)

      const code = screen.getByText('FRIEND10')
      expect(code).toHaveAttribute('dir', 'ltr')
      expect(container.querySelector('.font-mono')).toBe(code)
   })

   it('formats both dates as Jalali day and time, not ISO', () => {
      /* The exact day depends on the timezone the test runs in; what matters is
         the format — `yyyy/MM/dd HH:mm` in the Jalali calendar, which starts in
         the 14xx range, never `2024-03-01` and never a bare date. */
      render(<IdentityCard user={base} t={t} />)

      const dates = screen.getAllByText(/^14\d\d\/\d\d\/\d\d \d\d:\d\d$/)
      expect(dates).toHaveLength(2)
      expect(screen.queryByText(/2024-03-01/)).not.toBeInTheDocument()
   })
})
