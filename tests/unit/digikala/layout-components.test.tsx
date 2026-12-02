import { AddressModal } from '@/components/layout/address-modal'
import { AppInstallBanner } from '@/components/layout/app-install-banner'
import { AuthButton } from '@/components/layout/auth-button'
import { BackToTopButton } from '@/components/layout/back-to-top-button'
import { CartButton } from '@/components/layout/cart-button'
import { CategoryMegaMenu } from '@/components/layout/category-mega-menu'
import { LocationSelector } from '@/components/layout/location-selector'
import { Logo } from '@/components/layout/logo'
import { MiniCart } from '@/components/layout/mini-cart'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import { MobileCategoryDrawer } from '@/components/layout/mobile-category-drawer'
import { NewsletterForm } from '@/components/layout/newsletter-form'
import { PromoTopBanner } from '@/components/layout/promo-top-banner'
import { SearchBar } from '@/components/layout/search-bar'
import { SearchSuggestions } from '@/components/layout/search-suggestions'
import { CityProvider } from '@/state/City'
import { MobileMenuProvider, useMobileMenu } from '@/state/MobileMenu'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import userEvent from '@testing-library/user-event'

import { routerMock, usePathname } from '../support/navigation'
import { stubLocation } from '../support/location'
import type { MiniCartData } from '@/types/cart'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const authValue = { authenticated: false }
vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => authValue,
}))

const cartValue = {
   cart: {
      items: [
         {
            productId: 'p1',
            count: 2,
            product: {
               id: 'p1',
               title: 'Shoe',
               price: 100,
               discount: 20,
               images: ['/shoe.png'],
            },
         },
      ],
   } as never,
   dispatchCart: vi.fn(),
}
vi.mock('@/state/Cart', () => ({
   useCartContext: () => cartValue,
   CartContextProvider: ({ children }: { children?: React.ReactNode }) => children,
}))

beforeEach(() => {
   authValue.authenticated = false
   cartValue.cart = {
      items: [
         {
            productId: 'p1',
            count: 2,
            product: {
               id: 'p1',
               title: 'Shoe',
               price: 100,
               discount: 20,
               images: ['/shoe.png'],
            },
         },
      ],
   } as never
   cartValue.dispatchCart.mockClear()
   vi.unstubAllGlobals()
   vi.useRealTimers()
   ;(usePathname as ReturnType<typeof vi.fn>).mockReturnValue('/')
   routerMock.push.mockClear()
   routerMock.back.mockClear()
})

function OpenDrawer() {
   const { open } = useMobileMenu()

   return (
      <button type="button" onClick={open}>
         open drawer
      </button>
   )
}

const optionId = (index: number) => `option-${index}`

function required<T>(value: T | null): T {
   if (value === null) {
      throw new Error('Expected a required element')
   }
   return value
}

function lastOf<T>(items: T[]): T {
   const item = items.at(-1)
   if (item === undefined) {
      throw new Error('Expected at least one item')
   }
   return item
}

const categories = [
   {
      id: 'c1',
      title: 'Shoes',
      productCount: 12,
      products: [{ id: 'p1', title: 'Shoe' }],
   },
   { id: 'c2', title: 'Bags', productCount: 0, products: [] },
]

