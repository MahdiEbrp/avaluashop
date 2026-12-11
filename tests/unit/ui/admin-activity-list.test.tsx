/**
 * The history tab.
 *
 * Two rules are worth pinning. The tab must render a diff as *field names*, not
 * as values — a support screenshot of a changed address is a data leak that
 * nobody notices. And a page past the end must say so rather than showing an
 * empty box, because an empty box reads as "this account has no history".
 */
import { ActivityList, type ActivityRow } from '@/app/admin/(dashboard)/users/[userId]/components/activity-list'
import { render, screen } from '@testing-library/react'

const row = (overrides: Partial<ActivityRow> = {}): ActivityRow => ({
   id: 'a1',
   action: 'USER_UPDATE',
   actorId: 'owner-1',
   actorRole: 'owner',
   changes: { email: { from: 'a@b.co', to: 'c@d.co' } },
   metadata: null,
   createdAt: new Date('2026-01-02T03:04:00Z'),
   ...overrides,
})

describe('activity list', () => {
   it('names the action in Persian', () => {
      render(<ActivityList rows={[row()]} page={1} total={1} pageSize={20} />)

      expect(screen.getByText('ویرایش مشخصات')).toBeInTheDocument()
      expect(screen.queryByText('USER_UPDATE')).not.toBeInTheDocument()
   })

   it('lists the changed field names without their values', () => {
      render(<ActivityList rows={[row()]} page={1} total={1} pageSize={20} />)

      expect(screen.getByText(/فیلدهای تغییرکرده: email/)).toBeInTheDocument()
      /* The addresses must not reach the DOM. */
      expect(screen.queryByText(/a@b\.co/)).not.toBeInTheDocument()
      expect(screen.queryByText(/c@d\.co/)).not.toBeInTheDocument()
   })

   it('shows an unknown action verbatim instead of dropping the row', () => {
      /* A new action shipped by another branch must still be visible; hiding it
         would make the trail look shorter than it is. */
      render(
         <ActivityList
            rows={[row({ action: 'FUTURE_ACTION', changes: null })]}
            page={1}
            total={1}
            pageSize={20}
         />
      )

      expect(screen.getByText('FUTURE_ACTION')).toBeInTheDocument()
   })

   it('says the history is empty rather than rendering nothing', () => {
      render(<ActivityList rows={[]} page={1} total={0} pageSize={20} />)

      expect(
         screen.getByText('هنوز رویدادی برای این کاربر ثبت نشده است.')
      ).toBeInTheDocument()
   })

   it('offers older rows only when there are some', () => {
      render(<ActivityList rows={[row()]} page={1} total={40} pageSize={20} />)

      expect(screen.getByRole('link', { name: 'قدیمی‌تر' })).toHaveAttribute(
         'href',
         '?tab=activity&page=2'
      )
      expect(screen.queryByRole('link', { name: 'جدیدتر' })).not.toBeInTheDocument()
   })

   it('offers newer rows on a later page', () => {
      render(<ActivityList rows={[row()]} page={2} total={40} pageSize={20} />)

      expect(screen.getByRole('link', { name: 'جدیدتر' })).toHaveAttribute(
         'href',
         '?tab=activity&page=1'
      )
      expect(screen.queryByRole('link', { name: 'قدیمی‌تر' })).not.toBeInTheDocument()
   })
})
