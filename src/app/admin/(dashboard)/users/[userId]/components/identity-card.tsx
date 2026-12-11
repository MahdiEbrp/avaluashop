import { StatusBadge } from '@/components/admin/ui/status-badge'
import type { AdminUserDetail } from '@/lib/admin/user-detail'
import { format } from 'date-fns-jalali'

/**
 * «هویت و تماس» — the facts the profile form does not edit.
 *
 * The form on the overview edits name, email, phone and the ban flag. This card
 * answers the questions those fields cannot: has the address been *proved*, has
 * the number, what did the person give as a birthday, and which referral code
 * did they arrive with. Verification is shown as a badge rather than a checkbox
 * because it is not something an operator may change here — the security tab
 * owns the "verify manually" action, and it is a deliberate one.
 */
export function IdentityCard({
   user,
   t,
}: Readonly<{
   user: AdminUserDetail
   /* The translations arrive as a prop rather than being awaited here: this is
      a plain component, not an async one, so the page can render it inside a
      test's synchronous `render` and the identity card does not hold up the
      whole tree while a translator resolves. */
   t: (key: string) => string
}>) {
   const rows: { label: string; value: React.ReactNode }[] = [
      {
         label: t('identityEmail'),
         value: (
            <div className="flex flex-wrap items-center gap-2">
               <span dir="ltr">{user.email || '—'}</span>
               <StatusBadge
                  status={user.isEmailVerified ? 'success' : 'warning'}
                  dot={false}
               >
                  {t(user.isEmailVerified ? 'verified' : 'unverifiedBadge')}
               </StatusBadge>
               {user.isEmailSubscribed ? (
                  <span className="text-2xs text-muted-foreground">
                     {t('subscribed')}
                  </span>
               ) : null}
            </div>
         ),
      },
      {
         label: t('identityPhone'),
         value: (
            <div className="flex flex-wrap items-center gap-2">
               <span dir="ltr">{user.phone || '—'}</span>
               <StatusBadge
                  status={user.isPhoneVerified ? 'success' : 'warning'}
                  dot={false}
               >
                  {t(user.isPhoneVerified ? 'verified' : 'unverifiedBadge')}
               </StatusBadge>
               {user.isPhoneSubscribed ? (
                  <span className="text-2xs text-muted-foreground">
                     {t('subscribed')}
                  </span>
               ) : null}
            </div>
         ),
      },
      {
         label: t('identityBirthday'),
         /* `birthday` is a `String?` in the schema, not a `Date` — it holds a
            Jalali date the customer typed. Formatting it as a Date would need a
            parse that can fail on exactly the values nobody validated. */
         value: user.birthday || '—',
      },
      {
         label: t('identityReferral'),
         value: user.referralCode ? (
            <span dir="ltr" className="font-mono text-xs">
               {user.referralCode}
            </span>
         ) : (
            '—'
         ),
      },
      {
         label: t('identityJoined'),
         value: format(user.createdAt, 'yyyy/MM/dd HH:mm'),
      },
      {
         label: t('identityUpdated'),
         /* Not "last login" — there is no such column, and presenting an update
            timestamp as one would be a lie in a column operators trust. */
         value: format(user.updatedAt, 'yyyy/MM/dd HH:mm'),
      },
   ]

   return (
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
         {rows.map((row) => (
            <div key={row.label} className="space-y-0.5">
               <dt className="text-2xs font-medium text-muted-foreground">
                  {row.label}
               </dt>
               <dd>{row.value}</dd>
            </div>
         ))}
      </dl>
   )
}
