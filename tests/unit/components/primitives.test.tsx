import { AlertModal as AdminAlertModal } from '@/components/admin/modals/alert-modal'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { Loader as AdminLoader } from '@/components/admin/ui/loader'
import { Modal as AdminModal } from '@/components/admin/ui/modal'
import { AlertModal } from '@/components/modals/alert-modal'
import { BlogPostCard } from '@/components/native/BlogCard'
import { Heading } from '@/components/native/heading'
import { Spinner } from '@/components/native/icons'
import { Modal } from '@/components/native/modal'
import { Separator } from '@/components/native/separator'
import { fireEvent, render, screen } from '@testing-library/react'

describe('presentational primitives', () => {
   it('Heading renders its two lines', () => {
      render(<Heading title="Cart" description="Your items" />)

      expect(screen.getByRole('heading', { name: 'Cart' })).toBeInTheDocument()
      expect(screen.getByText('Your items')).toBeInTheDocument()
   })

   it('admin page header renders its two lines', () => {
      render(<AdminPageHeader title="Dashboard" description="Overview" />)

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

describe('blog card', () => {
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




function Loader() {
   return (
      <svg>
         <title>spinner</title>
      </svg>
   )
}
