import {
   NavigationMenu,
   NavigationMenuContent,
   NavigationMenuIndicator,
   NavigationMenuItem,
   NavigationMenuLink,
   NavigationMenuList,
   NavigationMenuTrigger,
   navigationMenuTriggerStyle,
} from '@/components/ui/navigation-menu'
import { Carousel } from '@/components/ui/carousel'
import { CountdownTimer, splitRemaining } from '@/components/ui/countdown-timer'
import { Drawer } from '@/components/ui/drawer'
import { Modal } from '@/components/ui/modal'
import { QuantityStepper } from '@/components/ui/quantity-stepper'
import { SectionHeader } from '@/components/ui/section-header'
import { ProductCardSkeleton, Skeleton } from '@/components/ui/skeleton'
import { render, screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import userEvent from '@testing-library/user-event'

vi.mock('embla-carousel-react', () => ({
   default: vi.fn(() => [vi.fn(), undefined]),
}))

describe('carousel without an embla instance', () => {
   it('wraps a single child and tolerates missing scroll bounds', () => {
      const { container } = render(
         <Carousel ariaLabel="single" previousLabel="back" nextLabel="forward" viewportClassName="w-full">
            <p>only slide</p>
         </Carousel>
      )

      expect(screen.getByRole('group', { name: '1 / 1' })).toBeInTheDocument()
      expect(container.querySelector('.overflow-hidden')).toHaveClass('w-full')
      expect(screen.getByRole('button', { name: 'back' })).toBeDisabled()
   })
})

describe('countdown timer', () => {
   it('splits negative time to zeros and calls onExpire once mounted', async () => {
      const onExpire = vi.fn()
      const { container } = render(
         <CountdownTimer
            endsAt={Date.now() - 10_000}
            onExpire={onExpire}
            ariaLabel="offer ends"
         />
      )

      expect(splitRemaining(-1000)).toEqual({ hours: 0, minutes: 0, seconds: 0 })
      await waitFor(() => {
         expect(onExpire).toHaveBeenCalled()
      })
      expect(container.querySelector('[role="timer"]')).toHaveAttribute('dir', 'ltr')
   })

   it('accepts timestamps and Date instances', () => {
      const { rerender } = render(<CountdownTimer endsAt={Date.now() + 90_000} />)
      rerender(<CountdownTimer endsAt={new Date(Date.now() + 90_000)} />)

      expect(screen.getByRole('timer')).toBeInTheDocument()
   })
})

describe('quantity stepper', () => {
   it('clamps out-of-range quantities and honors disabled bounds', async () => {
      const user = userEvent.setup()
      const onChange = vi.fn()
      const { rerender } = render(
         <QuantityStepper quantity={Number.NaN} onChange={onChange} />
      )

      expect(screen.getByRole('group')).toHaveTextContent('۱')
      await user.click(screen.getByRole('button', { name: 'افزایش تعداد' }))
      expect(onChange).toHaveBeenCalledWith(2)

      rerender(
         <QuantityStepper
            quantity={5}
            onChange={onChange}
            min={5}
            max={1}
            decreaseLabel="less"
            increaseLabel="more"
            disabled
         />
      )
      expect(screen.getByRole('button', { name: 'less' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'more' })).toBeDisabled()
   })

   it('clamps the visible value into the provided range', async () => {
      const user = userEvent.setup()
      const onChange = vi.fn()
      render(<QuantityStepper quantity={99} onChange={onChange} min={0} max={2} />)

      expect(screen.getByRole('group')).toHaveTextContent('۲')
      await user.click(screen.getByRole('button', { name: 'افزایش تعداد' }))
      expect(onChange).not.toHaveBeenCalled()
   })
})

describe('drawer and modal primitives', () => {
   it('renders the right-side drawer and bottom sheet variants', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const { rerender } = render(
         <Drawer isOpen title="Categories" onClose={onClose}>
            <p>drawer body</p>
         </Drawer>
      )

      expect(screen.getByRole('dialog', { name: 'Categories' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'بستن' }))
      expect(onClose).toHaveBeenCalled()

      rerender(
         <Drawer isOpen title="Filters" side="bottom" onClose={onClose} closeLabel="dismiss">
            <p>filter body</p>
         </Drawer>
      )
      expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument()
   })

   it('renders modal descriptions, sizes, and the hidden-chrome lightbox', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const { rerender } = render(
         <Modal isOpen title="Choose city" description="Pick one" onClose={onClose} size="lg">
            <p>modal body</p>
         </Modal>
      )

      expect(screen.getByText('modal body')).toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: 'Choose city' })).toHaveClass('sm:max-w-2xl')

      rerender(
         <Modal isOpen title="Lightbox" onClose={onClose} size="fullscreen" hideChrome>
            <p>lightbox body</p>
         </Modal>
      )
      expect(screen.getByRole('dialog', { name: 'Lightbox' })).toBeInTheDocument()
      expect(screen.getByText('lightbox body')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'بستن' }))
      expect(onClose).toHaveBeenCalled()
   })
})

