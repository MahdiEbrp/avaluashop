import { APP_VERSION } from '@/lib/app-version'
import {
   INSTALLATION_STATE_ID,
   classifyDatabaseError,
   isInstalled,
   readInstallationState,
} from '@/lib/install-state'
import {
   MAIL_SETTING_ID,
   type MailSettingRow,
   sealMailPassword,
} from '@/lib/mail-settings'
import { hashPassword, validateNewPassword } from '@/lib/password'
import { BOOT_ROLES } from '@/lib/permissions'
import prisma from '@/lib/prisma'
import { isEmailValid } from '@/lib/validators'
import { ZodError, z } from 'zod'

/**
 * The install wizard's server-side rules.
 *
 * Everything here is callable only with the *server's* view of the database:
 * the browser can suggest values, but the decision to install, the decision to
 * accept a password, and the decision to overwrite any credential all live in
 * this module. The API routes are thin adapters around it, so the page render,
 * the status endpoint, and the completion endpoint cannot disagree.
 */

/* The transaction that completes an installation takes this advisory lock
   first. Two clicks on "Complete" — or two tabs, or a retried request — then
   serialize instead of racing to create two primary administrators. The lock
   is released with the transaction. */
export const INSTALL_LOCK_KEY = 'avalunashop:install'

export class AlreadyInstalledError extends Error {
   constructor() {
      super('ALREADY_INSTALLED')
      this.name = 'AlreadyInstalledError'
   }
}

/* ------------------------------------------------------------------ *
 * input
 * ------------------------------------------------------------------ */

const HOSTNAME =
   // eslint-disable-next-line security/detect-unsafe-regex -- RFC 1123 hostname: every repetition is bounded and anchored, no nested quantifier
   /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i

export const mailConfigSchema = z.object({
   service: z.string().trim().max(60).optional(),
   host: z
      .string()
      .trim()
      .max(253)
      .optional()
      .refine((value) => !value || HOSTNAME.test(value), 'invalid host'),
   port: z.coerce.number().int().min(1).max(65_535).optional(),
   secure: z.boolean().default(true),
   user: z.string().trim().min(3).max(200),
   /* Required for a first test; optional afterwards so a retry can reuse the
      sealed password without the browser holding on to it. */
   password: z.string().max(200).optional(),
})

export type MailConfigInput = z.input<typeof mailConfigSchema>

export const adminAccountSchema = z.object({
   name: z.string().trim().min(2).max(80),
   email: z.string().trim().min(5).max(200),
   phone: z.string().trim().max(16).optional(),
   password: z.string().min(1).max(200),
   confirmPassword: z.string().min(1).max(200),
})

export const completeInstallSchema = z.object({
   admin: adminAccountSchema,
   mail: mailConfigSchema.optional(),
})

export interface MailValidationFailure {
   field: 'service' | 'host' | 'user' | 'password'
   message: string
}

/**
 * Cross-field SMTP validation, kept out of the Zod object so the error names
 * the field the operator has to fix.
 */
export function validateMailInput(input: {
   service?: string
   host?: string
   user: string
   password?: string
}): MailValidationFailure | null {
   if (!input.service?.trim() && !input.host?.trim()) {
      return { field: 'host', message: 'MAIL_HOST_REQUIRED' }
   }

   if (!isEmailValid(input.user)) {
      return { field: 'user', message: 'MAIL_USER_INVALID' }
   }

   return null
}

export interface AdminValidationFailure {
   field: 'name' | 'email' | 'phone' | 'password' | 'confirmPassword'
   message: string
}

export interface MailValidationContext {
   /**
    * A sealed password is stored *for this exact account address*. The wizard
    * sets this after a successful test so a reload does not force the operator
    * to retype a secret the server already holds — and never lets one
    * account's secret be used to authenticate as another.
    */
   sealedPasswordAvailable: boolean
}

export function mailInputProblem(
   input: {
      service?: string
      host?: string
      user: string
      password?: string
   },
   context: MailValidationContext
): MailValidationFailure | null {
   const structural = validateMailInput(input)
   if (structural) return structural

   if (!input.password && !context.sealedPasswordAvailable) {
      return { field: 'password', message: 'MAIL_PASSWORD_REQUIRED' }
   }

   /* A password that is present but empty is a typing mistake, not "reuse the
      stored one". */
   if (input.password?.length === 0) {
      return { field: 'password', message: 'MAIL_PASSWORD_REQUIRED' }
   }

   return null
}