describe('search autocomplete', () => {
   it('debounces requests and keyboard-navigates to a product', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const fetchMock = vi.fn(() =>
         Promise.resolve(
            Response.json(
               {
                  products: [
                     { id: 'p1', title: 'Shoe', image: '/shoe.png', brand: 'Acme' },
                  ],
                  suggestions: ['Shoes'],
               },
               { status: 200 }
            )
         )
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sho')
      await act(() => vi.advanceTimersByTimeAsync(350))

      expect(fetchMock).toHaveBeenCalledWith(
         expect.stringContaining('/api/products/suggest?q=sho'),
         expect.any(Object)
      )
      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
      expect(routerMock.push).toHaveBeenCalledWith('/products?q=sho')
   })

   it('clears the query and closes the mobile overlay', async () => {
      const user = userEvent.setup()
      render(<SearchBar />)

      await user.click(screen.getAllByRole('button', { name: 'جستجوی محصولات' })[0])
      const overlay = screen.getByRole('dialog', { name: 'جستجوی محصولات' })
      expect(overlay).toBeInTheDocument()

      const overlayInput = lastOf(screen.getAllByRole('combobox', { name: 'جستجوی محصولات' }))
      await user.type(overlayInput, 'abc')
      const clearButtons = screen.getAllByRole('button', { name: 'پاک کردن جستجو' })
      expect(clearButtons.length).toBeGreaterThan(1)
      await user.click(lastOf(clearButtons))
      expect(screen.queryByRole('button', { name: 'پاک کردن جستجو' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'بستن جستجو' }))
      expect(screen.queryByRole('dialog', { name: 'جستجوی محصولات' })).not.toBeInTheDocument()
   })

   it('shows suggestions, no-results and show-all rows with hover selection', async () => {
      const user = userEvent.setup()
      const onSelectSuggestion = vi.fn()
      const onSelectProduct = vi.fn()
      const onSelectQuery = vi.fn()
      const onHover = vi.fn()
      const { rerender } = render(
         <SearchSuggestions
            query="shoe"
            results={{ products: [{ id: 'p1', title: 'Shoe', image: null, brand: null }], suggestions: ['Shoes'] }}
            loading={false}
            activeIndex={0}
            listboxId="listbox"
            optionId={optionId}
            onSelectProduct={onSelectProduct}
            onSelectQuery={onSelectQuery}
            onSelectSuggestion={onSelectSuggestion}
            onHover={onHover}
            showAllLabel="show all {query}"
            noResultsLabel="nothing"
            suggestionsLabel="suggestions"
            anchored={false}
         />
      )

      await user.hover(screen.getByRole('option', { name: /Shoe/ }))
      await user.click(screen.getByRole('button', { name: 'Shoes' }))
      expect(onHover).toHaveBeenCalledWith(0)
      expect(onSelectSuggestion).toHaveBeenCalledWith('Shoes')

      rerender(
         <SearchSuggestions
            query="zzz"
            results={{ products: [], suggestions: [] }}
            loading={false}
            activeIndex={-1}
            listboxId="listbox"
            optionId={optionId}
            onSelectProduct={onSelectProduct}
            onSelectQuery={onSelectQuery}
            onSelectSuggestion={onSelectSuggestion}
            onHover={onHover}
            showAllLabel="show all {query}"
            noResultsLabel="nothing"
            suggestionsLabel="suggestions"
         />
      )
      expect(screen.getByText('nothing')).toBeInTheDocument()
      expect(screen.getByRole('option', { name: /show all zzz/ })).toHaveAttribute('aria-selected', 'false')
   })
})

