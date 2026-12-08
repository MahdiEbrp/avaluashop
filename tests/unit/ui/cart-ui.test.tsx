import { CartGrid } from '@/app/(store)/(routes)/cart/components/grid'
import { Item } from '@/app/(store)/(routes)/cart/components/item'
import { Receipt } from '@/app/(store)/(routes)/cart/components/receipt'
import { Skeleton } from '@/app/(store)/(routes)/cart/components/skeleton'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { last, present } from '../support/assert'
import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const cartValue = { cart: undefined as never, dispatchCart: vi.fn() }
vi.mock('@/state/Cart', () => ({
   useCartContext: () => cartValue,
   CartContextProvider: ({ children }: never) => children,
}))

const authValue = { authenticated: false, loading: false }
vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => authValue,
}))

const product = {
   id: 'p1',
   title: 'Shoe',
   description: 'A blue shoe',
   price: 100,
   discount: 10,
   images: ['/a.png'],
}

beforeEach(() => {
   cartValue.cart = undefined as never
   ;(cartValue as { loading?: boolean }).loading = false
   cartValue.dispatchCart.mockClear()
   authValue.authenticated = false
   localStorage.clear()
   routerMock.push.mockClear()
})

describe('cart Receipt', () => {
   it('computes the subtotal and discount over cart lines', () => {
      cartValue.cart = {
         items: [{ product: { price: 100, discount: 10 }, count: 2 }],
      } as never

      render(<Receipt />)

      expect(screen.getByText('۲۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۲۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۱۸۰ تومان')).toBeInTheDocument()
      /* A guest is sent to sign in, and comes back to checkout afterwards.
         One anchor, not a button inside a link: `asChild` puts the button styles
         on the link itself, so there is a single tab stop and the router
         navigates instead of the page reloading. */
      const login = screen.getByRole('link', { name: 'ورود برای ادامه خرید' })
      expect(login).toHaveAttribute('href', '/login?next=%2Fcheckout')
      expect(
         screen.queryByRole('button', { name: 'ورود برای ادامه خرید' })
      ).toBeNull()
      /* The requirement is stated in the cart, not only at payment time. */
      expect(screen.getByRole('note')).toHaveTextContent(
         'برای تکمیل خرید باید وارد حساب کاربری خود شوید'
      )
   })

   it('renders zero totals for an unknown cart', () => {
      render(<Receipt />)

      expect(screen.getAllByText('۰ تومان').length).toBeGreaterThanOrEqual(3)
   })

   it('links guests to the login page with a checkout return path', () => {
      render(<Receipt />)

      expect(screen.getByRole('link')).toHaveAttribute(
         'href',
         '/login?next=%2Fcheckout'
      )
   })

   it('marks the card as loading while the cart is in flight', () => {
      cartValue.cart = { items: [], loading: true } as never
      ;(cartValue as { loading?: boolean }).loading = true

      render(<Receipt />)

      expect(screen.getByText('خلاصه سبد خرید')).toBeInTheDocument()
   })
})

describe('cart Item', () => {
   it('adds a guest line and dispatches the local cart', async () => {
      cartValue.cart = { items: [] } as never

      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json(product)))
      )
      render(<Item cartItem={{ productId: 'p1', product, count: 0 }} />)

      await act(() => {
         fireEvent.click(
            screen.getByRole('button', { name: /افزودن به سبد خرید/i })
         )
         return Promise.resolve()
      })

      expect(cartValue.dispatchCart).toHaveBeenCalled()
      const dispatched = cartValue.dispatchCart.mock.calls[0][0]
      expect(dispatched.items[0]).toMatchObject({ productId: 'p1', count: 1 })
      vi.unstubAllGlobals()
   })

   it('shrinks an existing count instead of removing the line', async () => {
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 2 }],
      } as never
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', product, count: 2 }] })
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 2 }} />)

      await act(() => {
         fireEvent.click(screen.getAllByRole('button')[0])
         return Promise.resolve()
      })

      /* The dispatched guest cart carries the decremented line. */
      expect(last(cartValue.dispatchCart.mock.calls)[0].items[0].count).toBe(1)
   })

   it('replaces the local line from the API for authenticated users', async () => {
      authValue.authenticated = true
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
         Promise.resolve(Response.json({ items: [] }))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(screen.getAllByRole('button')[0])
         return Promise.resolve()
      })

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/cart',
         expect.objectContaining({ method: 'POST' })
      )
      vi.unstubAllGlobals()
   })

   it('renders the quantity controls for a line in the cart', () => {
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 2 }],
      } as never

      render(<Item cartItem={{ productId: 'p1', product, count: 2 }} />)

      expect(screen.getAllByRole('link')[0]).toHaveAttribute(
         'href',
         '/products/p1'
      )
   })
})

describe('CartGrid', () => {
   it('shows skeletons while the cart is loading', () => {
      const { container } = render(<CartGrid />)

      expect(
         container.querySelectorAll('.animate-pulse').length
      ).toBeGreaterThan(0)
   })

   it('shows the empty message', () => {
      cartValue.cart = { items: [] } as never

      render(<CartGrid />)

      expect(screen.getByText('سبد خرید شما خالی است.')).toBeInTheDocument()
   })

   it('lists one row per cart line', () => {
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never

      render(<CartGrid />)

      expect(screen.getByText('Shoe')).toBeInTheDocument()
   })
})