export function validateAdminInput(input: {
   name: string
   email: string
   phone?: string
   password: string
   confirmPassword: string
}): AdminValidationFailure | null {
   if (!isEmailValid(input.email)) {
      return { field: 'email', message: 'ADMIN_EMAIL_INVALID' }
   }

   /* `isIranianPhoneNumberValid` accepts `0xxxxxxxxx`; the field is optional,
      so only a *provided* value is checked. */
   if (input.phone && !/^0\d{9,10}$/.test(input.phone)) {
      return { field: 'phone', message: 'ADMIN_PHONE_INVALID' }
   }

   const problem = validateNewPassword(input.password, input.confirmPassword)
   if (problem) {
      return {
         field: problem === 'mismatch' ? 'confirmPassword' : 'password',
         message: `ADMIN_PASSWORD_${problem.toUpperCase()}`,
      }
   }

   return null
}

/* ------------------------------------------------------------------ *
 * state
 * ------------------------------------------------------------------ */

export interface InstallStatusPayload {
   status: 'uninstalled' | 'installed' | 'unavailable'
   version: string
   completedAt: string | null
   legacy: boolean
   /** True when the wizard may be operated right now. */
   installable: boolean
   /** True when a stored SMTP password can be used for a test. */
   mailConfigured: boolean
   reason: 'database_unreachable' | 'schema_not_applied' | null
   detail: string | null
}

async function mailPasswordStored(): Promise<boolean> {
   const row = await prisma.mailSetting.findUnique({
      where: { id: MAIL_SETTING_ID },
      select: { passwordEncrypted: true },
   })

   return Boolean(row?.passwordEncrypted)
}

/**
 * The payload behind `GET /api/install/status` and the wizard page.
 *
 * `installable` is only true for the *uninstalled* state: an outage is never
 * reported as "ready to install", which is what would let an operator create
 * an administrator against a database that is about to be reset.
 */
export async function installStatusPayload(): Promise<InstallStatusPayload> {
   const snapshot = await readInstallationState()

   if (isInstalled(snapshot)) {
      return {
         status: 'installed',
         version: APP_VERSION,
         completedAt: snapshot.completedAt?.toISOString() ?? null,
         legacy: snapshot.legacy,
         installable: false,
         mailConfigured: false,
         reason: null,
         detail: null,
      }
   }

   if (snapshot.status === 'unavailable') {
      return {
         status: 'unavailable',
         version: APP_VERSION,
         completedAt: null,
         legacy: false,
         installable: false,
         mailConfigured: false,
         reason: snapshot.reason,
         detail: snapshot.detail,
      }
   }

   let mailConfigured = false
   try {
      mailConfigured = await mailPasswordStored()
   } catch (error) {
      /* Status must still answer; the wizard simply asks for the password. */
      console.error('[INSTALL_STATUS_MAIL]', classifyDatabaseError(error))
   }

   return {
      status: 'uninstalled',
      version: APP_VERSION,
      completedAt: null,
      legacy: false,
      installable: true,
      mailConfigured,
      reason: null,
      detail: null,
   }
}

/* ------------------------------------------------------------------ *
 * writes
 * ------------------------------------------------------------------ */

/**
 * Builds the `MailSetting` row from validated input.
 *
 * A missing password means "keep the sealed one that is already stored"; it is
 * never possible to end up with a row that has a username but no secret.
 */
export function buildMailSettingData(
   input: z.output<typeof mailConfigSchema>,
   stored: MailSettingRow | null
) {
   /* The sealed blob is reused only for the same account address; a new user
      with no password is a rejected write, not an inherited credential. */
   const sealedForThisAccount =
      stored?.user === input.user ? (stored.passwordEncrypted ?? null) : null
   const passwordEncrypted = input.password
      ? sealMailPassword(input.password)
      : sealedForThisAccount

   /* Sealing can fail (no encryption key configured) and a stored blob may be
      absent; either way there is nothing to authenticate with and the write
      must not happen. */
   if (!passwordEncrypted) throw new Error('MAIL_PASSWORD_REQUIRED')

   return {
      id: MAIL_SETTING_ID,
      service: input.service || null,
      host: input.host || null,
      port: input.port ?? null,
      secure: input.secure,
      user: input.user,
      passwordEncrypted,
      ...(input.password ? { passwordUpdatedAt: new Date() } : {}),
   }
}

/**
 * Does a sealed password already exist for this account address? Used to decide
 * whether a password-less retry may reuse it.
 */
export async function sealedPasswordAvailableFor(
   user: string
): Promise<boolean> {
   try {
      const stored = await readMailSettingRow()

      return Boolean(stored?.passwordEncrypted) && stored?.user === user
   } catch (error) {
      /* An unreadable settings table means "no sealed password": the operator
         is asked to type one, which is always safe. */
      console.error('[INSTALL_MAIL_LOOKUP]', error)
      return false
   }
}

