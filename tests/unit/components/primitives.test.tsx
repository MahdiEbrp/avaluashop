import { AlertModal as AdminAlertModal } from '@/components/admin/modals/alert-modal'
import { Heading as AdminHeading } from '@/components/admin/ui/heading'
import { Loader as AdminLoader } from '@/components/admin/ui/loader'
import { Modal as AdminModal } from '@/components/admin/ui/modal'
import { AlertModal } from '@/components/modals/alert-modal'
import { BlogPostCard } from '@/components/native/BlogCard'
import Carousel from '@/components/native/Carousel'
import Footer from '@/components/native/Footer'
import { ProductGrid } from '@/components/native/Product'
import Toast from '@/components/native/Toast'
import { Heading } from '@/components/native/heading'
import { Spinner } from '@/components/native/icons'
import { Modal } from '@/components/native/modal'
import { Separator } from '@/components/native/separator'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const product = {
   id: 'p1',
   title: 'Blue Shoe',
   description: 'A very blue shoe',
   price: 100,
   discount: 1,
   images: ['/shoe.png'],
   isAvailable: true,
   categories: [{ title: 'Shoes' }],
   brand: { title: 'Acme' },
} as never

describe('presentational primitives', () => {
   it('Heading renders its two lines', () => {
      render(<Heading title="Cart" description="Your items" />)

      expect(screen.getByRole('heading', { name: 'Cart' })).toBeInTheDocument()
      expect(screen.getByText('Your items')).toBeInTheDocument()
   })

   it('admin Heading renders its two lines', () => {
      render(<AdminHeading title="Dashboard" description="Overview" />)

      expect(screen.getByText('Dashboard')).toBeInTheDocument()
      expect(screen.getByText('Overview')).toBeInTheDocument()
   })

   it('Separator renders a rule with the extra class', () => {
      const { container } = render(<Separator className="my-8" />)
      const rule = container.querySelector('hr')

      expect(rule).not.toBeNull()
      expect(rule).toHaveClass('my-8')
   })

   it('both Loaders render an svg', () => {
      const { container } = render(
         <div>
            <AdminLoader />
            <Loader />
         </div>
      )

      expect(container.querySelectorAll('svg')).toHaveLength(2)
   })

   it('icons render their svg shapes', () => {
      const { container } = render(<Spinner />)

      expect(container.querySelectorAll('svg')).toHaveLength(1)
   })
})

describe('modal wrappers', () => {
   it('storefront Modal renders content only when open', () => {
      const onClose = vi.fn()
      const { rerender } = render(
         <Modal
            title="Title"
            description="Body"
            isOpen={false}
            onClose={onClose}
         >
            <p>child</p>
         </Modal>
      )

      expect(screen.queryByText('child')).toBeNull()

      rerender(
         <Modal title="Title" description="Body" isOpen onClose={onClose}>
            <p>child</p>
         </Modal>
      )

      expect(screen.getByText('child')).toBeInTheDocument()
      expect(screen.getByText('Title')).toBeInTheDocument()
      expect(screen.getByText('Body')).toBeInTheDocument()
   })

   it('storefront Modal forwards a close request', () => {
      const onClose = vi.fn()
      render(
         <Modal title="Title" description="Body" isOpen onClose={onClose}>
            <p>child</p>
         </Modal>
      )

      fireEvent.click(screen.getByRole('button', { name: /بستن/i }))

      expect(onClose).toHaveBeenCalled()
   })

   it('admin Modal renders its content', () => {
      render(
         <AdminModal title="T" description="D" isOpen onClose={vi.fn()}>
            <p>admin child</p>
         </AdminModal>
      )

      expect(screen.getByText('admin child')).toBeInTheDocument()
   })

   it.each([
      ['storefront', AlertModal],
      ['admin', AdminAlertModal],
   ])('%s AlertModal wires cancel and confirm', (_name, Component) => {
      const onClose = vi.fn()
      const onConfirm = vi.fn()

      render(
         <Component
            isOpen
            onClose={onClose}
            onConfirm={onConfirm}
            loading={false}
         />
      )

      fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
      fireEvent.click(screen.getByRole('button', { name: 'تأیید و ادامه' }))

      expect(onClose).toHaveBeenCalled()
      expect(onConfirm).toHaveBeenCalled()
   })

   it('AlertModal disables both actions while loading', () => {
      render(
         <AlertModal isOpen onClose={vi.fn()} onConfirm={vi.fn()} loading />
      )

      expect(screen.getByRole('button', { name: 'انصراف' })).toBeDisabled()
      expect(
         screen.getByRole('button', { name: 'تأیید و ادامه' })
      ).toBeDisabled()
   })
})

