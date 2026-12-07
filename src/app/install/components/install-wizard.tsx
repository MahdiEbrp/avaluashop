'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
import { PASSWORD_MIN_LENGTH } from '@/lib/password-policy'
import { cn } from '@/lib/utils'
import { isEmailValid } from '@/lib/validators'
import messages from '@/message/fa.json'
import { Check, Loader } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

/**
 * The first-run wizard.
 *
 * The client is deliberately dumb: it collects values, asks two endpoints
 * questions, and renders the answers. Every rule it appears to enforce
 * (password length, e-mail shape, "SMTP was tested") is enforced again — and
 * authoritatively — on the server, because this file runs in a browser the
 * operator (or anyone who reached an uninstalled deployment first) controls.
 *
 * The one piece of local state that gates progress is `mailVerified`, and it is
 * set only by a `delivered: true` response, never by the client deciding the
 * form looks fine.
 */

export type WizardStep = 'system' | 'mail' | 'admin' | 'summary'

export interface InstallWizardProps {
   /** Resolved server-side; the wizard never probes the database itself. */
   unavailable: 'database_unreachable' | 'schema_not_applied' | null
   version: string
   /** A sealed SMTP password is already stored, so the field can stay empty. */
   mailPasswordStored: boolean
}

interface MailForm {
   service: string
   host: string
   port: string
   secure: boolean
   user: string
   password: string
   recipient: string
}

interface AdminForm {
   name: string
   email: string
   phone: string
   password: string
   confirmPassword: string
}

const STEPS: WizardStep[] = ['system', 'mail', 'admin', 'summary']

const STEP_LABELS = {
   system: 'step1',
   mail: 'step2',
   admin: 'step3',
   summary: 'step4',
} as const

const EMPTY_MAIL: MailForm = {
   service: '',
   host: '',
   port: '',
   secure: true,
   user: '',
   password: '',
   recipient: '',
}

const EMPTY_ADMIN: AdminForm = {
   name: '',
   email: '',
   phone: '',
   password: '',
   confirmPassword: '',
}

/* The API speaks stable codes; the operator reads Persian. Same pattern as
   the admin settings page: one table, looked up by the server's code. */
const MESSAGES: Record<string, string> = {
   ...messages.install.errors,
   ...messages.install.mailTestErrors,
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
   try {
      return (await response.json()) as Record<string, unknown>
   } catch {
      return {}
   }
}

