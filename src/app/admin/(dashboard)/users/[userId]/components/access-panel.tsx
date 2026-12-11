'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { ROLE_RANK, SYSTEM_ROLE_IDS } from '@/lib/permissions'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * The access tab: which roles an administrator holds.
 *
 * Three pieces of context the operator needs before pressing save, and all
 * three are on screen at once rather than discovered afterwards:
 *
 * - **What each role grants**, read from a preview of the matrix. Ticking
 *   «انبار» and finding out later that it cannot see orders is the kind of
 *   surprise that produces a support ticket instead of a fix.
 * - **The rank ceiling.** A role at or above the operator's own rank is
 *   disabled, not silently refused on save. The route still refuses it — the UI
 *   is not the check — but an enabled checkbox that always fails is a lie.
 * - **The password.** Changing access is the one action here that can widen
 *   someone's reach, so it re-authenticates. A stolen session can rename a user;
 *   it must not be able to grant `owner`.
 */
const ROLE_LABELS = {
   owner: 'role_owner',
   admin: 'role_admin',
   sales: 'role_sales',
   catalog: 'role_catalog',
   support: 'role_support',
} as const

type SystemRole = keyof typeof ROLE_LABELS



/** The sections each role can reach, for the preview under its checkbox. */
const ROLE_SECTIONS = {
   owner: 'accessSectionsOwner',
   admin: 'accessSectionsAdmin',
   sales: 'accessSectionsSales',
   catalog: 'accessSectionsCatalog',
   support: 'accessSectionsSupport',
} as const

type Translator = ReturnType<typeof useTranslations<'adminUsers'>>

export function AccessPanel({
   userId,
   initialRoleIds,
   actorRoleIds,
   isSelf,
}: Readonly<{
   userId: string
   initialRoleIds: string[]
   /** The viewer's own roles, for the rank ceiling. */
   actorRoleIds: string[]
   /** True when the file belongs to the viewer; the route refuses either way. */
   isSelf: boolean
}>) {
   const t = useTranslations('adminUsers')
   const router = useRouter()
   const [selected, setSelected] = React.useState<string[]>(initialRoleIds)
   const [password, setPassword] = React.useState('')
   const [error, setError] = React.useState<string | null>(null)
   const [pending, setPending] = React.useState(false)

   /* `actorRoleIds` comes from the database and may name a role the matrix no
      longer knows — a half-applied migration, or a row left behind by an older
      release. Such an id grants nothing, so it must not raise the ceiling;
      `Math.max(0, NaN)` is `NaN`, and every `rank > NaN` is false, which would
      silently allow everything. */
   const actorRank = Math.max(0, ...actorRoleIds.map((id) => ROLE_RANK[id] ?? 0))

   const toggle = (roleId: string) => {
      setSelected((current) =>
         current.includes(roleId)
            ? current.filter((entry) => entry !== roleId)
            : [...current, roleId]
      )
      setError(null)
   }

   const submit = async (event: { preventDefault: () => void }) => {
      event.preventDefault()
      setPending(true)
      try {
         const response = await fetch(
            `/api/admin/users/${encodeURIComponent(userId)}/roles`,
            {
               method: 'PATCH',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify({ roleIds: selected, password }),
            }
         )

         if (!response.ok) {
            const payload = (await response.json().catch(() => ({}))) as {
               message?: string
            }
            setError(messageFor(t, payload.message ?? ''))
            return
         }

         toast.success(t('accessSaved'))
         setPassword('')
         router.refresh()
      } catch {
         setError(t('accessFailed'))
      } finally {
         setPending(false)
      }
   }

   return (
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
         <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('accessRolesTitle')}</legend>
            {SYSTEM_ROLE_IDS.map((roleId) => {
               /* Total by construction: `SYSTEM_ROLE_IDS` is the key set of
                  `ROLE_MATRIX`, and `ROLE_RANK` carries the same five ids. */
               const rank = ROLE_RANK[roleId]
               /* Strictly above: an owner must be able to hand `owner` to
                  another account, and an `admin` must not be able to mint an
                  `admin`. Equality is allowed by the route and by this
                  checkbox; both say the same thing. */
               const tooHigh = rank > actorRank
               const checked = selected.includes(roleId)

               return (
                  <label
                     key={roleId}
                     className="flex items-start gap-3 rounded-lg border border-border p-3"
                  >
                     <input
                        type="checkbox"
                        className="mt-1"
                        checked={checked}
                        disabled={tooHigh || pending}
                        onChange={() => {
                           toggle(roleId)
                        }}
                     />
                     <span className="min-w-0">
                        <span className="block text-sm font-medium">
                           {/* The list is `SYSTEM_ROLE_IDS`, so every id here is
                               in `ROLE_LABELS` by construction; a guard would
                               be a branch the type system already closes. */}
                           {t(ROLE_LABELS[roleId as SystemRole])}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                           {t(ROLE_SECTIONS[roleId as SystemRole])}
                        </span>
                        {tooHigh ? (
                           <span className="mt-1 block text-xs text-tone-warning">
                              {t('accessRankTooHigh')}
                           </span>
                        ) : null}
                     </span>
                  </label>
               )
            })}
         </fieldset>

         <label className="block space-y-1 text-sm">
            <span>{t('accessPasswordLabel')}</span>
            <Input
               type="password"
               value={password}
               autoComplete="current-password"
               onChange={(event) => {
                  setPassword(event.target.value)
                  setError(null)
               }}
            />
            <span className="block text-xs text-muted-foreground">
               {t('accessPasswordHint')}
            </span>
         </label>

         {error ? <p className="text-xs text-destructive">{error}</p> : null}

         <Button type="submit" size="sm" disabled={pending || isSelf}>
            {t('accessSave')}
         </Button>
         {isSelf ? (
            <p className="text-xs text-muted-foreground">{t('accessSelfNotice')}</p>
         ) : null}
      </form>
   )
}

/** Every refusal the route can answer, in the operator's own words. */
function messageFor(t: Translator, message: string): string {
   switch (message) {
      case 'SELF_ROLE_CHANGE': {
         return t('accessSelfNotice')
      }
      case 'PRIMARY_OWNER_IMMUTABLE': {
         return t('accessPrimaryOwner')
      }
      case 'OWNER_ONLY': {
         return t('accessOwnerOnly')
      }
      case 'RANK_TOO_HIGH': {
         return t('accessRankTooHigh')
      }
      case 'REAUTH_PASSWORD_REQUIRED': {
         return t('accessNoPassword')
      }
      case 'REAUTH_FAILED': {
         return t('accessPasswordWrong')
      }
      case 'ROLES_UNCHANGED': {
         return t('accessUnchanged')
      }
      case 'INVALID_ROLES': {
         return t('accessInvalid')
      }
      default: {
         return t('accessFailed')
      }
   }
}
