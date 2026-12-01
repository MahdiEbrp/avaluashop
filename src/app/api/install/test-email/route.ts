import config from '@/config/site'
import {
   type MailConfigInput,
   mailConfigSchema,
   mailInputProblem,
   sealedPasswordAvailableFor,
} from '@/lib/install'
import {
   INSTALL_TEST_EMAIL_POLICY,
   installRateLimit,
} from '@/lib/install-rate-limit'
import { isInstalled, readInstallationState } from '@/lib/install-state'
import { type MailDeliveryResult, deliverTestMail } from '@/lib/mail'
import {
   MAIL_SETTING_ID,
   type MailConfiguration,
   type MailSettingRow,
   assembleMailConfiguration,
   databaseMailConfiguration,
   environmentMailConfiguration,
   isMailPasswordConfigured,
} from '@/lib/mail-settings'
import prisma from '@/lib/prisma'
import { getErrorResponse } from '@/lib/utils'
import { isEmailValid } from '@/lib/validators'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { NextRequest, NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

const apiT = createTranslator({ locale: 'fa', messages, namespace: 'api' })

const bodySchema = z.object({
   to: z.string().trim().min(5).max(200),
   /* Optional, so a retry can reuse the account that was just sealed. */
   mail: mailConfigSchema.optional(),
})

const STORED_SELECT = {
   service: true,
   host: true,
   port: true,
   secure: true,
   user: true,
   passwordEncrypted: true,
} as const

async function storedMailSetting(): Promise<MailSettingRow | null> {
   return await prisma.mailSetting.findUnique({
      where: { id: MAIL_SETTING_ID },
      select: STORED_SELECT,
   })
}

/** A typed account with a password, tested as typed. */
function typedConfiguration(
   mail: z.output<typeof mailConfigSchema>
): MailConfiguration | null {
   if (!mail.password) return null

   return assembleMailConfiguration(
      {
         service: mail.service,
         host: mail.host,
         port: mail.port,
         secure: mail.secure,
      },
      mail.user,
      mail.password,
      'database'
   )
}

/**
 * The account to try, in priority order:
 *   1. exactly what the operator typed (password included),
 *   2. the typed address with the *sealed* password — only when the username
 *      matches, so one operator's secret is never tested against another
 *      operator's account,
 *   3. the stored configuration,
 *   4. the `MAIL_SMTP_*` environment fallback.
 */
async function configurationToTest(
   mail: MailConfigInput | undefined
): Promise<MailConfiguration | null> {
   const stored = await storedMailSetting()

   if (mail) {
      const parsed = mailConfigSchema.parse(mail)
      const typed = typedConfiguration(parsed)
      if (typed) return typed

      if (stored?.user === parsed.user && isMailPasswordConfigured(stored)) {
         const sealed = databaseMailConfiguration({
            ...stored,
            service: parsed.service ?? stored.service,
            host: parsed.host ?? stored.host,
            port: parsed.port ?? stored.port,
            secure: parsed.secure,
         })

         if (sealed) return sealed
      }

      return null
   }

   return databaseMailConfiguration(stored) ?? environmentMailConfiguration()
}

function failureResponse(
   message: string,
   delivered: false,
   status: number,
   extra: Record<string, unknown> = {}
) {
   return NextResponse.json(
      { status: 'fail', message, delivered, ...extra },
      { status }
   )
}

/**
 * The refusal a finished (or unreachable) deployment gets, or `null` when the
 * wizard may proceed. Checked independently of the proxy: a completed
 * installation must never be usable to probe SMTP settings.
 */
async function installationRefusal(): Promise<Response | null> {
   const state = await readInstallationState()

   if (isInstalled(state)) {
      return failureResponse('ALREADY_INSTALLED', false, 409)
   }

   if (state.status === 'unavailable') {
      return NextResponse.json(
         {
            status: 'error',
            message: 'INSTALL_UNAVAILABLE',
            reason: state.reason,
            delivered: false,
         },
         { status: 503 }
      )
   }

   return null
}

/** Field-level SMTP validation, including "is there a sealed password already". */
async function mailProblemResponse(
   mail: MailConfigInput
): Promise<Response | null> {
   const problem = mailInputProblem(mail, {
      sealedPasswordAvailable: await sealedPasswordAvailableFor(
         mail.user.trim()
      ),
   })

   if (!problem) return null

   return failureResponse(problem.message, false, 400, { field: problem.field })
}

/**
 * Everything the route can throw, mapped to the one answer each deserves.
 *
 * A body that is not JSON is a client error, not a server fault; a missing
 * encryption key means the deployment cannot seal the password it was just
 * given, which is a configuration problem for the operator, not a crash.
 */
function failureFromError(error: unknown): Response {
   if (error instanceof SyntaxError) {
      return failureResponse('INVALID_JSON', false, 400)
   }

   if (error instanceof ZodError) {
      return getErrorResponse(400, 'INVALID_INPUT', error)
   }

   if (
      error instanceof Error &&
      error.message.includes('APP_SETTINGS_ENCRYPTION_KEY')
   ) {
      return NextResponse.json(
         {
            status: 'error',
            message: 'APP_SETTINGS_ENCRYPTION_KEY_REQUIRED',
            delivered: false,
         },
         { status: 503 }
      )
   }

   console.error('[INSTALL_TEST_EMAIL]', error)
   return getErrorResponse(500, 'MAIL_TEST_FAILED')
}

/**
 * `POST /api/install/test-email`
 *
 * Sends a real message and reports the real result. The wizard does not unlock
 * the next step unless this answers `delivered: true`; there is no
 * "assume it worked" path, because a store that cannot deliver an OTP cannot
 * let its operator sign in either.
 *
 * Public by necessity (there is no account before installation) and therefore
 * rate-limited per IP and validated field by field.
 */
export async function POST(req: NextRequest) {
   const limited = await installRateLimit(
      req,
      'test-email',
      INSTALL_TEST_EMAIL_POLICY
   )
   if (limited) return limited

   try {
      const refusal = await installationRefusal()
      if (refusal) return refusal

      const body = bodySchema.parse(await req.json())

      if (!isEmailValid(body.to)) {
         return failureResponse('INVALID_EMAIL', false, 400)
      }

      if (body.mail) {
         const problem = await mailProblemResponse(body.mail)
         if (problem) return problem
      }

      const configuration = await configurationToTest(body.mail)

      if (!configuration) {
         return failureResponse(
            'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
            false,
            400
         )
      }

      const result: MailDeliveryResult = await deliverTestMail({
         configuration,
         from: config.name,
         to: body.to,
         subject: apiT('installTestMailSubject'),
         html: `<p>${apiT('installTestMailBody')}</p>`,
      })

      return NextResponse.json(
         {
            status: result.ok ? 'success' : 'fail',
            delivered: result.ok,
            message: result.ok ? 'MAIL_SENT' : result.error,
            source: result.source,
            responseCode: result.responseCode,
         },
         { status: result.ok ? 200 : 502 }
      )
   } catch (error) {
      return failureFromError(error)
   }
}
