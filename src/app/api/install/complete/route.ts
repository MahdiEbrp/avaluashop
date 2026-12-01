import {
   AlreadyInstalledError,
   completeInstallSchema,
   completeInstallation,
   firstZodIssue,
   mailInputProblem,
   sealedPasswordAvailableFor,
   validateAdminInput,
} from '@/lib/install'
import {
   INSTALL_COMPLETE_POLICY,
   installRateLimit,
} from '@/lib/install-rate-limit'
import { isInstalled, readInstallationState } from '@/lib/install-state'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/** The refusal an already-installed (or unreachable) deployment deserves. */
async function installationRefusal(): Promise<Response | null> {
   const state = await readInstallationState()

   if (isInstalled(state)) {
      return NextResponse.json(
         { status: 'fail', message: 'ALREADY_INSTALLED' },
         { status: 409 }
      )
   }

   if (state.status === 'unavailable') {
      return NextResponse.json(
         {
            status: 'error',
            message: 'INSTALL_UNAVAILABLE',
            reason: state.reason,
         },
         { status: 503 }
      )
   }

   return null
}

function fieldFailure(message: string, field: string): Response {
   return NextResponse.json({ status: 'fail', message, field }, { status: 400 })
}

/**
 * The full re-validation of a parsed body: the browser's copy of the rules is a
 * convenience, this is the contract.
 */
async function inputProblem(
   input: z.output<typeof completeInstallSchema>
): Promise<Response | null> {
   const adminProblem = validateAdminInput(input.admin)
   if (adminProblem)
      return fieldFailure(adminProblem.message, adminProblem.field)

   if (!input.mail) return null

   const sealedPasswordAvailable = await sealedPasswordAvailableFor(
      input.mail.user
   )
   const mailProblem = mailInputProblem(input.mail, { sealedPasswordAvailable })

   return mailProblem
      ? fieldFailure(mailProblem.message, mailProblem.field)
      : null
}

/**
 * Everything the route can throw, mapped to the one answer each deserves.
 *
 * `AlreadyInstalledError` means the transaction refused: another request won
 * the race, or a legacy database already has an administrator. Both mean the
 * same thing to the caller.
 */
function failureFromError(error: unknown): Response {
   if (error instanceof AlreadyInstalledError) {
      return NextResponse.json(
         { status: 'fail', message: 'ALREADY_INSTALLED' },
         { status: 409 }
      )
   }

   if (error instanceof SyntaxError) {
      return NextResponse.json(
         { status: 'fail', message: 'INVALID_JSON' },
         { status: 400 }
      )
   }

   if (
      error instanceof Error &&
      error.message.includes('APP_SETTINGS_ENCRYPTION_KEY')
   ) {
      return NextResponse.json(
         { status: 'error', message: 'APP_SETTINGS_ENCRYPTION_KEY_REQUIRED' },
         { status: 503 }
      )
   }

   if (error instanceof Error && error.message === 'MAIL_PASSWORD_REQUIRED') {
      return fieldFailure('MAIL_PASSWORD_REQUIRED', 'password')
   }

   console.error('[INSTALL_COMPLETE]', error)
   return getErrorResponse(500, 'INSTALL_FAILED')
}

/**
 * `POST /api/install/complete`
 *
 * The only endpoint that changes installation state, and the only one that
 * creates the first administrator.
 *
 * Layered checks, each of which would be enough on its own:
 *   1. rate limit per IP (an Argon2id hash is expensive by design);
 *   2. install state read *before* parsing the body;
 *   3. full re-validation of every field — the browser's copy of the rules is
 *      a convenience, this is the contract;
 *   4. `completeInstallation()`, which takes a Postgres advisory lock, re-reads
 *      the state inside the transaction and writes the Owner, the SMTP setting
 *      and the completion marker atomically.
 *
 * The response never echoes the password, and it does not reveal whether an
 * e-mail address already existed (there are no administrators to enumerate
 * before the first one).
 */
export async function POST(req: NextRequest) {
   const limited = await installRateLimit(
      req,
      'complete',
      INSTALL_COMPLETE_POLICY
   )
   if (limited) return limited

   try {
      const refusal = await installationRefusal()
      if (refusal) return refusal

      let input: z.output<typeof completeInstallSchema>
      try {
         input = completeInstallSchema.parse(await req.json())
      } catch (error) {
         if (error instanceof ZodError) {
            const issue = firstZodIssue(error)
            return fieldFailure('INVALID_INPUT', issue.field)
         }
         throw error
      }

      const problem = await inputProblem(input)
      if (problem) return problem

      const completed = await completeInstallation(input)

      return NextResponse.json(
         {
            status: 'success',
            completedAt: completed.completedAt.toISOString(),
            redirectTo: '/admin/login',
         },
         { status: 201, headers: { 'Cache-Control': 'no-store' } }
      )
   } catch (error) {
      return failureFromError(error)
   }
}
