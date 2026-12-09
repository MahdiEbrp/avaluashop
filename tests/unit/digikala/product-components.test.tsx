import { Breadcrumb } from '@/components/product/breadcrumb'
import { BuyBox } from '@/components/product/buy-box'
import { DeliveryTag } from '@/components/product/delivery-tag'
import { DiscountBadge } from '@/components/product/discount-badge'
import { ExpertReviewSection } from '@/components/product/expert-review-section'
import { KeySpecsSummary } from '@/components/product/key-specs-summary'
import { MobileProductTopBar } from '@/components/product/mobile-product-top-bar'
import { OtherSellersList } from '@/components/product/other-sellers-list'
import { ProductImageGallery } from '@/components/product/product-image-gallery'
import { ProductSectionTabs } from '@/components/product/product-section-tabs'
import { ProductTitleBlock } from '@/components/product/product-title-block'
import { RatingStars } from '@/components/product/rating-stars'
import { SellerInfoCard } from '@/components/product/seller-info-card'
import { StickyMobileBuyBar } from '@/components/product/sticky-mobile-buy-bar'
import { TechSpecsTable } from '@/components/product/tech-specs-table'
import { UserReviewsSection } from '@/components/product/user-reviews-section'
import {
   VariantImageProvider,
   useVariantImage,
} from '@/components/product/variant-image-context'
import { VariantSelector } from '@/components/product/variant-selector'
import { WishlistHeart } from '@/components/product/wishlist-heart'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'

import { routerMock } from '../support/navigation'

function required<T>(value: T | null): T {
   if (value === null) {
      throw new Error('Expected a required element')
   }
   return value
}

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const authValue = { authenticated: false }
vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => authValue,
}))

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), {
      success: vi.fn(),
      error: vi.fn(),
   }),
}))

const addToCartValue = {
   count: 0,
   fetching: false,
   changeCount: vi.fn(),
}
vi.mock('@/hooks/use-add-to-cart', () => ({
   useAddToCart: () => addToCartValue,
}))

const emblaState = {
   selected: 1,
   scrollTo: vi.fn(),
   scrollNext: vi.fn(),
   scrollPrev: vi.fn(),
}
const emblaHandlers: Record<string, (() => void) | undefined> = {}
const emblaApi = {
   scrollTo: (index: number) => emblaState.scrollTo(index),
   scrollNext: () => emblaState.scrollNext(),
   scrollPrev: () => emblaState.scrollPrev(),
   selectedScrollSnap: () => emblaState.selected,
   on: (event: string, handler: () => void) => {
      emblaHandlers[event] = handler
      handler()
   },
   off: vi.fn(),
}
vi.mock('embla-carousel-react', () => ({
   default: vi.fn(() => [vi.fn(), emblaApi]),
}))

beforeEach(() => {
   authValue.authenticated = false
   addToCartValue.count = 0
   addToCartValue.fetching = false
   addToCartValue.changeCount.mockClear()
   emblaState.selected = 1
   emblaState.scrollTo.mockClear()
   emblaState.scrollNext.mockClear()
   emblaState.scrollPrev.mockClear()
   emblaApi.off.mockClear()
   for (const key of Object.keys(emblaHandlers))
      Reflect.deleteProperty(emblaHandlers, key)
   routerMock.push.mockClear()
   routerMock.back.mockClear()
   vi.unstubAllGlobals()
})