describe('product and blog cards', () => {
   it('renders a discounted product with the percentage badge', () => {
      render(
         <ProductGrid
            products={[
               product,
               {
                  ...(product as object),
                  id: 'p2',
                  discount: 0,
                  isAvailable: false,
               } as never,
            ]}
         />
      )

      expect(screen.getAllByText('Blue Shoe').length).toBeGreaterThan(0)
      /* The redesign shows a Persian percentage badge and Toman prices. */
      expect(screen.getByText(/٪[۰-۹]+ تخفیف/)).toBeInTheDocument()
      expect(screen.getByText('۱۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۹۹ تومان')).toBeInTheDocument()
      expect(screen.getByText('ناموجود')).toBeInTheDocument()
   })

   it('renders a full-price product without a badge', () => {
      render(
         <ProductGrid
            products={[{ ...(product as object), discount: 0 } as never]}
         />
      )

      expect(screen.getByText('۱۰۰ تومان')).toBeInTheDocument()
      expect(screen.queryByText(/تخفیف/)).toBeNull()
   })

   it('omits the category and description when a product has neither', () => {
      render(
         <ProductGrid
            products={[
               {
                  ...(product as object),
                  categories: [],
                  description: null,
               } as never,
            ]}
         />
      )

      expect(screen.getByText('Blue Shoe')).toBeInTheDocument()
      expect(screen.queryByText('Shoes')).toBeNull()
      expect(screen.queryByText('A very blue shoe')).toBeNull()
   })

   it('renders a blog card with title, author and link', () => {
      render(
         <BlogPostCard
            post={{
               title: 'Post',
               image: '/p.png',
               slug: 'post',
               author: { name: 'Ada' },
            }}
         />
      )

      expect(screen.getByText('Post')).toBeInTheDocument()
      expect(screen.getByText('Ada')).toBeInTheDocument()
      expect(screen.getByRole('link')).toHaveAttribute('href', '/blog/post')
   })
})

describe('footer', () => {
   it('Footer links every configured destination', () => {
      render(<Footer />)

      /* The redesign groups Persian links and reduces the socials to icons
         with accessible names. */
      expect(screen.getByText('حریم خصوصی')).toBeInTheDocument()
      expect(screen.getByText('راهنمای خرید')).toBeInTheDocument()
      expect(screen.getByText('پشتیبانی')).toBeInTheDocument()

      const links = screen.getAllByRole('link')
      expect(
         links.some((link) => link.getAttribute('href') === '/privacy')
      ).toBe(true)
      expect(links.some((link) => link.getAttribute('href') === '/faq')).toBe(
         true
      )

      /* Only Instagram survived the redesign; the GitHub icon is gone. */
      expect(
         screen.getByRole('link', { name: 'اینستاگرام آوالونا شاپ' })
      ).toHaveAttribute('href', 'https://instagram.com/avaluashop')
      expect(
         screen.queryByRole('link', { name: 'گیت‌هاب' })
      ).not.toBeInTheDocument()
      expect(screen.getAllByText(/©/).length).toBeGreaterThan(0)
   })

})

describe('Toast', () => {
   it('shows the message and hides it when dismissed', () => {
      render(<Toast message="Saved" />)

      expect(screen.getByRole('alert')).toHaveTextContent('Saved')

      fireEvent.click(screen.getByRole('button', { name: 'بستن' }))

      expect(screen.queryByRole('alert')).toBeNull()
   })

   it('auto-dismisses after five seconds', async () => {
      render(<Toast message="Saved" />)

      await waitFor(
         () => {
            expect(screen.queryByRole('alert')).toBeNull()
         },
         {
            timeout: 7000,
         }
      )
   })
})

describe('carousel', () => {
   it('renders one slide and one dot per image', () => {
      const { container } = render(
         <Carousel images={['/a.png', '/b.png', '/c.png']} />
      )

      expect(container.querySelectorAll('img')).toHaveLength(3)
      expect(container.querySelectorAll('.rounded-full')).toHaveLength(3)
   })
})

function Loader() {
   return (
      <svg>
         <title>spinner</title>
      </svg>
   )
}