describe('desktop navigation and cart', () => {
   it('opens, previews and closes the category mega menu', async () => {
      vi.useFakeTimers()
      render(<CategoryMegaMenu categories={categories} />)

      fireEvent.mouseEnter(screen.getByRole('button', { name: 'دسته‌بندی کالاها' }))
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()
      expect(screen.getByText('Shoe')).toBeInTheDocument()
      fireEvent.mouseEnter(screen.getByRole('option', { name: /Bags/ }))
      expect(screen.getByText('محصولی در این دسته ثبت نشده است.')).toBeInTheDocument()

      fireEvent.pointerDown(document.body)
      expect(screen.queryByRole('region', { name: 'دسته‌بندی کالاها' })).not.toBeInTheDocument()

      fireEvent.mouseEnter(screen.getByRole('button', { name: 'دسته‌بندی کالاها' }))
      await act(() => vi.advanceTimersByTimeAsync(200))
      fireEvent.keyDown(globalThis, { key: 'Escape' })
      expect(screen.queryByRole('region', { name: 'دسته‌بندی کالاها' })).not.toBeInTheDocument()
   })

   it('returns null without categories and exposes an empty preview message', () => {
      const { container } = render(<CategoryMegaMenu categories={[]} />)
      expect(container).toBeEmptyDOMElement()
   })

   it('renders mini cart lines, empty state and popover trigger', () => {
      const data: MiniCartData = {
         lines: [
            {
               productId: 'p1',
               title: 'Shoe',
               image: '/shoe.png',
               unitPrice: 100,
               unitDiscount: 20,
               quantity: 2,
               lineTotal: 160,
               isAvailable: true,
            },
         ],
         itemsCount: 2,
         subtotal: 160,
         discountTotal: 40,
         cartHref: '/cart',
         checkoutHref: undefined,
      }

      render(
         <MiniCart
            data={data}
            freeShippingNote="free"
            viewCartLabel="view"
            checkoutLabel="checkout"
            emptyLabel="empty"
         />
      )
      expect(screen.getAllByRole('link', { name: /Shoe/ })[0]).toHaveAttribute('href', '/products/p1')
      expect(screen.getByRole('link', { name: 'checkout' })).toHaveAttribute('href', '/checkout')

      const { container, rerender } = render(
         <div>
            <CartButton />
         </div>
      )
      const cartTrigger = container.querySelector('a[aria-label^="سبد خرید"]')
      expect(cartTrigger).toHaveAttribute('href', '/cart')
      expect(cartTrigger).toHaveTextContent('۲')
      fireEvent.mouseEnter(required(cartTrigger))
      expect(screen.getAllByText('free').length).toBeGreaterThan(0)
      rerender(<div />)
   })

   it('renders an empty mini cart', () => {
      const data: MiniCartData = {
         lines: [],
         itemsCount: 0,
         subtotal: 0,
         discountTotal: 0,
         cartHref: '/cart',
         checkoutHref: undefined,
      }

      render(
         <MiniCart
            data={data}
            freeShippingNote="free"
            viewCartLabel="view"
            checkoutLabel="checkout"
            emptyLabel="nothing in cart"
         />
      )

      expect(screen.getByText('nothing in cart')).toBeInTheDocument()
   })

   it('renders logo with and without the wordmark', () => {
      const { rerender } = render(<Logo />)
      expect(screen.getByRole('link', { name: 'آوالونا شاپ' })).toBeInTheDocument()
      rerender(<Logo showText={false} />)
      expect(screen.queryByText('آوالونا شاپ')).not.toBeInTheDocument()
   })
})

describe('mobile navigation chrome', () => {
   it('renders the bottom nav and hides it on product pages', async () => {
      const user = userEvent.setup()
      const { rerender } = render(
         <MobileMenuProvider>
            <MobileBottomNav />
         </MobileMenuProvider>
      )

      expect(screen.getByRole('navigation', { name: 'نوار پایین سایت' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'سبد خرید' })).toHaveAttribute('href', '/cart')
      await user.click(screen.getByRole('button', { name: 'دسته‌بندی' }))

      ;(usePathname as ReturnType<typeof vi.fn>).mockReturnValue('/products/p1')
      rerender(
         <MobileMenuProvider>
            <MobileBottomNav />
         </MobileMenuProvider>
      )
      expect(screen.queryByRole('navigation', { name: 'نوار پایین سایت' })).not.toBeInTheDocument()
   })

   it('lists categories and pages in the mobile category drawer', async () => {
      const user = userEvent.setup()
      render(
         <MobileMenuProvider>
            <OpenDrawer />
            <MobileCategoryDrawer categories={categories} />
         </MobileMenuProvider>
      )

      await user.click(screen.getByRole('button', { name: 'open drawer' }))
      expect(screen.getByRole('navigation', { name: 'منو' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Shoes/ })).toHaveAttribute(
         'href',
         `/products?category=${encodeURIComponent('Shoes')}`
      )
      expect(screen.getByRole('link', { name: 'تماس با ما' })).toBeInTheDocument()
   })
})