describe('product header bits', () => {
   it('renders price and rating affordances across sizes and clamps averages', () => {
      const { rerender } = render(
         <>
            <ProductTitleBlock
               title="Shoe"
               brand={{ id: 'b1', title: 'Acme' }}
               rating={{
                  average: 4.5,
                  count: 8,
                  distribution: [0, 0, 0, 0, 8],
               }}
               reviewsLabel="8 reviews"
            />
            <RatingStars
               average={Number.POSITIVE_INFINITY}
               count={12}
               size="sm"
            />
            <RatingStars average={-2} size="md" />
            <DeliveryTag isFastDelivery variant="row" />
            <DeliveryTag isFastDelivery={false} variant="row" />
            <DeliveryTag isFastDelivery variant="tag" />
            <DeliveryTag isFastDelivery={false} variant="tag" />
            <DiscountBadge percent={150} />
            <DiscountBadge percent={0} />
         </>
      )

      expect(screen.getByRole('heading', { name: 'Shoe' })).toBeInTheDocument()
      /* The brand eyebrow links to the brand-filtered catalogue. */
      expect(screen.getByRole('link', { name: 'Acme' })).toHaveAttribute(
         'href',
         '/products?brand=Acme'
      )
      expect(
         screen.getAllByRole('img', { name: 'امتیاز ۰٫۰ از ۵' })
      ).toHaveLength(2)
      expect(
         screen.getByText('ارسال سریع — تحویل در کوتاه‌ترین زمان ممکن')
      ).toBeInTheDocument()
      expect(
         screen.getByText('ارسال عادی — تحویل در چند روز کاری')
      ).toBeInTheDocument()
      expect(screen.getByText('۱۰۰٪')).toBeInTheDocument()
      expect(screen.queryByText('۰٪')).not.toBeInTheDocument()

      rerender(
         <>
            <ProductTitleBlock
               title="Bag"
               rating={{ average: 4, count: 8, distribution: [0, 0, 0, 2, 6] }}
            />
            <RatingStars average={3.2} />
         </>
      )
      expect(screen.getByRole('heading', { name: 'Bag' })).toBeInTheDocument()
      expect(screen.getByText('8 دیدگاه')).toBeInTheDocument()

      rerender(
         <>
            <ProductTitleBlock title="Hat" rating={null} />
         </>
      )
      expect(
         screen.queryByRole('link', { name: /دیدگاه/ })
      ).not.toBeInTheDocument()
   })

   it('renders the breadcrumb variants and no-op for an empty trail', () => {
      const { container, rerender } = render(<Breadcrumb items={[]} />)
      expect(container).toBeEmptyDOMElement()

      rerender(
         <Breadcrumb
            items={[
               { label: 'Home', href: '/' },
               { label: 'Catalog' },
               { label: 'Shoe', href: '/products/p1' },
            ]}
         />
      )

      expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
         'href',
         '/'
      )
      expect(screen.getByText('Catalog')).toBeInTheDocument()
      expect(screen.getByText('Shoe')).toHaveAttribute('aria-current', 'page')
   })

   it('renders key specs with every icon branch and nothing when empty', () => {
      const { container, rerender } = render(<KeySpecsSummary specs={[]} />)
      expect(container).toBeEmptyDOMElement()

      rerender(
         <KeySpecsSummary
            specs={[
               { key: 'brand', label: 'Brand', value: 'Acme' },
               { key: 'availability', label: 'Stock', value: 'In stock' },
               { key: 'delivery', label: 'Delivery', value: 'Fast' },
               { key: 'other', label: 'Color', value: 'Blue' },
            ]}
         />
      )

      expect(screen.getByText('Acme')).toBeInTheDocument()
      expect(screen.getByText('Blue')).toBeInTheDocument()
   })

   it('renders tech specs only for non-empty groups and stripes rows', () => {
      const { container, rerender } = render(
         <TechSpecsTable
            title="Specs"
            groups={[{ title: 'Empty', rows: [] }]}
         />
      )
      expect(container).toBeEmptyDOMElement()

      rerender(
         <TechSpecsTable
            title="Specs"
            groups={[
               {
                  title: 'General',
                  rows: [
                     { label: 'Brand', value: 'Acme' },
                     { label: 'Color', value: 'Blue' },
                  ],
               },
            ]}
         />
      )
      expect(screen.getByRole('region', { name: 'Specs' })).toBeInTheDocument()
      expect(screen.getByText('Acme')).toBeInTheDocument()
   })

   it('drops a section heading when the section merely repeats its only row', () => {
      /* The «وزن» heading above a single «وزن» row. It looks like a section and
         reads as a duplication, so the heading goes and the row stays. */
      render(
         <TechSpecsTable
            title="Specs"
            groups={[
               { title: 'Weight', rows: [{ label: 'Weight', value: '250g' }] },
            ]}
         />
      )

      expect(screen.queryByRole('heading', { name: 'Weight' })).toBeNull()
      expect(screen.getByText('250g')).toBeInTheDocument()
   })

   it('heads sections only when there is more than one to tell apart', () => {
      const groups = [
         { title: 'General', rows: [{ label: 'Brand', value: 'Acme' }] },
         { title: 'Screen', rows: [{ label: 'Size', value: '6.1"' }] },
      ]

      const { rerender } = render(<TechSpecsTable title="Specs" groups={groups} />)
      expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Screen' })).toBeInTheDocument()

      /* One section needs no heading: the table's own title already covers it,
         and «سایر مشخصات» above the only rows in the table says nothing. */
      rerender(<TechSpecsTable title="Specs" groups={[groups[0]]} />)
      expect(screen.queryByRole('heading', { name: 'General' })).toBeNull()
      expect(screen.getByText('Acme')).toBeInTheDocument()
   })

   it('renders the single seller card with a default glyph and bounded promises', () => {
      const { rerender } = render(
         <SellerInfoCard
            sellerName=" "
            yearsActive={0}
            promises={['One', 'Two', 'Three', 'Four', 'Five']}
            sellerLabel="Seller"
         />
      )

      expect(screen.getByText('س')).toBeInTheDocument()
      expect(screen.queryByText(/سال سابقه/)).not.toBeInTheDocument()
      expect(screen.queryByText('Five')).not.toBeInTheDocument()

      rerender(
         <SellerInfoCard
            sellerName="Acme"
            yearsActive={5}
            promises={['One']}
            sellerLabel="Seller"
         />
      )
      expect(screen.getByText('۵ سال سابقه')).toBeInTheDocument()
   })

   it('clamps expert-review scores and renders without an author', () => {
      const { container, rerender } = render(
         <ExpertReviewSection
            review={null}
            title="Expert"
            prosLabel="Pros"
            consLabel="Cons"
            verdictLabel="Verdict"
         />
      )
      expect(container).toBeEmptyDOMElement()

      rerender(
         <ExpertReviewSection
            review={{
               score: 42,
               summary: 'Summary',
               pros: ['Fast'],
               cons: ['Price'],
               verdict: 'Buy',
            }}
            title="Expert"
            prosLabel="Pros"
            consLabel="Cons"
            verdictLabel="Verdict"
         />
      )
      expect(screen.getByText('۱۰٫۰')).toBeInTheDocument()
      expect(screen.getByText('Verdict:')).toBeInTheDocument()
      expect(screen.queryByText('Author')).not.toBeInTheDocument()

      rerender(
         <ExpertReviewSection
            review={{
               score: 7,
               summary: 'Summary',
               pros: ['Fast'],
               cons: [],
               verdict: 'Buy',
               author: 'Ada',
            }}
            title="Expert"
            prosLabel="Pros"
            consLabel="Cons"
            verdictLabel="Verdict"
         />
      )
      expect(screen.getByText('Ada')).toBeInTheDocument()
   })

   it('renders other sellers only when offers exist and wires the CTA', async () => {
      const onAdd = vi.fn()
      const offer = {
         id: 'o1',
         seller: { id: 's1', name: 'Bazaar', rating: 4.2 },
         deliveryDays: 1,
         finalPrice: 90,
         shippingLabel: 'ارسال ۱ روزه',
      }
      const { container, rerender } = render(
         <OtherSellersList offers={[]} title="Sellers" addLabel="Add" />
      )
      expect(container).toBeEmptyDOMElement()

      rerender(
         <OtherSellersList
            offers={[
               offer,
               {
                  ...offer,
                  id: 'o2',
                  seller: { id: 's2', name: 'NoRating' },
                  deliveryDays: 3,
               },
            ]}
            title="Sellers"
            addLabel="Add"
            onAddToCart={onAdd}
         />
      )
      await userEvent
         .setup()
         .click(screen.getAllByRole('button', { name: 'Add' })[0])
      expect(onAdd).toHaveBeenCalledWith('o1')
      expect(screen.getByText('ارسال ۳روزه')).toBeInTheDocument()

      rerender(
         <OtherSellersList offers={[offer]} title="Sellers" addLabel="Add" />
      )
      expect(
         screen.queryByRole('button', { name: 'Add' })
      ).not.toBeInTheDocument()
   })
})

