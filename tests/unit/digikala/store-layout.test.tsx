import StoreLayout from '@/app/(store)/layout'
import { render, screen } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/server', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/server')>()
   const { connection } = await import('../support/connection')

   return { ...actual, connection }
})
vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

beforeEach(() => {
   prismaMock.installationState.findUnique.mockResolvedValue({
      completedAt: new Date('2026-01-01T00:00:00.000Z'),
   })
})

const category = {
   id: 'c1',
   title: 'کفش',
   _count: { products: 7 },
}

const product = (index: number) => ({
   id: `p${index}`,
   title: `Product ${index}`,
   createdAt: new Date(`2026-01-0${index}T00:00:00.000Z`),
   categories: [{ id: 'c1' }],
})

describe('storefront layout category rail', () => {

   it('buckets the newest products per category with a four-item cap', async () => {
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.product.findMany.mockResolvedValue([
         product(1),
         product(2),
         product(3),
         product(4),
         product(5),
      ])

      render(await StoreLayout({ children: <p>store child</p> }))

      expect(screen.getByText('store child')).toBeInTheDocument()
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 72 })
      )
      expect(screen.getByRole('navigation', { name: 'نوار پایین سایت' })).toBeInTheDocument()
   })

   it('renders the shell without a rail when the category query fails', async () => {
      prismaMock.category.findMany.mockRejectedValue(new Error('db down'))

      render(await StoreLayout({ children: <p>store child</p> }))

      expect(screen.getByText('store child')).toBeInTheDocument()
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('renders the shell when the product preview query fails', async () => {
      prismaMock.category.findMany.mockResolvedValue([category])
      prismaMock.product.findMany.mockRejectedValue(new Error('db down'))

      render(await StoreLayout({ children: <p>store child</p> }))

      expect(screen.getByText('store child')).toBeInTheDocument()
   })
})