describe('promo affordances', () => {
   it('dismisses the crimson announcement bar for the session', async () => {
      const user = userEvent.setup()
      const { unmount } = render(<PromoTopBanner />)

      await user.click(screen.getByRole('button', { name: 'بستن نوار اطلاع‌رسانی' }))
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
      expect(sessionStorage.getItem('avaluashop:promo-top-dismissed')).toBe('1')
      unmount()
      render(<PromoTopBanner />)
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
   })

   it('keeps showing the announcement bar when session storage is blocked', async () => {
      const getItem = vi
         .spyOn(Storage.prototype, 'getItem')
         .mockImplementation(() => {
            throw new Error('blocked')
         })
      const setItem = vi
         .spyOn(Storage.prototype, 'setItem')
         .mockImplementation(() => {
            throw new Error('quota')
         })

      render(<PromoTopBanner />)
      expect(screen.getByRole('region')).toBeInTheDocument()
      await userEvent.setup().click(screen.getByRole('button', { name: 'بستن نوار اطلاع‌رسانی' }))
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
      getItem.mockRestore()
      setItem.mockRestore()
   })

   it('dismisses the app install bar and hides it on reload', async () => {
      const user = userEvent.setup()
      const { unmount } = render(<AppInstallBanner />)

      expect(screen.getByRole('link', { name: 'نصب اپ' })).toHaveAttribute('href', '/install')
      await user.click(screen.getByRole('button', { name: 'بستن پیشنهاد نصب' }))
      expect(sessionStorage.getItem('avaluashop:app-install-dismissed')).toBe('1')
      unmount()
      render(<AppInstallBanner />)
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
   })

   it('keeps the app install bar visible when session storage is blocked', () => {
      const getItem = vi
         .spyOn(Storage.prototype, 'getItem')
         .mockImplementation(() => {
            throw new Error('blocked')
         })

      render(<AppInstallBanner />)
      expect(screen.getByRole('region')).toBeInTheDocument()
      getItem.mockRestore()
   })

   it('shows a back-to-top button after scrolling and calls scrollTo', async () => {
      const scrollTo = vi.fn()
      Object.defineProperty(globalThis, 'scrollY', { value: 800, configurable: true })
      Object.defineProperty(globalThis, 'scrollTo', { value: scrollTo, configurable: true })

      render(<BackToTopButton />)

      await userEvent.setup().click(screen.getByRole('button', { name: 'بازگشت به ابتدای صفحه' }))
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
   })
})

describe('address selection and newsletter', () => {
   it('selects a city and closes the address modal', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(
         <CityProvider>
            <AddressModal isOpen onClose={onClose} />
         </CityProvider>
      )

      await user.type(screen.getByRole('textbox', { name: 'نام شهر را جستجو کنید…' }), 'کرج')
      await user.click(screen.getByRole('option', { name: /کرج/ }))

      expect(localStorage.getItem('avaluashop:city')).toBe('کرج')
      expect(onClose).toHaveBeenCalled()
   })

   it('filters the city list to no matches', async () => {
      const user = userEvent.setup()
      render(
         <CityProvider>
            <AddressModal isOpen onClose={vi.fn()} />
         </CityProvider>
      )

      await user.type(screen.getByRole('textbox', { name: 'نام شهر را جستجو کنید…' }), 'زبلستان')
      expect(screen.getByText('شهری با این نام در فهرست ما نیست.')).toBeInTheDocument()
   })

   it('opens the address modal from the location selector', async () => {
      const user = userEvent.setup()
      render(
         <CityProvider>
            <LocationSelector />
         </CityProvider>
      )

      await user.click(screen.getByRole('button', { name: /ارسال به تهران/ }))
      expect(screen.getByRole('dialog', { name: 'انتخاب شهر' })).toBeInTheDocument()
   })

   it('lets guests subscribe by routing to login and members subscribe in place', async () => {
      const user = userEvent.setup()
      const first = render(<NewsletterForm />)

      await user.click(screen.getByRole('button', { name: 'ورود و عضویت' }))
      expect(routerMock.push).toHaveBeenCalledWith('/login')
      first.unmount()

      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })))
      )
      render(<NewsletterForm />)
      await user.click(screen.getByRole('button', { name: 'عضویت در خبرنامه' }))
      expect(await screen.findByRole('status')).toHaveTextContent('عضویت شما در خبرنامه ثبت شد.')
   })

   it('reports failed newsletter subscriptions', async () => {
      authValue.authenticated = true
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(new Response('{}', { status: 500 })))
      )
      const user = userEvent.setup()
      const { rerender } = render(<NewsletterForm />)
      await user.click(screen.getByRole('button', { name: 'عضویت در خبرنامه' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('عضویت انجام نشد. لطفاً دوباره تلاش کنید.')

      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network')))
      )
      rerender(<NewsletterForm />)
      await user.click(screen.getByRole('button', { name: 'عضویت در خبرنامه' }))
      expect(await screen.findByRole('alert')).toBeInTheDocument()
   })
})