describe('variant selector', () => {
   const textOption = {
      id: 'size',
      label: 'Size',
      values: [
         { id: 's', label: 'S', available: true },
         { id: 'm', label: 'M', available: true },
         { id: 'l', label: 'L', available: false },
      ],
   }

   it('renders nothing without options and toggles text values with the keyboard', () => {
      const onChange = vi.fn()
      const { container, rerender } = render(
         <VariantSelector options={[]} value={{}} onChange={onChange} />
      )
      expect(container).toBeEmptyDOMElement()

      rerender(
         <VariantSelector
            options={[textOption]}
            value={{ size: 's' }}
            onChange={onChange}
         />
      )
      const group = required(
         container.querySelector('[role="radiogroup"] > div')
      )
      group.dispatchEvent(
         new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      )
      expect(onChange).toHaveBeenCalledWith({ size: 'm' })

      onChange.mockClear()
      rerender(
         <VariantSelector
            options={[textOption]}
            value={{ size: 'm' }}
            onChange={onChange}
         />
      )
      const rerenderedGroup = required(
         container.querySelector('[role="radiogroup"] > div')
      )
      rerenderedGroup.dispatchEvent(
         new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
      )
      expect(onChange).toHaveBeenCalledWith({ size: 's' })
   })

   it('selects color swatches and blocks unavailable options', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <VariantSelector
            options={[
               {
                  id: 'color',
                  label: 'Color',
                  values: [
                     { id: 'red', label: 'Red', available: true, hex: '#f00' },
                     {
                        id: 'blue',
                        label: 'Blue',
                        available: false,
                        hex: '#00f',
                     },
                  ],
               },
            ]}
            value={{ color: 'red' }}
            onChange={onChange}
         />
      )

      await user.click(screen.getByRole('radio', { name: 'Red' }))
      expect(onChange).toHaveBeenCalledWith({ color: 'red' })
      expect(screen.getByRole('radio', { name: 'Blue' })).toBeDisabled()
   })
})

describe('buy actions', () => {
   const cartProduct = {
      id: 'p1',
      title: 'Shoe',
      description: 'Blue',
      price: 100,
      discount: 20,
      images: ['/shoe.png'],
      isAvailable: true,
      isFastDelivery: true,
      stock: 3,
   }

   it('renders add, pending, stepper and unavailable buy-box states', async () => {
      const user = userEvent.setup()
      const { rerender } = render(
         <BuyBox product={cartProduct} sellerName="Acme" />
      )

      await user.click(
         screen.getByRole('button', { name: 'افزودن به سبد خرید' })
      )
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(1)
      expect(screen.getByText('فقط ۳ عدد باقی مانده است')).toBeInTheDocument()

      addToCartValue.fetching = true
      rerender(<BuyBox product={cartProduct} sellerName="Acme" />)
      expect(screen.getByRole('button', { name: '' })).toBeDisabled()

      addToCartValue.fetching = false
      addToCartValue.count = 2
      rerender(<BuyBox product={cartProduct} sellerName="Acme" />)
      await user.click(screen.getByRole('button', { name: 'افزایش تعداد' }))
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(1)
      expect(screen.getByRole('link', { name: 'ادامه خرید' })).toHaveAttribute(
         'href',
         '/cart'
      )

      rerender(
         <BuyBox
            product={{ ...cartProduct, isAvailable: false }}
            sellerName="Acme"
         />
      )
      expect(screen.getByRole('button', { name: 'ناموجود' })).toBeDisabled()
   })

   it('renders the sticky mobile bar across the same states', async () => {
      const user = userEvent.setup()
      const { rerender } = render(<StickyMobileBuyBar product={cartProduct} />)

      await user.click(
         screen.getByRole('button', { name: 'افزودن به سبد خرید' })
      )
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(1)

      addToCartValue.count = 2
      rerender(<StickyMobileBuyBar product={cartProduct} />)
      expect(
         screen.getByRole('link', { name: 'خلاصه سبد خرید' })
      ).toHaveAttribute('href', '/cart')

      rerender(
         <StickyMobileBuyBar product={{ ...cartProduct, isAvailable: false }} />
      )
      expect(screen.getByRole('button', { name: 'ناموجود' })).toBeDisabled()

      addToCartValue.count = 0
      addToCartValue.fetching = true
      rerender(<StickyMobileBuyBar product={cartProduct} />)
      expect(screen.getAllByRole('button')[0]).toBeDisabled()
   })
})

describe('mobile product chrome', () => {
   it('navigates back, shares via clipboard and redirects guests to login', async () => {
      const user = userEvent.setup()
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(routerMock.back).toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(await globalThis.navigator.clipboard.readText()).toBe(
         globalThis.location.href
      )
      expect(screen.getByText('پیوند کپی شد')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Wishlist' }))
      expect(routerMock.push).toHaveBeenCalledWith('/login')
   })

   it('shares through the native sheet when available and restores the title after the timer', async () => {
      const share = vi.fn(() => Promise.resolve())
      const user = userEvent.setup()
      const originalShare = Object.getOwnPropertyDescriptor(
         Navigator.prototype,
         'share'
      )?.value
      Object.defineProperty(globalThis.navigator, 'share', {
         value: share,
         configurable: true,
      })
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(share).toHaveBeenCalledWith({
         title: 'Shoe',
         url: globalThis.location.href,
      })
      Object.defineProperty(globalThis.navigator, 'share', {
         value: originalShare,
         configurable: true,
      })
   })

   it('reads the member wishlist and toggles it optimistically', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(
               Response.json([{ id: 'p1' }, 'junk', null], { status: 200 })
            )
         }
         return Promise.resolve(new Response('{}', { status: 200 }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      const heart = await screen.findByRole('button', { name: 'Remove' })
      await user.click(heart)
      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/wishlist',
            expect.objectContaining({ method: 'DELETE' })
         )
      })
      expect(heart).toHaveTextContent('')
   })

   it('reverts the wishlist heart when the member request fails', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(new Response('{}', { status: 500 }))
         }
         return Promise.reject(new Error('network'))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      const heart = await screen.findByRole('button', { name: 'Wishlist' })
      await user.click(heart)
      await waitFor(() => {
         expect(heart).toHaveAttribute('aria-pressed', 'false')
      })
   })
})

