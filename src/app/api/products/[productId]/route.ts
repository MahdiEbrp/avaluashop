import prisma from '@/lib/prisma'
import { NextResponse } from 'next/server'

export async function GET(
   req: Request,
   { params }: { params: Promise<{ productId: string }> }
) {
   const { productId } = await params

   try {
      if (!productId) {
         return new NextResponse('Product id is required', { status: 400 })
      }

      const product = await prisma.product.findFirst({
         where: { id: productId, status: 'PUBLISHED' },
         include: {
            categories: true,
            brand: true,
         },
      })
      if (!product) {
         return new NextResponse('Product not found', { status: 404 })
      }

      return NextResponse.json(product)
   } catch (error) {
      console.error('[PRODUCT_DELETE]', error)
      return new NextResponse('Internal error', { status: 500 })
   }
}
