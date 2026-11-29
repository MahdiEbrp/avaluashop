import prisma from '@/lib/prisma'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { NextResponse } from 'next/server'

const apiT = createTranslator({ locale: 'fa', messages, namespace: 'api' })

export async function GET() {
   try {
      const settings = await prisma.storeSetting.findUnique({
         where: { id: 'default' },
         select: {
            taxEnabled: true,
            taxRate: true,
            taxLabel: true,
            currency: true,
         },
      })

      return NextResponse.json(
         {
            taxEnabled: settings?.taxEnabled ?? true,
            taxRate: settings?.taxRate ?? 0.09,
            taxLabel: settings?.taxLabel ?? apiT('defaultTaxLabel'),
            currency: settings?.currency ?? 'IRT',
         },
         {
            headers: { 'Cache-Control': 'no-store' },
         }
      )
   } catch (error) {
      console.error('[STORE_SETTINGS_GET]', error)
      return NextResponse.json(
         { message: 'STORE_SETTINGS_READ_FAILED' },
         { status: 500 }
      )
   }
}