describe('account and authentication affordances', () => {
   it('renders the guest login link', () => {
      render(<AuthButton />)

      expect(screen.getByRole('link', { name: 'ورود / ثبت‌نام' })).toHaveAttribute('href', '/login')
   })

   it('renders the member account menu and signs out on success', async () => {
      authValue.authenticated = true
      const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })))
      vi.stubGlobal('fetch', fetchMock)
      const reload = vi.fn()
      stubLocation({ reload })
      const user = userEvent.setup()
      render(<AuthButton />)

      await user.click(screen.getByRole('button', { name: 'حساب من' }))
      expect(screen.getByRole('menuitem', { name: 'سفارش‌های من' })).toBeInTheDocument()
      await user.click(screen.getByRole('menuitem', { name: 'خروج از حساب' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/auth/logout',
            expect.objectContaining({ method: 'POST' })
         )
      })
      expect(reload).toHaveBeenCalled()
   })

   it('does not reload on failed logout requests and logs thrown failures', async () => {
      authValue.authenticated = true
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* the menu logs and keeps the visitor signed in */
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network down')))
      )
      const reload = vi.fn()
      stubLocation({ reload })
      const user = userEvent.setup()
      render(<AuthButton />)

      await user.click(screen.getByRole('button', { name: 'حساب من' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج از حساب' }))

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      expect(reload).not.toHaveBeenCalled()
   })
})


const suggestPayload = {
   products: [
      { id: 'p1', title: 'Shoe', image: '/shoe.png', brand: 'Acme' },
   ],
   suggestions: ['shoelace'],
}

function stubSuggest(body: unknown, status = 200) {
   vi.stubGlobal(
      'fetch',
      vi.fn(() =>
         Promise.resolve(
            new Response(typeof body === 'string' ? body : JSON.stringify(body), {
               status,
               headers: { 'Content-Type': 'application/json' },
            })
         )
      )
   )
}

describe('search bar keyboard and failure paths', () => {
   it('navigates to the highlighted product on Enter', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /Shoe/ })
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')

      expect(routerMock.push).toHaveBeenCalledWith('/products/p1')
   })

   it('navigates to the show-all row on Enter when it is highlighted', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /Shoe/ })
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')

      expect(routerMock.push).toHaveBeenCalledWith(
         `/products?q=${encodeURIComponent('sh')}`
      )
   })

   it('navigates to search on Enter without a highlighted row', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /Shoe/ })
      await user.keyboard('{Enter}')

      expect(routerMock.push).toHaveBeenCalledWith(
         `/products?q=${encodeURIComponent('sh')}`
      )
   })

   it('closes the listbox and blurs the input on Escape', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /Shoe/ })
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('option', { name: /Shoe/ })).not.toBeInTheDocument()
   })

   it('shows the empty state when the suggest endpoint answers with a failure', async () => {
      stubSuggest('{}', 500)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      expect(
         await screen.findByText('نتیجه‌ای برای این جستجو پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('coerces malformed suggest payloads into empty results', async () => {
      stubSuggest({ products: 'junk', suggestions: 42 })
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      expect(
         await screen.findByText('نتیجه‌ای برای این جستجو پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('ignores aborted requests and falls back to empty results on network errors', async () => {
      const abortingFetch = vi.fn(() =>
         Promise.reject(new DOMException('cancelled', 'AbortError'))
      )
      vi.stubGlobal('fetch', abortingFetch)
      const user = userEvent.setup()
      const { unmount } = render(<SearchBar />)
      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      /* Wait for the debounced fetch so the AbortError branch actually runs. */
      await waitFor(() => {
         expect(abortingFetch).toHaveBeenCalled()
      })
      await act(async () => {
         await Promise.resolve()
      })

      unmount()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new TypeError('network down')))
      )
      render(<SearchBar />)
      const input2 = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input2, 'sh')
      expect(
         await screen.findByText('نتیجه‌ای برای این جستجو پیدا نشد.')
      ).toBeInTheDocument()
   })

   it('applies a clicked suggestion to the desktop input', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /Shoe/ })
      await user.click(screen.getByRole('button', { name: 'shoelace' }))

      expect(input).toHaveValue('shoelace')
   })

   it('selects a product with the mouse down on its option', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      const option = await screen.findByRole('option', { name: /Shoe/ })
      fireEvent.mouseDown(option)
      expect(routerMock.push).toHaveBeenCalledWith('/products/p1')
   })

   it('highlights the show-all row on hover and selects it on mouse down', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      const showAll = await screen.findByRole('option', { name: /مشاهده همه/ })
      fireEvent.mouseEnter(showAll)
      expect(showAll).toHaveAttribute('aria-selected', 'true')

      fireEvent.mouseDown(showAll)
      expect(routerMock.push).toHaveBeenCalledWith(
         `/products?q=${encodeURIComponent('sh')}`
      )
   })

   it('links the overlay combobox to its active option and applies overlay suggestions', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      await user.click(screen.getAllByRole('button', { name: 'جستجوی محصولات' })[0])
      const overlayInput = lastOf(screen.getAllByRole('combobox', { name: 'جستجوی محصولات' }))
      await user.type(overlayInput, 'sh')
      await screen.findAllByRole('option', { name: /Shoe/ })
      await user.keyboard('{ArrowDown}')

      expect(overlayInput.getAttribute('aria-activedescendant')).toContain(
         'overlay-option-0'
      )

      await user.click(lastOf(screen.getAllByRole('button', { name: 'shoelace' })))
      expect(overlayInput).toHaveValue('shoelace')
   })
})