/** The stored row, or `null`. Used by the wizard to decide what to prefill. */
export async function readMailSettingRow(): Promise<MailSettingRow | null> {
   return await prisma.mailSetting.findUnique({
      where: { id: MAIL_SETTING_ID },
      select: {
         service: true,
         host: true,
         port: true,
         secure: true,
         user: true,
         passwordEncrypted: true,
      },
   })
}

export interface CompletedInstallation {
   ownerId: string
   completedAt: Date
}

/**
 * Creates the primary administrator and locks installation, atomically.
 *
 * Order inside the transaction matters:
 *   1. take the advisory lock, so concurrent completions serialize;
 *   2. re-read the install state *inside* the lock — the check the route did
 *      before entering is only a fast path;
 *   3. refuse if installation already happened, or if owners exist without a
 *      wizard record (legacy database being adopted);
 *   4. write the Owner, the mail setting, and the completion marker together.
 *
 * Any failure rolls all three back, so a crash mid-install leaves a wizard that
 * is still usable and a database with no half-created administrator.
 */
export async function completeInstallation(
   input: z.output<typeof completeInstallSchema>
): Promise<CompletedInstallation> {
   const passwordHash = await hashPassword(input.admin.password)
   const now = new Date()

   return await prisma.$transaction(async (tx) => {
      /* `pg_advisory_xact_lock` returns `void`, which the pg driver adapter
         cannot deserialize — `$executeRaw` expects no result columns, so this
         is the right shape for a statement that only takes the lock. */
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${INSTALL_LOCK_KEY}))`

      const state = await tx.installationState.findUnique({
         where: { id: INSTALLATION_STATE_ID },
         select: { completedAt: true },
      })

      if (state?.completedAt) throw new AlreadyInstalledError()

      /* No wizard record but an administrator already exists: this database was
         installed before the wizard shipped. Adopt it instead of creating a
         second primary admin, and never downgrade it back to "uninstalled". */
      if (!state) {
         /* Administrators live in `User` since the Owner merge, so "is this
            already installed" counts rows that are not storefront customers.
            Counting `User` outright would adopt a shop with a thousand
            shoppers and no administrator. */
         const owners = await tx.user.count({ where: { NOT: { isCustomer: true } } })
         if (owners > 0) {
            await tx.installationState.create({
               data: {
                  id: INSTALLATION_STATE_ID,
                  completedAt: now,
                  version: 'legacy',
               },
            })
            throw new AlreadyInstalledError()
         }
      }

      /* The role rows, on a database where nothing has been migrated yet.

         The destructive `Owner`→`User` migration seeds the same five, but it
         runs against an installation that already exists — it is an operator's
         step, not a deploy's. A *fresh* database has the tables from `db push`
         and no rows, so the `owner` link below would hit the foreign key and
         the wizard would answer `INSTALL_FAILED` on the one run that matters.
         `skipDuplicates` keeps this harmless on a database that has them. */
      await tx.role.createMany({ data: [...BOOT_ROLES], skipDuplicates: true })

      /* An administrator is a `User` with `isCustomer: false` and the `owner`
         role, created in one statement so the row can never exist without its
         role. `isCustomer: false` is what keeps the storefront OTP door shut
         for someone who was never a shopper. */
      const owner = await tx.user.create({
         data: {
            email: input.admin.email.toLowerCase(),
            name: input.admin.name,
            phone: input.admin.phone || null,
            passwordHash,
            passwordUpdatedAt: now,
            isCustomer: false,
            roles: { create: { roleId: 'owner' } },
         },
         select: { id: true },
      })

      if (input.mail) {
         const stored = await tx.mailSetting.findUnique({
            where: { id: MAIL_SETTING_ID },
            select: {
               service: true,
               host: true,
               port: true,
               secure: true,
               user: true,
               passwordEncrypted: true,
            },
         })
         /* The completion request is only accepted after a successful test,
            so a password (typed now, or sealed earlier) is present; a missing
            one rolls the whole transaction back rather than leaving an admin
            with no way to receive mail. */
         const data = buildMailSettingData(input.mail, stored)

         await tx.mailSetting.upsert({
            where: { id: MAIL_SETTING_ID },
            create: data,
            update: data,
         })
      }

      await tx.installationState.upsert({
         where: { id: INSTALLATION_STATE_ID },
         create: {
            id: INSTALLATION_STATE_ID,
            completedAt: now,
            version: APP_VERSION,
         },
         update: { completedAt: now, version: APP_VERSION },
      })

      return { ownerId: owner.id, completedAt: now }
   })
}

/** Narrows the Zod failure so a route can report per-field detail safely. */
export function firstZodIssue(error: ZodError): {
   field: string
   message: string
} {
   const issue = error.issues[0]

   return {
      field: String(issue?.path[0] ?? 'form'),
      message: issue?.message ?? 'INVALID_INPUT',
   }
}