describe('loading placeholders and section headers', () => {
   it('renders both skeleton shapes', () => {
      const { container } = render(
         <>
            <Skeleton data-testid="block" className="h-2" />
            <ProductCardSkeleton />
         </>
      )

      expect(screen.getByTestId('block')).toHaveClass('animate-pulse')
      expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(5)
   })

   it('renders the subtitle, icon, and action combinations', () => {
      render(
         <SectionHeader
            title="Title"
            subtitle="Subtitle"
            actionLabel="See all"
            actionHref="/products"
            icon={<span data-testid="icon" />}
         />
      )

      expect(screen.getByText('Subtitle')).toBeInTheDocument()
      expect(screen.getByTestId('icon')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/products')
   })
})

describe('navigation menu exports', () => {
   it('renders the compound menu and both link variants', async () => {
      expect(navigationMenuTriggerStyle).toBeTruthy()
      const user = userEvent.setup()
      render(
         <NavigationMenu>
            <NavigationMenuList>
               <NavigationMenuItem>
                  <NavigationMenuTrigger>Catalog</NavigationMenuTrigger>
                  <NavigationMenuContent>
                     <NavigationMenuLink href="/products" variant="trigger">Products</NavigationMenuLink>
                     <NavigationMenuLink href="/brands">Brands</NavigationMenuLink>
                  </NavigationMenuContent>
               </NavigationMenuItem>
            </NavigationMenuList>
            <NavigationMenuIndicator />
         </NavigationMenu>
      )

      await user.click(screen.getByRole('button', { name: 'Catalog' }))
      expect(screen.getByRole('link', { name: 'Products' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Brands' })).toBeInTheDocument()
   })
})


describe('ui primitives coverage gaps', () => {
   it('renders the modal description when provided and skips it otherwise', () => {
      const { rerender } = render(
         <Modal isOpen onClose={vi.fn()} title="Order" description="Details here">
            <p>body</p>
         </Modal>
      )
      expect(screen.getByText('Details here')).toBeInTheDocument()

      rerender(
         <Modal isOpen onClose={vi.fn()} title="Order">
            <p>body</p>
         </Modal>
      )
      expect(screen.queryByText('Details here')).not.toBeInTheDocument()
   })

   it('falls back to the default carousel arrows', () => {
      render(
         <Carousel ariaLabel="defaults" viewportClassName="w-full">
            <p>slide</p>
         </Carousel>
      )

      expect(screen.getByRole('button', { name: 'قبلی' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'بعدی' })).toBeInTheDocument()
   })

   it('decrements the stepper down to its minimum', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <QuantityStepper quantity={2} onChange={onChange} min={1} max={5} decreaseLabel="decrease" increaseLabel="increase" />
      )

      await user.click(screen.getByRole('button', { name: 'decrease' }))
      expect(onChange).toHaveBeenCalledWith(1)
   })

   it('ticks the countdown every second', () => {
      vi.useFakeTimers()
      render(<CountdownTimer endsAt={Date.now() + 95_000} ariaLabel="offer" />)

      expect(screen.getByRole('timer', { name: 'offer' })).toBeInTheDocument()
      act(() => {
         vi.advanceTimersByTime(1000)
      })
      vi.useRealTimers()
   })
})