export function InstallWizard({
   unavailable,
   version,
   mailPasswordStored,
}: Readonly<InstallWizardProps>) {
   const t = useTranslations('install')
   const [step, setStep] = React.useState<WizardStep>('system')
   const [mail, setMail] = React.useState<MailForm>(EMPTY_MAIL)
   const [admin, setAdmin] = React.useState<AdminForm>(EMPTY_ADMIN)
   const [mailVerified, setMailVerified] = React.useState(false)
   const [testing, setTesting] = React.useState(false)
   const [submitting, setSubmitting] = React.useState(false)
   const [error, setError] = React.useState<string | null>(null)
   const [notice, setNotice] = React.useState<string | null>(null)

   const stepIndex = STEPS.indexOf(step)

   function messageForCode(code: string | null): string {
      if (!code) return t('errorGeneric')

      return MESSAGES[code] ?? t('errorGeneric')
   }

   /* A 429 carries a code the API never sends, so it is named here rather than
      looked up; anything else is whatever the server said, or the generic
      failure message when it said nothing usable. */
   function failureMessage(status: number, data: Record<string, unknown>) {
      if (status === 429) return messageForCode('TOO MANY REQUESTS')

      return messageForCode(
         typeof data.message === 'string' ? data.message : null
      )
   }

   function updateMail(patch: Partial<MailForm>) {
      setMail((current) => ({ ...current, ...patch }))
      /* Any change invalidates the proof: the account that reaches the server
         at "Complete" must be the account that was just proven to work. */
      setMailVerified(false)
      setNotice(null)
   }

   function updateAdmin(patch: Partial<AdminForm>) {
      setAdmin((current) => ({ ...current, ...patch }))
   }

   const mailPayload = {
      ...(mail.service.trim() ? { service: mail.service.trim() } : {}),
      ...(mail.host.trim() ? { host: mail.host.trim() } : {}),
      ...(mail.port.trim() ? { port: Number.parseInt(mail.port, 10) } : {}),
      secure: mail.secure,
      user: mail.user.trim(),
      ...(mail.password ? { password: mail.password } : {}),
   }

   async function sendTestMail() {
      setError(null)
      setNotice(null)
      setTesting(true)

      try {
         const response = await fetch('/api/install/test-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               to: mail.recipient.trim(),
               mail: mailPayload,
            }),
            cache: 'no-store',
         })
         const data = await readJson(response)

         if (response.ok && data.delivered === true) {
            setMailVerified(true)
            setNotice(t('mailTestOk'))
            return
         }

         setMailVerified(false)
         setError(failureMessage(response.status, data))
      } catch {
         setMailVerified(false)
         setError(messageForCode('MAIL_TEST_FAILED'))
      } finally {
         setTesting(false)
      }
   }

   async function completeInstallation() {
      setError(null)
      setSubmitting(true)

      try {
         const response = await fetch('/api/install/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               admin: {
                  name: admin.name.trim(),
                  email: admin.email.trim(),
                  ...(admin.phone.trim() ? { phone: admin.phone.trim() } : {}),
                  password: admin.password,
                  confirmPassword: admin.confirmPassword,
               },
               mail: mailPayload,
            }),
            cache: 'no-store',
         })
         const data = await readJson(response)

         if (response.ok) {
            globalThis.location.assign(
               new URL('/admin/login', globalThis.location.origin).toString()
            )
            return
         }

         setError(failureMessage(response.status, data))
      } catch {
         setError(messageForCode('INSTALL_FAILED'))
      } finally {
         setSubmitting(false)
      }
   }

   /* An unreachable database or a missing schema is a stop sign, not a form:
      there is nothing the operator can safely type that would help. */
   if (unavailable) {
      return (
         <div className="mx-auto w-full max-w-xl px-6 py-16">
            <h1 className="text-2xl font-semibold tracking-normal">
               {t('unavailableTitle')}
            </h1>
            <p className="mt-4 text-sm text-muted-foreground">
               {unavailable === 'schema_not_applied'
                  ? t('unavailableSchema')
                  : t('unavailableDatabase')}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
               {t('unavailableHint')}
            </p>
         </div>
      )
   }

   const adminReady =
      admin.name.trim().length >= 2 &&
      isEmailValid(admin.email.trim()) &&
      admin.password.length >= PASSWORD_MIN_LENGTH &&
      admin.password.length <= 128 &&
      admin.password === admin.confirmPassword

   const mailReady =
      mailVerified &&
      Boolean(mail.user.trim()) &&
      (Boolean(mail.host.trim()) || Boolean(mail.service.trim()))

   return (
      <div className="mx-auto w-full max-w-2xl px-6 py-12">
         <header className="mb-8">
            <h1 className="text-2xl font-semibold tracking-normal">
               {t('heading')}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
               {t('subheading')}
            </p>
         </header>

         <ol className="mb-8 flex flex-wrap gap-2 text-xs">
            {STEPS.map((candidate, index) => {
               const done = index < stepIndex
               const current = candidate === step

               return (
                  <li
                     key={candidate}
                     aria-current={current ? 'step' : undefined}
                     className={cn(
                        'flex items-center gap-1 rounded-full border px-3 py-1.5',
                        current && 'border-primary text-primary',
                        done && 'border-primary/40 text-primary/80',
                        !done && !current && 'text-muted-foreground'
                     )}
                  >
                     {done ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                     ) : (
                        <span aria-hidden="true">{index + 1}</span>
                     )}
                     {t(STEP_LABELS[candidate])}
                  </li>
               )
            })}
         </ol>

         <p className="mb-4 text-xs text-muted-foreground">
            {t('stepLabel', { current: stepIndex + 1, total: STEPS.length })}
         </p>

         {step === 'system' && (
            <section aria-label={t('step1')} className="space-y-4">
               <h2 className="text-lg font-medium">{t('dbTitle')}</h2>
               <p className="text-sm text-success">{t('dbReady')}</p>
               <p className="text-xs text-muted-foreground">
                  {t('dbVersion', { version })}
               </p>
               <Button
                  type="button"
                  onClick={() => {
                     setStep('mail')
                  }}
               >
                  {t('next')}
               </Button>
            </section>
         )}

         {step === 'mail' && (
            <section aria-label={t('step2')} className="space-y-4">
               <h2 className="text-lg font-medium">{t('mailTitle')}</h2>
               <p className="text-sm text-muted-foreground">{t('mailHint')}</p>

               <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-1">
                     <Label htmlFor="mail-service">{t('mailService')}</Label>
                     <Input
                        id="mail-service"
                        dir="ltr"
                        value={mail.service}
                        onChange={(event) => {
                           updateMail({ service: event.target.value })
                        }}
                     />
                  </div>
                  <div className="grid gap-1">
                     <Label htmlFor="mail-host">{t('mailHost')}</Label>
                     <Input
                        id="mail-host"
                        dir="ltr"
                        value={mail.host}
                        onChange={(event) => {
                           updateMail({ host: event.target.value })
                        }}
                     />
                  </div>
                  <div className="grid gap-1">
                     <Label htmlFor="mail-port">{t('mailPort')}</Label>
                     <Input
                        id="mail-port"
                        dir="ltr"
                        inputMode="numeric"
                        value={mail.port}
                        onChange={(event) => {
                           updateMail({ port: event.target.value })
                        }}
                     />
                  </div>
                  <div className="flex items-end gap-2 pb-2">
                     <input
                        id="mail-secure"
                        type="checkbox"
                        checked={mail.secure}
                        onChange={(event) => {
                           updateMail({ secure: event.target.checked })
                        }}
                     />
                     <Label htmlFor="mail-secure">{t('mailSecure')}</Label>
                  </div>
                  <div className="grid gap-1">
                     <Label htmlFor="mail-user">{t('mailUser')}</Label>
                     <Input
                        id="mail-user"
                        dir="ltr"
                        type="email"
                        value={mail.user}
                        onChange={(event) => {
                           updateMail({ user: event.target.value })
                        }}
                     />
                  </div>
                  <div className="grid gap-1">
                     <Label htmlFor="mail-password">{t('mailPassword')}</Label>
                     <Input
                        id="mail-password"
                        dir="ltr"
                        type="password"
                        autoComplete="new-password"
                        value={mail.password}
                        onChange={(event) => {
                           updateMail({ password: event.target.value })
                        }}
                     />
                     {mailPasswordStored && (
                        <p className="text-xs text-muted-foreground">
                           {t('mailPasswordStored')}
                        </p>
                     )}
                  </div>
               </div>

               <div className="grid gap-1">
                  <Label htmlFor="mail-recipient">{t('mailRecipient')}</Label>
                  <Input
                     id="mail-recipient"
                     dir="ltr"
                     type="email"
                     value={mail.recipient}
                     onChange={(event) => {
                        updateMail({ recipient: event.target.value })
                     }}
                  />
               </div>

               <div className="flex flex-wrap items-center gap-2">
                  <Button
                     type="button"
                     variant="outline"
                     disabled={testing || !isEmailValid(mail.recipient.trim())}
                     onClick={() => {
                        void sendTestMail()
                     }}
                  >
                     {testing && <Loader className="me-2 h-4 animate-spin" />}
                     {testing ? t('mailSending') : t('mailSendTest')}
                  </Button>
                  <Button
                     type="button"
                     disabled={!mailReady}
                     onClick={() => {
                        setStep('admin')
                     }}
                  >
                     {t('next')}
                  </Button>
                  <Button
                     type="button"
                     variant="ghost"
                     onClick={() => {
                        setStep('system')
                     }}
                  >
                     {t('previous')}
                  </Button>
               </div>
            </section>
         )}

         {step === 'admin' && (
            <section aria-label={t('step3')} className="space-y-4">
               <h2 className="text-lg font-medium">{t('adminTitle')}</h2>

               <div className="grid gap-1">
                  <Label htmlFor="admin-name">{t('adminName')}</Label>
                  <Input
                     id="admin-name"
                     value={admin.name}
                     onChange={(event) => {
                        updateAdmin({ name: event.target.value })
                     }}
                  />
               </div>
               <div className="grid gap-1">
                  <Label htmlFor="admin-email">{t('adminEmail')}</Label>
                  <Input
                     id="admin-email"
                     dir="ltr"
                     type="email"
                     value={admin.email}
                     onChange={(event) => {
                        updateAdmin({ email: event.target.value })
                     }}
                  />
               </div>
               <div className="grid gap-1">
                  <Label htmlFor="admin-phone">{t('adminPhone')}</Label>
                  <Input
                     id="admin-phone"
                     dir="ltr"
                     inputMode="tel"
                     value={admin.phone}
                     onChange={(event) => {
                        updateAdmin({ phone: event.target.value })
                     }}
                  />
               </div>
               <div className="grid gap-1">
                  <Label htmlFor="admin-password">{t('adminPassword')}</Label>
                  <Input
                     id="admin-password"
                     dir="ltr"
                     type="password"
                     autoComplete="new-password"
                     value={admin.password}
                     onChange={(event) => {
                        updateAdmin({ password: event.target.value })
                     }}
                  />
                  <p className="text-xs text-muted-foreground">
                     {t('adminPasswordHint')}
                  </p>
               </div>
               <div className="grid gap-1">
                  <Label htmlFor="admin-password-confirm">
                     {t('adminPasswordConfirm')}
                  </Label>
                  <Input
                     id="admin-password-confirm"
                     dir="ltr"
                     type="password"
                     autoComplete="new-password"
                     value={admin.confirmPassword}
                     onChange={(event) => {
                        updateAdmin({
                           confirmPassword: event.target.value,
                        })
                     }}
                  />
               </div>

               <div className="flex flex-wrap items-center gap-2">
                  <Button
                     type="button"
                     disabled={!adminReady}
                     onClick={() => {
                        setStep('summary')
                     }}
                  >
                     {t('next')}
                  </Button>
                  <Button
                     type="button"
                     variant="ghost"
                     onClick={() => {
                        setStep('mail')
                     }}
                  >
                     {t('previous')}
                  </Button>
               </div>
            </section>
         )}

         {step === 'summary' && (
            <section aria-label={t('step4')} className="space-y-4">
               <h2 className="text-lg font-medium">{t('summaryTitle')}</h2>

               <dl className="grid gap-2 text-sm">
                  <div className="flex justify-between border-b pb-2">
                     <dt className="text-muted-foreground">
                        {t('summaryDatabase')}
                     </dt>
                     <dd>{t('summaryReady')}</dd>
                  </div>
                  <div className="flex justify-between border-b pb-2">
                     <dt className="text-muted-foreground">
                        {t('summaryMail')}
                     </dt>
                     <dd>
                        {/* The summary step is only reachable once the mail
                            test passed, and every edit re-arms the gate, so
                            this line is unconditionally "ready". */}
                        {t('summaryReady')}
                     </dd>
                  </div>
                  <div className="flex justify-between border-b pb-2">
                     <dt className="text-muted-foreground">
                        {t('summaryAdmin')}
                     </dt>
                     <dd dir="ltr">{admin.email.trim()}</dd>
                  </div>
               </dl>

               <p className="text-xs text-muted-foreground">
                  {t('summaryLock')}
               </p>

               <div className="flex flex-wrap items-center gap-2">
                  <Button
                     type="button"
                     disabled={submitting || !mailReady || !adminReady}
                     onClick={() => {
                        void completeInstallation()
                     }}
                  >
                     {submitting && (
                        <Loader className="me-2 h-4 animate-spin" />
                     )}
                     {submitting ? t('submitting') : t('submit')}
                  </Button>
                  <Button
                     type="button"
                     variant="ghost"
                     disabled={submitting}
                     onClick={() => {
                        setStep('admin')
                     }}
                  >
                     {t('previous')}
                  </Button>
               </div>
            </section>
         )}

         {notice && (
            <p role="status" className="mt-4 text-sm text-success">
               {notice}
            </p>
         )}
         {error && (
            <p role="alert" className="mt-4 text-sm text-destructive">
               {error}
            </p>
         )}
      </div>
   )
}
