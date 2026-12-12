import prisma from '@/lib/prisma'
import { adminActor, forbidden } from '@/lib/require-permission'
import { isPrimaryAdministrator } from '@/lib/permissions'
import {
   isKnownSecretKey,
   listSecrets,
   sealSecretValue,
   secretDefinition,
} from '@/lib/app-secrets'
import { recordAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'
import { ZodError, z } from 'zod'

/**
 * The key manager.
 *
 * Owner only, for the same reason the settings screen is: these rows are the
 * credentials the store runs on, and a plain `'settings', 'write'` grant would
 * hand them to every administrator.
 *
 * The plaintext goes one way. `GET` lists which keys exist and where each value
 * comes from; no response of this route ever contains a secret, which is also
 * why there is no `GET /:key` returning one.
 */
async function isAdminRequest(req: Request) {
   const actor = await adminActor(req)
   return actor !== null && isPrimaryAdministrator(actor.roles)
}

const upsertSchema = z.object({
   key: z.string().trim().min(1).max(80),
   /* A blank value is refused rather than stored: an empty secret would look
      configured to the module that reads it and fail at the far end. */
   value: z.string().min(1).max(4096),
   isActive: z.boolean().optional(),
})

const deleteSchema = z.object({ key: z.string().trim().min(1).max(80) })

function actorIdOf(req: Request): string | null {
   return req.headers.get('X-USER-ID')
}

export async function GET(req: Request) {
   if (!(await isAdminRequest(req))) return forbidden()

   try {
      return NextResponse.json(
         { secrets: await listSecrets() },
         { headers: { 'Cache-Control': 'no-store' } }
      )
   } catch (error) {
      console.error('[ADMIN_SECRETS_GET]', error)
      return NextResponse.json(
         { message: 'SECRETS_READ_FAILED' },
         { status: 500 }
      )
   }
}

export async function PUT(req: Request) {
   const actor = await adminActor(req)
   if (!actor || !isPrimaryAdministrator(actor.roles)) return forbidden()

   try {
      const input = upsertSchema.parse(await req.json())

      if (!isKnownSecretKey(input.key)) {
         return NextResponse.json(
            { message: 'UNKNOWN_SECRET_KEY' },
            { status: 400 }
         )
      }

      const definition = secretDefinition(input.key)
      const valueEncrypted = sealSecretValue(input.key, input.value)
      const isActive = input.isActive ?? true

      const row = await prisma.appSecret.upsert({
         where: { key: input.key },
         create: {
            key: input.key,
            label: definition.label,
            group: definition.group,
            valueEncrypted,
            isActive,
            updatedBy: actorIdOf(req),
         },
         update: {
            valueEncrypted,
            valueUpdatedAt: new Date(),
            isActive,
            updatedBy: actorIdOf(req),
         },
         select: { key: true },
      })

      await prisma.$transaction((tx) =>
         recordAudit(tx, {
            /* The gate above cannot pass without `X-USER-ID`, so the fallback
               only covers a direct call in a test. */
            /* v8 ignore next 1 */
            actorId: actorIdOf(req) ?? 'system',
            actorRole: 'admin',
            action: 'SECRET_SET',
            entityType: 'AppSecret',
            entityId: row.key,
            /* Only the fact of the change and the key's name. The ciphertext
               and the plaintext both stay out of the trail. */
            metadata: { key: row.key, isActive },
         })
      )

      return NextResponse.json({ saved: true, key: row.key })
   } catch (error) {
      if (error instanceof SyntaxError) {
         return NextResponse.json(
            { message: 'INVALID_SECRET' },
            { status: 400 }
         )
      }
      if (error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_SECRET', issues: error.issues },
            { status: 400 }
         )
      }
      /* Sealing fails when `APP_SETTINGS_ENCRYPTION_KEY` is missing or the
         wrong length. That is a deployment problem, and saying so is the
         difference between a five-minute fix and a silent one. */
      if (
         error instanceof Error &&
         error.message.includes('APP_SETTINGS_ENCRYPTION_KEY')
      ) {
         return NextResponse.json(
            { message: 'ENCRYPTION_KEY_NOT_CONFIGURED' },
            { status: 503 }
         )
      }
      console.error('[ADMIN_SECRETS_PUT]', error)
      return NextResponse.json(
         { message: 'SECRETS_SAVE_FAILED' },
         { status: 500 }
      )
   }
}

export async function DELETE(req: Request) {
   const actor = await adminActor(req)
   if (!actor || !isPrimaryAdministrator(actor.roles)) return forbidden()

   try {
      const input = deleteSchema.parse(await req.json())
      if (!isKnownSecretKey(input.key)) {
         return NextResponse.json(
            { message: 'UNKNOWN_SECRET_KEY' },
            { status: 400 }
         )
      }

      /* `deleteMany` rather than `delete`: removing a key that has no row is
         what the operator asked for, not a 500. */
      const removed = await prisma.appSecret.deleteMany({
         where: { key: input.key },
      })

      if (removed.count > 0) {
         await prisma.$transaction((tx) =>
            recordAudit(tx, {
               /* Same as above: unreachable behind the gate. */
               /* v8 ignore next 1 */
               actorId: actorIdOf(req) ?? 'system',
               actorRole: 'admin',
               action: 'SECRET_DELETE',
               entityType: 'AppSecret',
               entityId: input.key,
               metadata: { key: input.key },
            })
         )
      }

      return NextResponse.json({ removed: removed.count })
   } catch (error) {
      if (error instanceof SyntaxError || error instanceof ZodError) {
         return NextResponse.json(
            { message: 'INVALID_SECRET' },
            { status: 400 }
         )
      }
      console.error('[ADMIN_SECRETS_DELETE]', error)
      return NextResponse.json(
         { message: 'SECRETS_DELETE_FAILED' },
         { status: 500 }
      )
   }
}