describe('layout chrome coverage gaps', () => {
   it('closes the mini cart shortly after the pointer leaves', () => {
      vi.useFakeTimers()
      const { container } = render(<CartButton />)
      const wrapper = required(container.firstElementChild)

      fireEvent.mouseEnter(wrapper)
      expect(container.querySelector('a[href="/checkout"]')).not.toBeNull()

      fireEvent.mouseLeave(wrapper)
      act(() => {
         vi.advanceTimersByTime(200)
      })
      expect(container.querySelector('a[href="/checkout"]')).toBeNull()
      vi.useRealTimers()
   })

   it('closes the mega menu shortly after the pointer leaves and toggles on click', () => {
      vi.useFakeTimers()
      const { container } = render(<CategoryMegaMenu categories={categories} />)
      const trigger = screen.getByRole('button', { name: 'دسته‌بندی کالاها' })

      fireEvent.mouseEnter(required(container.firstElementChild))
      act(() => {
         vi.advanceTimersByTime(200)
      })
      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()

      fireEvent.mouseLeave(required(container.firstElementChild))
      act(() => {
         vi.advanceTimersByTime(200)
      })
      expect(screen.queryByRole('region', { name: 'دسته‌بندی کالاها' })).not.toBeInTheDocument()

      fireEvent.click(trigger)
      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()
      fireEvent.click(trigger)
      expect(screen.queryByRole('region', { name: 'دسته‌بندی کالاها' })).not.toBeInTheDocument()
      vi.useRealTimers()
   })

   it('falls back to the first category when the active id is not in the new list', async () => {
      vi.useFakeTimers()
      const { rerender } = render(<CategoryMegaMenu categories={categories} />)

      fireEvent.mouseEnter(screen.getByRole('button', { name: 'دسته‌بندی کالاها' }))
      await act(() => vi.advanceTimersByTimeAsync(200))
      fireEvent.mouseEnter(screen.getByRole('option', { name: /Bags/ }))
      expect(screen.getByRole('option', { name: /Bags/ })).toHaveAttribute(
         'aria-selected',
         'true'
      )

      rerender(
         <CategoryMegaMenu
            categories={[
               { id: 'fresh', title: 'Fresh', productCount: 1, products: [] },
            ]}
         />
      )

      expect(screen.getByRole('option', { name: /Fresh/ })).toHaveAttribute(
         'aria-selected',
         'true'
      )
      vi.useRealTimers()
   })

   it('closes the address modal from the location selector', async () => {
      const user = userEvent.setup()
      render(
         <CityProvider>
            <LocationSelector />
         </CityProvider>
      )

      await user.click(screen.getByRole('button', { name: /ارسال به تهران/ }))
      expect(screen.getByRole('dialog', { name: 'انتخاب شهر' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'بستن' }))
      expect(screen.queryByRole('dialog', { name: 'انتخاب شهر' })).not.toBeInTheDocument()
   })
})

