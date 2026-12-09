import { PrismaClient } from '../src/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

async function main() {
   const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }) })
   const brand = await prisma.brand.create({ data: { title: 'T7b Brand' } })
   await prisma.product.create({
      data: { title: 'T7b Fixture', images: [], keywords: [], price: 1000, brandId: brand.id,
              metadata: { 'جنس': 'کتان', 'قیمت‌گذاری': 99 } },
   })
   console.log('SEEDED')
   await prisma.$disconnect()
}
main().catch((e: unknown) => { console.log('ERR', String(e).slice(0,200)) })