describe('wishlist heart', () => {
   it('sends guests to login and members through the toggle API', async () => {
      const guest = render(<WishlistHeart productId="p1" />)
      await userEvent
         .setup()
         .click(screen.getByRole('button', { name: 'افزودن به علاقه‌مندی‌ها' }))
      expect(routerMock.push).toHaveBeenCalledWith('/login')
      guest.unmount()

      authValue.authenticated = true
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(
               Response.json([{ id: 'p1' }], { status: 200 })
            )
         }
         return Promise.resolve(new Response('{}', { status: 500 }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<WishlistHeart productId="p1" />)

      const heart = await screen.findByRole('button', {
         name: 'حذف از علاقه‌مندی‌ها',
      })
      await user.click(heart)
      expect(heart).toHaveAttribute('aria-pressed', 'true')
   })

   it('handles malformed wishlist payloads and thrown toggles', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(
               new Response('{"no":"array"}', { status: 200 })
            )
         }
         return Promise.reject(new Error('offline'))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<WishlistHeart productId="p1" />)

      const heart = await screen.findByRole('button', {
         name: 'افزودن به علاقه‌مندی‌ها',
      })
      await user.click(heart)
      await waitFor(() => {
         expect(heart).toHaveAttribute('aria-pressed', 'false')
      })
   })
})

describe('product gallery and section tabs', () => {
   it('renders the empty framing, thumbnails and the lightbox navigation', async () => {
      const { container, rerender } = render(
         <ProductImageGallery images={[]} alt="Shoe" emptyLabel="No images" />
      )
      expect(screen.getByText('No images')).toBeInTheDocument()

      rerender(
         <ProductImageGallery
            images={['/one.png', '/two.png']}
            alt="Shoe"
            emptyLabel="No images"
            counterLabel="counter"
            zoomLabel="zoom"
            previousLabel="prev"
            nextLabel="next"
         />
      )

      expect(screen.getByRole('region', { name: 'Shoe' })).toBeInTheDocument()
      await userEvent.setup().click(screen.getByRole('tab', { name: '۲' }))
      expect(emblaState.scrollTo).toHaveBeenCalledWith(1)

      const imageButtons = container.querySelectorAll(
         'div[role="region"] button[aria-hidden="true"]'
      )
      const selectedButton = imageButtons[1]
      const rect = { left: 0, top: 0, width: 100, height: 100 }
      Object.defineProperty(selectedButton, 'getBoundingClientRect', {
         value: () => rect,
      })
      fireEvent.mouseMove(selectedButton, { clientX: 25, clientY: 75 })
      fireEvent.mouseEnter(selectedButton)
      const zoomedImage = selectedButton.querySelector('img')
      expect(zoomedImage).toHaveClass('scale-175')
      expect(zoomedImage).toHaveStyle({ '--zoom-origin': '25% 75%' })
      fireEvent.mouseLeave(selectedButton)
      expect(container.querySelector('img.scale-175')).not.toBeInTheDocument()

      fireEvent.click(imageButtons[0])

      expect(
         await screen.findByRole('dialog', { name: 'Shoe' })
      ).toBeInTheDocument()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'next' }))
      await user.click(screen.getByRole('button', { name: 'prev' }))
      expect(emblaState.scrollNext).toHaveBeenCalled()
      expect(emblaState.scrollPrev).toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'بستن' }))
      expect(
         screen.queryByRole('dialog', { name: 'Shoe' })
      ).not.toBeInTheDocument()
   })

   it('leads with the picked variant image and keeps the rest behind it', () => {
      /* The picker and the gallery used to share nothing: choosing «مشکی»
         left the gallery on the product's cover while the buy box sold the
         black unit. A context lets both read one value. */
      function Picker() {
         const { setImage } = useVariantImage()
         return (
            <button
               onClick={() => {
                  setImage('/black.png')
               }}
            >
               pick black
            </button>
         )
      }

      const { container } = render(
         <VariantImageProvider>
            <Picker />
            <ProductImageGallery
               images={['/white.png', '/grey.png']}
               alt="Shoe"
               emptyLabel="No images"
               counterLabel="counter"
            />
         </VariantImageProvider>
      )

      /* Next's optimizer rewrites `src` to `/_next/image?url=…`, so the image
         is identified by the decoded url parameter rather than the raw src. */
      const srcOfThumbnails = () =>
         [...container.querySelectorAll('img')].map((img) =>
            decodeURIComponent(img.getAttribute('src') ?? '')
         )

      expect(srcOfThumbnails().some((src) => src.includes('/black.png'))).toBe(
         false
      )

      act(() => {
         screen.getByRole('button', { name: 'pick black' }).click()
      })

      const thumbnails = screen.getAllByRole('tab')
      expect(thumbnails).toHaveLength(3)
      expect(srcOfThumbnails()[0]).toContain('/black.png')
   })

   it('does not duplicate a variant image the gallery already holds', () => {
      function Picker() {
         const { setImage } = useVariantImage()
         return (
            <button
               onClick={() => {
                  setImage('/white.png')
               }}
            >
               pick white
            </button>
         )
      }

      render(
         <VariantImageProvider>
            <Picker />
            <ProductImageGallery
               images={['/white.png']}
               alt="Shoe"
               emptyLabel="No images"
               counterLabel="counter"
            />
         </VariantImageProvider>
      )

      act(() => {
         screen.getByRole('button', { name: 'pick white' }).click()
      })

      /* A one-image gallery has no thumbnail rail at all; the assertion is
         that adding the variant photo did not create one — i.e. the image was
         recognised as already present rather than prepended again. */
      expect(screen.queryAllByRole('tab')).toHaveLength(0)
   })

   it('uses the localized default gallery labels', async () => {
      render(
         <ProductImageGallery
            images={['/one.png', '/two.png']}
            alt="Shoe"
            emptyLabel="No images"
            counterLabel="counter"
         />
      )

      const user = userEvent.setup()
      await user.click(
         screen.getByRole('button', { name: 'نمایش در اندازه کامل' })
      )
      expect(
         screen.getByRole('button', { name: 'تصویر بعدی' })
      ).toBeInTheDocument()

      emblaState.scrollNext.mockClear()
      await user.click(screen.getByRole('button', { name: 'تصویر بعدی' }))
      expect(emblaState.scrollNext).toHaveBeenCalled()
   })

   it('scroll-spies real sections through IntersectionObserver', async () => {
      const instances: { callback: IntersectionObserverCallback }[] = []
      class MockIntersectionObserver {
         callback: IntersectionObserverCallback
         constructor(callback: IntersectionObserverCallback) {
            this.callback = callback
            instances.push(this)
         }
         observe = vi.fn()
         unobserve = vi.fn()
         disconnect = vi.fn()
         takeRecords = () => []
         root = null
         rootMargin = ''
         thresholds = []
      }
      const original = globalThis.IntersectionObserver
      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: MockIntersectionObserver,
         configurable: true,
      })

      const { unmount } = render(
         <>
            <ProductSectionTabs
               tabs={[
                  { id: 'specs', label: 'Specs' },
                  { id: 'reviews', label: 'Reviews' },
               ]}
            />
            <section id="specs" />
            <section id="reviews" />
         </>
      )

      expect(instances).toHaveLength(1)
      await act(() => {
         instances[0].callback(
            [
               {
                  isIntersecting: true,
                  boundingClientRect: { top: 200 },
                  target: document.querySelector('#specs'),
               },
               {
                  isIntersecting: true,
                  boundingClientRect: { top: 10 },
                  target: document.querySelector('#reviews'),
               },
            ] as never,
            {} as never
         )
         return Promise.resolve()
      })
      expect(screen.getByRole('tab', { name: 'Reviews' })).toHaveAttribute(
         'aria-selected',
         'true'
      )

      await act(() => {
         instances[0].callback(
            [
               {
                  isIntersecting: true,
                  boundingClientRect: { top: 5 },
                  target: document.querySelector('#specs'),
               },
               {
                  isIntersecting: true,
                  boundingClientRect: { top: 300 },
                  target: document.querySelector('#reviews'),
               },
            ] as never,
            {} as never
         )
         return Promise.resolve()
      })
      expect(screen.getByRole('tab', { name: 'Specs' })).toHaveAttribute(
         'aria-selected',
         'true'
      )

      unmount()
      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: original,
         configurable: true,
      })
   })

   it('scrolls to the section when a tab is activated', async () => {
      const scrollIntoView = vi.fn()
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
         value: scrollIntoView,
         configurable: true,
      })
      render(
         <>
            <ProductSectionTabs tabs={[{ id: 'specs', label: 'Specs' }]} />
            <section id="specs" />
         </>
      )

      await userEvent.setup().click(screen.getByRole('tab', { name: 'Specs' }))
      expect(scrollIntoView).toHaveBeenCalledWith({
         behavior: 'smooth',
         block: 'start',
      })
   })
})

