'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { useTranslations } from 'next-intl'
import * as React from 'react'

/**
 * The key manager: the secrets a deployment used to keep in `.env`.
 *
 * Two rules shape this screen, and both exist because a value here is a
 * credential:
 *
 * 1. A saved value is never rendered. The list shows a source badge — from the
 *    panel, from an environment variable, or not set — and the input is always
 *    empty, because filling it would either leak the secret or let a stray save
 *    store a masked placeholder as the new value.
 * 2. Clearing is explicit. Deleting the row falls back to the environment
 *    variable rather than turning a working integration off, which is what an
 *    operator who wanted a redeploy actually wants.
 */
interface SecretSummary {
   key: string
   label: string
   group: 'payment' | 'mail' | 'sms' | 'storage'
   hint: string
   source: 'database' | 'environment' | 'missing'
   isActive: boolean
   updatedAt: string | null
   updatedBy: string | null
}

const GROUP_ORDER: SecretSummary['group'][] = [
   'payment',
   'mail',
   'sms',
   'storage',
]

type Translator = ReturnType<typeof useTranslations<'adminSettings'>>

function sourceLabel(t: Translator, source: SecretSummary['source']) {
   switch (source) {
      case 'database': {
         return t('secretSourceDatabase')
      }
      case 'environment': {
         return t('secretSourceEnvironment')
      }
      default: {
         return t('secretSourceMissing')
      }
   }
}

function groupLabel(t: Translator, group: SecretSummary['group']) {
   switch (group) {
      case 'payment': {
         return t('secretGroupPayment')
      }
      case 'mail': {
         return t('secretGroupMail')
      }
      case 'sms': {
         return t('secretGroupSms')
      }
      default: {
         return t('secretGroupStorage')
      }
   }
}

/** The route's refusals, each with its own line. A shared "failed" would hide
 *  the one case the operator can actually fix: a missing encryption key. */
function problemFor(t: Translator, code: string) {
   if (code === 'UNKNOWN_SECRET_KEY') return t('errSecretUnknown')
   if (code === 'ENCRYPTION_KEY_NOT_CONFIGURED') return t('errEncryptionKey')

   return t('errSecretSaveFailed')
}

const sourceTone: Record<SecretSummary['source'], string> = {
   database: 'border-primary/40 bg-primary/10 text-primary',
   environment: 'border-border bg-muted text-muted-foreground',
   missing: 'border-destructive/40 bg-destructive/10 text-destructive',
}

/** `2026-12-13T…` → the date alone; a time on a settings screen invites
 *  over-reading, and the audit trail has the exact instant. */
function shortDate(value: string | null) {
   if (!value) return null
   const parsed = new Date(value)
   if (Number.isNaN(parsed.getTime())) return null

   return parsed.toISOString().slice(0, 10)
}