describe('mobile bottom navigation coverage gaps', () => {
   afterEach(() => {
      ;(usePathname as ReturnType<typeof vi.fn>).mockReturnValue('/')
   })

   it('marks the current section with aria-current on cart and profile paths', () => {
      const mocked = usePathname as ReturnType<typeof vi.fn>

      mocked.mockReturnValue('/cart')
      const { rerender } = render(
         <MobileMenuProvider>
            <MobileBottomNav />
         </MobileMenuProvider>
      )
      expect(screen.getByRole('link', { name: 'سبد خرید' })).toHaveAttribute(
         'aria-current',
         'page'
      )

      mocked.mockReturnValue('/profile/orders')
      rerender(
         <MobileMenuProvider>
            <MobileBottomNav />
         </MobileMenuProvider>
      )
      expect(screen.getByRole('link', { name: 'حساب من' })).toHaveAttribute(
         'aria-current',
         'page'
      )
   })

   it('renders with a null pathname and an empty member cart', () => {
      const mocked = usePathname as ReturnType<typeof vi.fn>

      mocked.mockReturnValue(null)
      cartValue.cart = null as never
      const { container } = render(
         <MobileMenuProvider>
            <MobileBottomNav />
         </MobileMenuProvider>
      )

      expect(screen.getByRole('navigation', { name: 'نوار پایین سایت' })).toBeInTheDocument()
      expect(container.querySelector('.bg-digikala')).toBeNull()
   })
})

const line = (id: string, quantity: number, image: string) => ({
   productId: id,
   title: `Line ${id}`,
   image,
   unitPrice: 100,
   unitDiscount: 0,
   quantity,
   lineTotal: 100 * quantity,
   isAvailable: true,
})

describe('mini cart rendering gaps', () => {
   it('renders imageless lines and the overflow note for long carts', () => {
      const data: MiniCartData = {
         lines: [
            line('1', 1, ''),
            line('2', 1, '/2.png'),
            line('3', 1, '/3.png'),
            line('4', 1, '/4.png'),
         ],
         itemsCount: 4,
         subtotal: 400,
         discountTotal: 0,
         cartHref: '/cart',
         checkoutHref: undefined,
      }

      render(
         <MiniCart
            data={data}
            freeShippingNote="note"
            viewCartLabel="view"
            checkoutLabel="checkout"
            emptyLabel="empty"
         />
      )

      expect(screen.getByText(/کالا/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Line 1/ })).toHaveAttribute(
         'href',
         '/products/1'
      )
   })
})