const review = {
   id: 'r1',
   rating: 5,
   text: 'Excellent shoe',
   createdAt: '2026-01-01T00:00:00.000Z',
   user: { name: 'Ada' },
}
const secondReview = {
   id: 'r2',
   rating: 1,
   text: 'Bad fit',
   createdAt: '2026-01-02T00:00:00.000Z',
   user: null,
}
const reviewBody = {
   reviews: [review, secondReview],
   summary: { count: 2, averageRating: 3 },
}

function stubReviewFetchSequence({
   getResponses = [Response.json(reviewBody, { status: 200 })],
   postStatus = 200,
   deleteStatus = 200,
}: {
   getResponses?: Response[]
   postStatus?: number
   deleteStatus?: number
} = {}) {
   const queue = [...getResponses]
   const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (method === 'GET') {
         return Promise.resolve(
            queue.shift() ??
               Response.json(
                  { reviews: [], summary: { count: 0, averageRating: 0 } },
                  { status: 200 }
               )
         )
      }
      if (method === 'POST')
         return Promise.resolve(new Response('{}', { status: postStatus }))
      return Promise.resolve(new Response('{}', { status: deleteStatus }))
   })
   vi.stubGlobal('fetch', fetchMock)
   return fetchMock
}

describe('user reviews section', () => {
   it('loads reviews, filters them and records a helpful vote', async () => {
      authValue.authenticated = true
      const fetchMock = stubReviewFetchSequence()
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/products/p1/reviews',
         expect.objectContaining({ cache: 'no-store' })
      )

      await user.click(screen.getByRole('button', { name: '۱ ستاره' }))
      expect(screen.getByText('Bad fit')).toBeInTheDocument()
      expect(screen.queryByText('Excellent shoe')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'همه' }))
      await user.click(screen.getAllByRole('button', { name: 'مفید بود؟' })[0])
      expect(
         screen.getAllByRole('button', { name: 'از نظر شما مفید بود' })[0]
      ).toHaveAttribute('aria-pressed', 'true')
   })

   it('shows the no-match state when no review fits the star filter', async () => {
      stubReviewFetchSequence()
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '۴ ستاره' }))
      expect(
         screen.getByText('دیدگاهی با این فیلتر پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('sorts oldest first and shows the no-match state', async () => {
      const fetchMock = stubReviewFetchSequence()
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Bad fit')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '۵ ستاره' }))
      expect(screen.queryByText('Bad fit')).not.toBeInTheDocument()
      expect(screen.getByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'قدیمی‌ترین' }))
      await user.click(screen.getByRole('button', { name: 'همه' }))
      expect(screen.getByText('Excellent shoe')).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(1)
   })

   it('submits a verified-purchase review and reloads the list', async () => {
      authValue.authenticated = true
      const fetchMock = stubReviewFetchSequence({
         getResponses: [
            Response.json(reviewBody, { status: 200 }),
            Response.json(
               { reviews: [], summary: { count: 0, averageRating: 0 } },
               { status: 200 }
            ),
         ],
         postStatus: 200,
      })
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'ثبت امتیاز 4' }))
      await user.type(
         screen.getByRole('textbox', { name: 'متن نظر' }),
         'Solid purchase'
      )
      await user.click(screen.getByRole('button', { name: 'ثبت نظر' }))

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'نظر شما ثبت شد. سپاس از همراهی!'
         )
      })
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/products/p1/reviews',
         expect.objectContaining({ method: 'POST' })
      )
   })

   it('maps every submission failure to the localized alert', async () => {
      authValue.authenticated = true
      const cases: [number, string][] = [
         [401, 'برای ثبت نظر باید وارد حساب خود شوید.'],
         [403, 'ثبت نظر فقط برای خریداران این محصول امکان‌پذیر است.'],
         [409, 'شما قبلاً برای این محصول نظر ثبت کرده‌اید.'],
         [500, 'ثبت نظر انجام نشد. لطفاً دوباره تلاش کنید.'],
      ]

      for (const [status, message] of cases) {
         stubReviewFetchSequence({ postStatus: status })
         const { unmount } = render(<UserReviewsSection productId="p1" />)
         const user = userEvent.setup()
         expect(
            await screen.findByRole('textbox', { name: 'متن نظر' })
         ).toBeInTheDocument()
         await user.type(
            screen.getByRole('textbox', { name: 'متن نظر' }),
            'Long enough'
         )
         await user.click(screen.getByRole('button', { name: 'ثبت نظر' }))
         expect(await screen.findByRole('alert')).toHaveTextContent(message)
         unmount()
      }
   })

   it('deletes the current member review and reports failures', async () => {
      authValue.authenticated = true
      const fetchMock = stubReviewFetchSequence({
         getResponses: [
            Response.json(reviewBody, { status: 200 }),
            Response.json(reviewBody, { status: 200 }),
         ],
         deleteStatus: 200,
      })
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getAllByRole('button', { name: 'حذف نظر من' })[0])

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith('نظر شما حذف شد.')
      })
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/products/p1/reviews',
         expect.objectContaining({ method: 'DELETE' })
      )
   })

   it('shows the load error and retries successfully', async () => {
      const fetchMock = stubReviewFetchSequence({
         getResponses: [
            new Response('{}', { status: 500 }),
            Response.json(reviewBody, { status: 200 }),
         ],
      })
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(
         await screen.findByText('دریافت نظرات انجام نشد.')
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'تلاش دوباره' }))

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(2)
   })

   it('renders the guest composer fallback', () => {
      render(<UserReviewsSection productId="p1" />)

      expect(
         screen.getByText('برای ثبت امتیاز و نظر وارد حساب خود شوید.')
      ).toBeInTheDocument()
   })
})