export function SecretsPanel() {
   const t = useTranslations('adminSettings')
   const [secrets, setSecrets] = React.useState<SecretSummary[] | null>(null)
   const [drafts, setDrafts] = React.useState<Record<string, string>>({})
   const [busy, setBusy] = React.useState<string | null>(null)
   const [problem, setProblem] = React.useState('')

   const load = React.useCallback(async () => {
      try {
         const response = await fetch('/api/admin/secrets', { cache: 'no-store' })
         const payload = (await response.json()) as { secrets?: SecretSummary[] }
         if (!response.ok) throw new Error('SECRETS_READ_FAILED')
         setSecrets(payload.secrets ?? [])
      } catch {
         /* The page above already renders a read failure; a second one here
            would stack two identical alerts. */
         setSecrets([])
      }
   }, [])

   React.useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial read; the panel owns no prop that could carry it
      void load()
   }, [load])

   const save = async (key: string) => {
      const value = drafts[key]?.trim() ?? ''
      setProblem('')
      if (!value) {
         setProblem(t('secretEmpty'))
         return
      }

      setBusy(key)
      try {
         const response = await fetch('/api/admin/secrets', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ key, value }),
         })
         const payload = (await response.json()) as { message?: string }
         if (!response.ok) {
            throw new Error(payload.message ?? 'SECRETS_SAVE_FAILED')
         }
         /* The draft is dropped, not masked: the value exists only until the
            response, and the input must not carry it afterwards. */
         setDrafts((current) => ({ ...current, [key]: '' }))
         await load()
      } catch (error) {
         const code = error instanceof Error ? error.message : ''
         setProblem(problemFor(t, code))
      } finally {
         setBusy(null)
      }
   }

   const clear = async (key: string) => {
      setProblem('')
      setBusy(key)
      try {
         const response = await fetch('/api/admin/secrets', {
            method: 'DELETE',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ key }),
         })
         if (!response.ok) throw new Error('SECRETS_DELETE_FAILED')
         await load()
      } catch {
         setProblem(t('errSecretSaveFailed'))
      } finally {
         setBusy(null)
      }
   }

   if (!secrets) {
      return (
         <p className="text-sm text-muted-foreground" role="status">
            {t('loading')}
         </p>
      )
   }

   return (
      <section className="space-y-5 rounded-xl border p-5">
         <div>
            <h2 className="text-lg font-semibold">{t('secretsSectionTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
               {t('secretsSectionDesc')}
            </p>
         </div>

         {problem ? (
            <p role="alert" className="rounded-lg border p-3 text-sm">
               {problem}
            </p>
         ) : null}

         {GROUP_ORDER.map((group) => {
            const rows = secrets.filter((secret) => secret.group === group)
            if (rows.length === 0) return null

            return (
               <div key={group} className="space-y-3">
                  <h3 className="text-sm font-semibold">{groupLabel(t, group)}</h3>

                  {rows.map((secret) => (
                     <div
                        key={secret.key}
                        className="rounded-lg border p-3"
                        data-testid={`secret-${secret.key}`}
                     >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                           <div className="min-w-0">
                              <p className="text-sm font-medium">{secret.label}</p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                 {secret.hint}
                              </p>
                           </div>
                           <span
                              className={`rounded-full border px-2 py-0.5 text-xs ${sourceTone[secret.source]}`}
                           >
                              {sourceLabel(t, secret.source)}
                           </span>
                        </div>

                        {shortDate(secret.updatedAt) ? (
                           <p className="mt-2 text-xs text-muted-foreground">
                              {t('secretUpdatedAt', {
                                 date: shortDate(secret.updatedAt) ?? '',
                              })}
                              {secret.updatedBy
                                 ? ` — ${t('secretUpdatedBy', {
                                      who: secret.updatedBy,
                                   })}`
                                 : ''}
                           </p>
                        ) : null}

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                           {/* `aria-label` rather than a visually hidden span:
                              the row already prints the label above, and a
                              second copy is noise to a screen reader. */}
                           <Input
                              className="min-w-0 flex-1"
                              type="password"
                              dir="ltr"
                              autoComplete="off"
                              aria-label={secret.label}
                              placeholder={t('secretValuePlaceholder')}
                              value={drafts[secret.key] ?? ''}
                              onChange={(event) => {
                                 const next = event.target.value
                                 setDrafts((current) => ({
                                    ...current,
                                    [secret.key]: next,
                                 }))
                              }}
                           />
                           <Button
                              type="button"
                              disabled={busy === secret.key}
                              onClick={() => {
                                 void save(secret.key)
                              }}
                           >
                              {secret.source === 'database'
                                 ? t('secretReplace')
                                 : t('secretSet')}
                           </Button>
                           {secret.isActive ? (
                              <Button
                                 type="button"
                                 variant="outline"
                                 disabled={busy === secret.key}
                                 onClick={() => {
                                    void clear(secret.key)
                                 }}
                              >
                                 {t('secretClear')}
                              </Button>
                           ) : null}
                        </div>
                     </div>
                  ))}
               </div>
            )
         })}

         <p className="text-xs text-muted-foreground">{t('secretNeverShown')}</p>
      </section>
   )
}