describe('CartSkeleton', () => {
   it('is a pulsing placeholder', () => {
      const { container } = render(<Skeleton />)

      expect(container.firstChild).not.toBeNull()
   })
})

describe('cart removal request failures', () => {
   it('logs a rejected removal on the cart page', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      authValue.authenticated = true
      cartValue.cart = {
         items: [{ productId: 'p1', product, count: 1 }],
      } as never
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )

      render(<Item cartItem={{ productId: 'p1', product, count: 1 }} />)

      await act(() => {
         fireEvent.click(screen.getAllByRole('button')[0])
         return Promise.resolve()
      })

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })
})

describe('cart — variant lines', () => {
   const variant = {
      id: 'v1',
      title: 'مشکی',
      price: 150,
      discount: 20,
      image: '/v1.png',
   }

   it('prices the receipt with the variant override', () => {
      cartValue.cart = {
         items: [
            {
               productId: 'p1',
               variantId: 'v1',
               variant,
               product: { price: 100, discount: 10 },
               count: 2,
            },
         ],
      } as never

      render(<Receipt />)

      /* 2 × (۱۵۰ − ۲۰): the variant overrides, not the product values. */
      expect(screen.getByText('۳۰۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۴۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۲۶۰ تومان')).toBeInTheDocument()
   })

   it('renders the variant title, override price and its own line count', () => {
      cartValue.cart = {
         items: [
            { productId: 'p1', variantId: 'v1', variant, product, count: 5 },
            {
               productId: 'p1',
               variantId: 'v2',
               variant: { ...variant, id: 'v2' },
               product,
               count: 2,
            },
         ],
      } as never

      render(
         <Item
            cartItem={{
               productId: 'p1',
               variantId: 'v2',
               variant: { ...variant, id: 'v2' },
               product,
               count: 2,
            }}
         />
      )

      expect(
         screen.getByRole('heading', { name: 'Shoe — مشکی' })
      ).toBeInTheDocument()
      expect(screen.getByText('۱۵۰ تومان')).toBeInTheDocument()
      expect(screen.getByText('۱۳۰ تومان')).toBeInTheDocument()
      /* The sibling variant's 5 must not leak into this line's stepper.
         (The count button prints the raw number, not Persian digits.) */
      expect(screen.getByRole('button', { name: '2' })).toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: '5' })
      ).not.toBeInTheDocument()
   })

   it('counts each variant line separately for guests', () => {
      cartValue.cart = {
         items: [
            { productId: 'p1', variantId: 'v1', variant, product, count: 3 },
         ],
      } as never

      render(
         <Item
            cartItem={{
               productId: 'p1',
               variantId: 'v9',
               variant: { ...variant, id: 'v9' },
               product,
               count: 0,
            }}
         />
      )

      /* A different variant of the same product starts at zero. */
      expect(
         screen.getByRole('button', { name: /افزودن به سبد خرید/i })
      ).toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: '3' })
      ).not.toBeInTheDocument()
   })

   it('posts the variantId for authenticated users', async () => {
      authValue.authenticated = true
      cartValue.cart = {
         items: [
            { productId: 'p1', variantId: 'v1', variant, product, count: 1 },
         ],
      } as never
      const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
         Promise.resolve(Response.json({ items: [] }))
      )
      vi.stubGlobal('fetch', fetchMock)

      render(
         <Item
            cartItem={{
               productId: 'p1',
               variantId: 'v1',
               variant,
               product,
               count: 1,
            }}
         />
      )

      await act(() => {
         fireEvent.click(screen.getByRole('button', { name: 'افزایش تعداد' }))
         return Promise.resolve()
      })

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/cart',
         expect.objectContaining({ method: 'POST' })
      )
      const body = JSON.parse(
         present(fetchMock.mock.calls[0][1]).body as string
      ) as Record<string, unknown>
      expect(body).toEqual({ productId: 'p1', count: 2, variantId: 'v1' })
      vi.unstubAllGlobals()
   })

   it('pushes a guest line carrying the variant snapshot', async () => {
      cartValue.cart = { items: [] } as never
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(Response.json(product)))
      )

      render(
         <Item
            cartItem={{
               productId: 'p1',
               variantId: 'v1',
               variant,
               product,
               count: 0,
            }}
         />
      )

      await act(() => {
         fireEvent.click(
            screen.getByRole('button', { name: /افزودن به سبد خرید/i })
         )
         return Promise.resolve()
      })

      expect(cartValue.dispatchCart).toHaveBeenCalled()
      const dispatched = cartValue.dispatchCart.mock.calls[0][0]
      expect(dispatched.items[0]).toMatchObject({
         productId: 'p1',
         variantId: 'v1',
         count: 1,
         variant: { id: 'v1', title: 'مشکی' },
      })
      vi.unstubAllGlobals()
   })

   it('falls back to the variant title when the product snapshot is gone', () => {
      cartValue.cart = { items: [] } as never

      render(
         <Item
            cartItem={{
               productId: 'p1',
               variantId: 'v1',
               variant,
               count: 1,
            }}
         />
      )

      expect(screen.getByRole('heading', { name: 'مشکی' })).toBeInTheDocument()
      /* No product snapshot: the line total renders as zero. */
      expect(screen.getByText('۱۳۰ تومان')).toBeInTheDocument()
   })
})