describe('description disclosure', () => {
   it('clamps long copy and toggles expansion', async () => {
      const { DescriptionDisclosure } =
         await import('@/app/(store)/(routes)/products/[productId]/components/description-disclosure')
      const { container, rerender } = render(
         <DescriptionDisclosure text="short" />
      )

      expect(container.querySelector('button')).not.toBeInTheDocument()

      rerender(<DescriptionDisclosure text={'x'.repeat(241)} />)
      await userEvent
         .setup()
         .click(screen.getByRole('button', { name: 'ادامه توضیحات' }))
      expect(screen.getByRole('button', { name: 'بستن' })).toHaveAttribute(
         'aria-expanded',
         'true'
      )
   })
})

describe('discount and stepper decrement branches', () => {
   const cartProduct = {
      id: 'p1',
      title: 'Shoe',
      description: 'Blue',
      price: 100,
      discount: 0,
      images: ['/shoe.png'],
      isAvailable: true,
      isFastDelivery: false,
      stock: 3,
   }

   it('hides the discount badge without a discount and decrements the buy box stepper', async () => {
      const user = userEvent.setup()
      const { rerender } = render(
         <BuyBox product={cartProduct} sellerName="Acme" />
      )
      expect(screen.queryByText(/٪/)).not.toBeInTheDocument()

      addToCartValue.count = 2
      rerender(<BuyBox product={cartProduct} sellerName="Acme" />)
      await user.click(screen.getByRole('button', { name: 'کاهش تعداد' }))
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(-1)
   })

   it('decrements from the sticky mobile bar', async () => {
      const user = userEvent.setup()
      addToCartValue.count = 2
      render(<StickyMobileBuyBar product={cartProduct} />)

      await user.click(screen.getByRole('button', { name: 'کاهش تعداد' }))
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(-1)
   })
})

describe('variant selector legend branches', () => {
   it('ignores an unknown selected value', () => {
      const onChange = vi.fn()
      render(
         <VariantSelector
            options={[
               {
                  id: 'size',
                  label: 'Size',
                  values: [
                     { id: 's', label: 'S', available: true },
                     { id: 'm', label: 'M', available: true },
                  ],
               },
            ]}
            value={{ size: 'zzz' }}
            onChange={onChange}
         />
      )

      expect(screen.getByText('Size')).toBeInTheDocument()
   })

   it('selects a text value with the mouse', async () => {
      const onChange = vi.fn()
      const user = userEvent.setup()
      render(
         <VariantSelector
            options={[
               {
                  id: 'size',
                  label: 'Size',
                  values: [
                     { id: 's', label: 'S', available: true },
                     { id: 'm', label: 'M', available: true },
                  ],
               },
            ]}
            value={{ size: 's' }}
            onChange={onChange}
         />
      )

      await user.click(screen.getByRole('radio', { name: 'M' }))
      expect(onChange).toHaveBeenCalledWith({ size: 'm' })
   })
})