describe('auth button failure status gap', () => {
   it('does not reload when the logout request resolves with a failure status', async () => {
      authValue.authenticated = true
      const reload = vi.fn()
      stubLocation({ reload })
      const fetchMock = vi.fn(() =>
         Promise.resolve(new Response('{}', { status: 500 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<AuthButton />)

      await user.click(screen.getByRole('button', { name: 'حساب من' }))
      await user.click(screen.getByRole('menuitem', { name: 'خروج از حساب' }))

      await waitFor(() => {
         expect(fetchMock).toHaveBeenCalledWith(
            '/api/auth/logout',
            expect.objectContaining({ method: 'POST' })
         )
      })
      expect(reload).not.toHaveBeenCalled()
   })

   it('wraps around with ArrowUp in both directions', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.type(input, 'sh')
      await screen.findByRole('option', { name: /مشاهده همه/ })
      const shoe = screen.getByRole('option', { name: /Shoe/ })
      const showAll = screen.getByRole('option', { name: /مشاهده همه/ })

      /* From «no selection», ArrowUp lands on the first row. */
      await user.keyboard('{ArrowUp}')
      expect(shoe).toHaveAttribute('aria-selected', 'true')

      /* ArrowUp wraps from the first row onto the last («show all»). */
      await user.keyboard('{ArrowUp}')
      expect(showAll).toHaveAttribute('aria-selected', 'true')

      /* And wraps back onto the first row. */
      await user.keyboard('{ArrowUp}')
      expect(shoe).toHaveAttribute('aria-selected', 'true')
   })

   it('ignores Enter on a blank query', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      const input = screen.getAllByRole('combobox', { name: 'جستجوی محصولات' })[0]
      await user.click(input)
      await user.keyboard('{Enter}')

      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('selects the overlay show-all row with the mouse', async () => {
      stubSuggest(suggestPayload)
      const user = userEvent.setup()
      render(<SearchBar />)

      await user.click(screen.getAllByRole('button', { name: 'جستجوی محصولات' })[0])
      const overlayInput = lastOf(screen.getAllByRole('combobox', { name: 'جستجوی محصولات' }))
      await user.type(overlayInput, 'sh')
      await screen.findAllByRole('option', { name: /مشاهده همه/ })
      const overlayShowAll = lastOf(screen.getAllByRole('option', { name: /مشاهده همه/ }))
      fireEvent.mouseDown(overlayShowAll)

      expect(routerMock.push).toHaveBeenCalledWith(
         `/products?q=${encodeURIComponent('sh')}`
      )
   })

   it('keeps the mega menu open on inside pointer down and non-Escape keys', () => {
      vi.useFakeTimers()
      const { container } = render(<CategoryMegaMenu categories={categories} />)

      fireEvent.click(screen.getByRole('button', { name: 'دسته‌بندی کالاها' }))
      const panel = required(container.querySelector('#category-mega-panel'))
      act(() => {
         fireEvent.pointerDown(panel)
      })
      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()

      act(() => {
         globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      })
      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()

      act(() => {
         globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      })
      expect(
         screen.queryByRole('region', { name: 'دسته‌بندی کالاها' })
      ).not.toBeInTheDocument()
      vi.useRealTimers()
   })

   it('reopens the mega menu on hover while a close timer is pending', () => {
      vi.useFakeTimers()
      const { container } = render(<CategoryMegaMenu categories={categories} />)
      const root = required(container.firstElementChild)

      fireEvent.mouseLeave(root)
      act(() => {
         vi.advanceTimersByTime(50)
      })
      fireEvent.mouseEnter(root)
      act(() => {
         vi.advanceTimersByTime(200)
      })

      expect(screen.getByRole('region', { name: 'دسته‌بندی کالاها' })).toBeInTheDocument()
      vi.useRealTimers()
   })

   it('tolerates repeated pointer leaves on a closed mega menu', () => {
      vi.useFakeTimers()
      const { container } = render(<CategoryMegaMenu categories={categories} />)
      const root = required(container.firstElementChild)

      fireEvent.mouseLeave(root)
      fireEvent.mouseLeave(root)

      expect(screen.queryByRole('region')).not.toBeInTheDocument()
      vi.useRealTimers()
   })

   it('activates the previewed category on focus', async () => {
      const user = userEvent.setup()
      render(<CategoryMegaMenu categories={categories} />)

      await user.click(screen.getByRole('button', { name: 'دسته‌بندی کالاها' }))
      fireEvent.focus(screen.getByRole('option', { name: /Bags/ }))

      expect(screen.getByRole('heading', { name: 'Bags' })).toBeInTheDocument()
   })

   it('falls back to a zero count when the cart is not ready', () => {
      cartValue.cart = null as never
      const { container } = render(<CartButton />)

      expect(container.querySelector('a[href="/cart"]')).toHaveAttribute(
         'aria-label',
         'سبد خرید، 0 کالا'
      )
   })

   it('cancels the pending mini cart close when the pointer re-enters', () => {
      vi.useFakeTimers()
      const { container } = render(<CartButton />)
      const root = required(container.firstElementChild)

      fireEvent.mouseEnter(root)
      fireEvent.mouseLeave(root)
      fireEvent.mouseEnter(root)
      act(() => {
         vi.advanceTimersByTime(200)
      })

      expect(container.querySelector('a[href="/checkout"]')).not.toBeNull()
      vi.useRealTimers()
   })

   it('tolerates repeated pointer leaves on the mini cart', () => {
      vi.useFakeTimers()
      const { container } = render(<CartButton />)
      const root = required(container.firstElementChild)

      fireEvent.mouseEnter(root)
      fireEvent.mouseLeave(root)
      fireEvent.mouseLeave(root)
      act(() => {
         vi.advanceTimersByTime(200)
      })

      expect(container.querySelector('a[href="/checkout"]')).toBeNull()
      vi.useRealTimers()
   })
})