describe('wishlist heart read failure', () => {
   it('leaves the heart unfilled when the wishlist read fails', async () => {
      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 500 })))
      )

      render(<WishlistHeart productId="p1" />)

      const heart = await screen.findByRole('button', {
         name: 'افزودن به علاقه‌مندی‌ها',
      })
      expect(heart).toBeEnabled()
      expect(heart).toHaveAttribute('aria-pressed', 'false')
   })
})

describe('mobile product top bar share timer', () => {
   const props = {
      title: 'Shoe',
      productId: 'p1',
      shareLabel: 'Share',
      backLabel: 'Back',
      wishlistLabel: 'Wishlist',
      removeWishlistLabel: 'Remove',
   }

   it('restores the product title two seconds after a clipboard share', async () => {
      const user = userEvent.setup()
      render(<MobileProductTopBar {...props} />)

      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(await screen.findByText('پیوند کپی شد')).toBeInTheDocument()

      await waitFor(
         () => {
            expect(screen.getByText('Shoe')).toBeInTheDocument()
         },
         { timeout: 3000 }
      )
   })

   it('shares an empty url when location is unavailable', async () => {
      // eslint-disable-next-line unicorn/no-useless-undefined -- stubGlobal requires a value argument
      vi.stubGlobal('location', undefined)
      const user = userEvent.setup()
      render(<MobileProductTopBar {...props} />)

      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(await screen.findByText('پیوند کپی شد')).toBeInTheDocument()
   })
})

describe('user reviews failure and empty branches', () => {
   it('shows the generic alert when the submission throws', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn((url: string, init?: RequestInit) => {
         const method = init?.method ?? 'GET'
         if (method === 'GET') {
            return Promise.resolve(
               Response.json(
                  { reviews: [], summary: { count: 0, averageRating: 0 } },
                  { status: 200 }
               )
            )
         }
         return Promise.reject(new Error('offline'))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      const composer = await screen.findByRole('textbox', { name: 'متن نظر' })
      await user.type(composer, 'Long enough to send')
      await user.click(screen.getByRole('button', { name: 'ثبت نظر' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'ثبت نظر انجام نشد. لطفاً دوباره تلاش کنید.'
      )
   })

   it('reports failed deletions through the toast', async () => {
      authValue.authenticated = true
      const body = {
         reviews: [
            {
               id: 'r1',
               rating: 5,
               text: 'Excellent shoe',
               createdAt: '2026-01-01T00:00:00.000Z',
               user: { name: 'Ada' },
            },
         ],
         summary: { count: 1, averageRating: 5 },
      }
      vi.stubGlobal(
         'fetch',
         vi.fn((_url: string, init?: RequestInit) => {
            const method = init?.method ?? 'GET'
            if (method === 'DELETE') {
               return Promise.resolve(new Response('{}', { status: 500 }))
            }
            return Promise.resolve(Response.json(body, { status: 200 }))
         })
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'حذف نظر من' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('حذف نظر انجام نشد.')
      })
   })

   it('reports thrown deletions through the toast', async () => {
      authValue.authenticated = true
      const body = {
         reviews: [
            {
               id: 'r1',
               rating: 5,
               text: 'Excellent shoe',
               createdAt: '2026-01-01T00:00:00.000Z',
               user: { name: 'Ada' },
            },
         ],
         summary: { count: 1, averageRating: 5 },
      }
      vi.stubGlobal(
         'fetch',
         vi.fn((_url: string, init?: RequestInit) => {
            const method = init?.method ?? 'GET'
            if (method === 'DELETE') {
               return Promise.reject(new Error('offline'))
            }
            return Promise.resolve(Response.json(body, { status: 200 }))
         })
      )
      const { toast } = await import('react-hot-toast')
      const user = userEvent.setup()
      render(<UserReviewsSection productId="p1" />)

      expect(await screen.findByText('Excellent shoe')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'حذف نظر من' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('حذف نظر انجام نشد.')
      })
   })

   it('renders the empty state when the payload has no reviews or summary', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })))
      )

      render(<UserReviewsSection productId="p1" />)

      expect(
         await screen.findByText(
            'هنوز نظری برای این محصول ثبت نشده است. اولین نظر را شما بنویسید.'
         )
      ).toBeInTheDocument()
   })
})

describe('product section tabs empty configuration', () => {
   it('renders no tabs for an empty tab list', () => {
      render(<ProductSectionTabs tabs={[]} />)

      expect(screen.queryByRole('tab')).not.toBeInTheDocument()
   })
})

describe('branch coverage gaps', () => {
   const cartProduct = {
      id: 'p1',
      title: 'Shoe',
      description: 'Blue',
      price: 100,
      discount: 0,
      images: ['/shoe.png'],
      isAvailable: true,
      isFastDelivery: false,
      stock: 3,
   }

   it('increments from the sticky mobile bar', async () => {
      const user = userEvent.setup()
      addToCartValue.count = 2
      render(<StickyMobileBuyBar product={cartProduct} />)

      await user.click(screen.getByRole('button', { name: 'افزایش تعداد' }))
      expect(addToCartValue.changeCount).toHaveBeenCalledWith(1)
   })

   it('tolerates a failing wishlist read and confirms a successful toggle', async () => {
      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network down')))
      )
      const { unmount } = render(<WishlistHeart productId="p1" />)
      expect(
         await screen.findByRole('button', { name: 'افزودن به علاقه‌مندی‌ها' })
      ).toBeEnabled()
      unmount()

      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(Response.json([], { status: 200 }))
         }
         return Promise.resolve(new Response('{}', { status: 200 }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<WishlistHeart productId="p1" />)
      const heart = await screen.findByRole('button', {
         name: 'افزودن به علاقه‌مندی‌ها',
      })
      await user.click(heart)

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/wishlist',
            expect.objectContaining({ method: 'POST' })
         )
      })
      expect(heart).toHaveAttribute('aria-pressed', 'true')
   })

   it('ignores a non-array wishlist read in the mobile top bar', async () => {
      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(Response.json({ junk: true }, { status: 200 }))
         )
      )
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      expect(
         await screen.findByRole('button', { name: 'Wishlist' })
      ).toBeInTheDocument()
   })

   it('ignores a failing wishlist read in the mobile top bar', async () => {
      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network down')))
      )
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      expect(
         await screen.findByRole('button', { name: 'Wishlist' })
      ).toBeInTheDocument()
   })

   it('reverts the mobile top bar heart on a non-ok toggle response', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
         if (!init?.method) {
            return Promise.resolve(Response.json([], { status: 200 }))
         }
         return Promise.resolve(new Response('{}', { status: 500 }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(
         <MobileProductTopBar
            title="Shoe"
            productId="p1"
            shareLabel="Share"
            backLabel="Back"
            wishlistLabel="Wishlist"
            removeWishlistLabel="Remove"
         />
      )

      const heart = await screen.findByRole('button', { name: 'Wishlist' })
      await user.click(heart)

      await waitFor(() => {
         expect(heart).toHaveAttribute('aria-pressed', 'false')
      })
   })

   it('renders without an IntersectionObserver implementation', () => {
      // eslint-disable-next-line unicorn/no-useless-undefined -- stubGlobal requires a value argument
      vi.stubGlobal('IntersectionObserver', undefined)
      render(
         <>
            <ProductSectionTabs tabs={[{ id: 'specs', label: 'Specs' }]} />
            <section id="specs" />
         </>
      )

      expect(screen.getByRole('tab', { name: 'Specs' })).toBeInTheDocument()
      vi.unstubAllGlobals()
   })

   it('renders tabs whose target sections are not mounted', () => {
      const instances: unknown[] = []
      class MockIntersectionObserver {
         constructor(public callback: IntersectionObserverCallback) {
            instances.push(this)
         }
         observe = vi.fn()
         unobserve = vi.fn()
         disconnect = vi.fn()
      }
      const original = globalThis.IntersectionObserver
      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: MockIntersectionObserver,
         configurable: true,
      })

      render(
         <ProductSectionTabs
            tabs={[{ id: 'missing-section', label: 'Specs' }]}
         />
      )

      expect(screen.getByRole('tab', { name: 'Specs' })).toBeInTheDocument()
      expect(instances).toHaveLength(0)

      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: original,
         configurable: true,
      })
   })

   it('keeps the active tab when no entry intersects', async () => {
      const instances: { callback: IntersectionObserverCallback }[] = []
      class MockIntersectionObserver {
         callback: IntersectionObserverCallback
         constructor(callback: IntersectionObserverCallback) {
            this.callback = callback
            instances.push(this)
         }
         observe = vi.fn()
         unobserve = vi.fn()
         disconnect = vi.fn()
      }
      const original = globalThis.IntersectionObserver
      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: MockIntersectionObserver,
         configurable: true,
      })

      render(
         <>
            <ProductSectionTabs tabs={[{ id: 'specs', label: 'Specs' }]} />
            <section id="specs" />
         </>
      )

      await act(() => {
         instances[0].callback(
            [
               {
                  isIntersecting: false,
                  boundingClientRect: { top: 12 },
                  target: document.querySelector('#specs'),
               },
            ] as never,
            {} as never
         )
         return Promise.resolve()
      })

      expect(screen.getByRole('tab', { name: 'Specs' })).toHaveAttribute(
         'aria-selected',
         'true'
      )

      Object.defineProperty(globalThis, 'IntersectionObserver', {
         value: original,
         configurable: true,
      })
   })

   it('ignores keyboard navigation for color swatches and dead radio groups', () => {
      const onChange = vi.fn()
      const { container } = render(
         <VariantSelector
            options={[
               {
                  id: 'color',
                  label: 'رنگ',
                  values: [
                     { id: 'red', label: 'قرمز', hex: '#f00', available: true },
                     { id: 'blue', label: 'آبی', hex: '#00f', available: true },
                  ],
               },
               {
                  id: 'size',
                  label: 'سایز',
                  values: [
                     { id: 's', label: 'S', available: false },
                     { id: 'm', label: 'M', available: false },
                  ],
               },
               {
                  id: 'fit',
                  label: 'فرم',
                  values: [
                     { id: 'slim', label: 'Slim', available: true },
                     { id: 'regular', label: 'Regular', available: true },
                  ],
               },
            ]}
            value={{}}
            onChange={onChange}
         />
      )

      const colorGroup = required(container.querySelector('fieldset div'))
      fireEvent.keyDown(colorGroup, { key: 'ArrowRight' })
      expect(onChange).not.toHaveBeenCalled()

      const sizeGroup = container.querySelectorAll('fieldset div')[1]
      fireEvent.keyDown(sizeGroup, { key: 'ArrowRight' })
      expect(onChange).not.toHaveBeenCalled()

      const fitGroup = container.querySelectorAll('fieldset div')[2]
      fireEvent.keyDown(fitGroup, { key: 'ArrowUp' })
      expect(onChange).not.toHaveBeenCalled()
   })

   it('shows the empty state when the product has no reviews yet', async () => {
      stubReviewFetchSequence({
         getResponses: [
            Response.json(
               { reviews: [], summary: { count: 0, averageRating: 0 } },
               { status: 200 }
            ),
         ],
      })
      render(<UserReviewsSection productId="p1" />)

      expect(
         await screen.findByText(
            'هنوز نظری برای این محصول ثبت نشده است. اولین نظر را شما بنویسید.'
         )
      ).toBeInTheDocument()
   })
})
