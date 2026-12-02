import { useAddToCart } from '@/hooks/use-add-to-cart'
import {
   getHelpfulVotes,
   hasHelpfulVote,
   toggleHelpfulVote,
} from '@/lib/helpful-votes'
import { useHelpfulVotes } from '@/hooks/use-helpful-votes'
import {
   CityProvider,
   useCity,
} from '@/state/City'
import {
   MobileMenuProvider,
   useMobileMenu,
} from '@/state/MobileMenu'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'

const authValue = { authenticated: false, loading: false }
vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => authValue,
}))

const cartValue: {
   cart: { items: { productId: string; count: number; product?: never }[] } | undefined
   dispatchCart: ReturnType<typeof vi.fn>
} = {
   cart: { items: [] },
   dispatchCart: vi.fn(),
}
vi.mock('@/state/Cart', () => ({
   useCartContext: () => cartValue,
   CartContextProvider: ({ children }: { children?: React.ReactNode }) => children,
}))

const product = {
   id: 'p1',
   title: 'Shoe',
   description: 'Blue',
   price: 100,
   discount: 10,
   images: ['/a.png'],
   isAvailable: true,
   stock: 5,
}

function AddToCartHarness() {
   const { count, fetching, changeCount } = useAddToCart(product)

   return (
      <div>
         <output data-testid="count">{count}</output>
         <output data-testid="fetching">{String(fetching)}</output>
         <button type="button" onClick={() => void changeCount(1)}>add</button>
         <button type="button" onClick={() => void changeCount(-1)}>remove</button>
      </div>
   )
}

beforeEach(() => {
   authValue.authenticated = false
   cartValue.cart = { items: [] }
   cartValue.dispatchCart.mockClear()
   vi.unstubAllGlobals()
})

describe('useAddToCart', () => {
   it('adds a new guest line and increments an existing one', async () => {
      const user = userEvent.setup()
      render(<AddToCartHarness />)

      await user.click(screen.getByRole('button', { name: 'add' }))
      let dispatched = cartValue.dispatchCart.mock.calls[0][0]
      expect(dispatched.items).toHaveLength(1)
      expect(dispatched.items[0]).toMatchObject({ productId: 'p1', count: 1 })

      cleanup()
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', count: 3, product }] })
      )
      cartValue.cart = { items: [{ productId: 'p1', count: 3 }] }
      render(<AddToCartHarness />)
      await user.click(screen.getByRole('button', { name: 'add' }))
      dispatched = cartValue.dispatchCart.mock.calls.at(-1)?.[0]
      expect(dispatched.items.find((item: { productId: string; count: number }) => item.productId === 'p1')).toMatchObject({
         count: 4,
      })
   })

   it('removes or decrements guest lines', async () => {
      const user = userEvent.setup()
      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', count: 2, product }] })
      )
      cartValue.cart = { items: [{ productId: 'p1', count: 2 }] }
      render(<AddToCartHarness />)

      await user.click(screen.getByRole('button', { name: 'remove' }))
      let dispatched = cartValue.dispatchCart.mock.calls.at(-1)?.[0]
      expect(dispatched.items[0].count).toBe(1)

      localStorage.setItem(
         'Cart',
         JSON.stringify({ items: [{ productId: 'p1', count: 1, product }] })
      )
      cartValue.cart = { items: [{ productId: 'p1', count: 1 }] }
      render(<AddToCartHarness />)
      await user.click(screen.getAllByRole('button', { name: 'remove' })[1])
      dispatched = cartValue.dispatchCart.mock.calls.at(-1)?.[0]
      expect(dispatched.items).toHaveLength(0)
   })

   it('posts the next count to the authenticated cart endpoint', async () => {
      authValue.authenticated = true
      cartValue.cart = { items: [{ productId: 'p1', count: 2 }] }
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ items: [{ productId: 'p1', count: 3 }] }, {
            status: 200,
         }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()
      render(<AddToCartHarness />)

      await user.click(screen.getByRole('button', { name: 'add' }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/cart',
         expect.objectContaining({ method: 'POST' })
      )
      expect(cartValue.dispatchCart).toHaveBeenCalledWith({
         items: [{ productId: 'p1', count: 3 }],
      })
   })

   it('logs a rejected mutation and resets the pending flag', async () => {
      authValue.authenticated = true
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* the hook logs and swallows */
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network down')))
      )
      const user = userEvent.setup()
      render(<AddToCartHarness />)

      await user.click(screen.getByRole('button', { name: 'add' }))

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      expect(screen.getByTestId('fetching')).toHaveTextContent('false')
   })
})

function HelpfulVotesHarness() {
   const { voted, toggle } = useHelpfulVotes()

   return (
      <div>
         <output data-testid="voted">{String(voted.has('r1'))}</output>
         <button type="button" onClick={() => { toggle('r1'); }}>vote</button>
      </div>
   )
}

describe('helpful votes store and hook', () => {
   const key = 'avaluashop:helpful-reviews'

   it('stores only string entries and caps the tracked history', () => {
      localStorage.setItem(
         key,
         JSON.stringify(['a', 1, null, ...Array.from({ length: 502 }, (_, i) => `id-${i}`)])
      )
      const votes = getHelpfulVotes()
      expect(votes).toHaveLength(503)
      expect(votes[0]).toBe('a')

      expect(toggleHelpfulVote('x')).toBe(true)
      expect(hasHelpfulVote('x')).toBe(true)
   })

   it('treats storage failures as an empty store and survives quota errors', async () => {
      const getItem = vi
         .spyOn(Storage.prototype, 'getItem')
         .mockImplementation(() => {
            throw new Error('blocked')
         })
      expect(getHelpfulVotes()).toEqual([])
      expect(hasHelpfulVote('r1')).toBe(false)
      getItem.mockRestore()

      const setItem = vi
         .spyOn(Storage.prototype, 'setItem')
         .mockImplementation(() => {
            throw new Error('quota')
         })
      expect(toggleHelpfulVote('r1')).toBe(true)
      expect(getHelpfulVotes()).toEqual([])
      setItem.mockRestore()
   })

   it('hook hydrates from storage and toggles reactively', async () => {
      localStorage.setItem(key, JSON.stringify(['r1']))
      const user = userEvent.setup()
      render(<HelpfulVotesHarness />)

      await waitFor(() => {
         expect(screen.getByTestId('voted')).toHaveTextContent('true')
      })

      await user.click(screen.getByRole('button', { name: 'vote' }))
      expect(screen.getByTestId('voted')).toHaveTextContent('false')
      expect(hasHelpfulVote('r1')).toBe(false)
   })
})

function CityHarness() {
   const { city, setCity } = useCity()

   return (
      <div>
         <output data-testid="city">{city}</output>
         <button type="button" onClick={() => { setCity('کرج'); }}>set city</button>
         <button type="button" onClick={() => { setCity(' '.repeat(3)); }}>blank city</button>
      </div>
   )
}

describe('CityProvider', () => {
   it('hydrates from localStorage and persists valid selections', async () => {
      localStorage.setItem('avaluashop:city', 'یزد')
      const user = userEvent.setup()
      render(
         <CityProvider>
            <CityHarness />
         </CityProvider>
      )

      expect(screen.getByTestId('city')).toHaveTextContent('یزد')
      await user.click(screen.getByRole('button', { name: 'set city' }))
      expect(screen.getByTestId('city')).toHaveTextContent('کرج')
      expect(localStorage.getItem('avaluashop:city')).toBe('کرج')
      await user.click(screen.getByRole('button', { name: 'blank city' }))
      expect(screen.getByTestId('city')).toHaveTextContent('کرج')
   })

   it('falls back to the default city when storage is unavailable', () => {
      const getItem = vi
         .spyOn(Storage.prototype, 'getItem')
         .mockImplementation(() => {
            throw new Error('blocked')
         })

      render(
         <CityProvider>
            <CityHarness />
         </CityProvider>
      )

      expect(screen.getByTestId('city')).toHaveTextContent('تهران')
      getItem.mockRestore()
   })

   it('does not crash when persisting fails', async () => {
      const setItem = vi
         .spyOn(Storage.prototype, 'setItem')
         .mockImplementation(() => {
            throw new Error('quota')
         })
      const user = userEvent.setup()
      render(
         <CityProvider>
            <CityHarness />
         </CityProvider>
      )

      await user.click(screen.getByRole('button', { name: 'set city' }))
      expect(screen.getByTestId('city')).toHaveTextContent('کرج')
      setItem.mockRestore()
   })
})

function MobileMenuHarness() {
   const { isOpen, open, close, toggle } = useMobileMenu()

   return (
      <div>
         <output data-testid="open">{String(isOpen)}</output>
         <button type="button" onClick={open}>open</button>
         <button type="button" onClick={close}>close</button>
         <button type="button" onClick={toggle}>toggle</button>
      </div>
   )
}

describe('MobileMenuProvider', () => {
   it('opens, closes and toggles the shared drawer state', async () => {
      const user = userEvent.setup()
      render(
         <MobileMenuProvider>
            <MobileMenuHarness />
         </MobileMenuProvider>
      )

      await user.click(screen.getByRole('button', { name: 'open' }))
      expect(screen.getByTestId('open')).toHaveTextContent('true')
      await user.click(screen.getByRole('button', { name: 'toggle' }))
      expect(screen.getByTestId('open')).toHaveTextContent('false')
      await user.click(screen.getByRole('button', { name: 'toggle' }))
      expect(screen.getByTestId('open')).toHaveTextContent('true')
      await user.click(screen.getByRole('button', { name: 'close' }))
      expect(screen.getByTestId('open')).toHaveTextContent('false')
   })

   it('exposes callable no-op defaults outside a provider', async () => {
      const user = userEvent.setup()
      render(<MobileMenuHarness />)

      await act(() => user.click(screen.getByRole('button', { name: 'open' })))
      await act(() => user.click(screen.getByRole('button', { name: 'close' })))
      await act(() => user.click(screen.getByRole('button', { name: 'toggle' })))

      expect(screen.getByTestId('open')).toHaveTextContent('false')
   })
})

describe('store and hook edge coverage', () => {
   const helpfulKey = 'avaluashop:helpful-reviews'

   it('ignores stored votes that are not a string array', () => {
      localStorage.setItem(helpfulKey, JSON.stringify({ nope: true }))

      expect(getHelpfulVotes()).toEqual([])
      expect(hasHelpfulVote('r1')).toBe(false)
      expect(toggleHelpfulVote('r1')).toBe(true)
      expect(getHelpfulVotes()).toEqual(['r1'])
   })

   it('skips the splice when the guest line is missing from localStorage', async () => {
      localStorage.removeItem('Cart')
      cartValue.cart = { items: [{ productId: 'p1', count: 1 }] }
      const user = userEvent.setup()
      render(<AddToCartHarness />)

      await user.click(screen.getByRole('button', { name: 'remove' }))

      expect(cartValue.dispatchCart).toHaveBeenCalledWith({ items: [] })
   })

   it('falls back to a no-op city setter outside the provider', () => {
      let context: ReturnType<typeof useCity> | undefined
      function Probe() {
         context = useCity()
         return null
      }

      render(<Probe />)

      expect(context?.city).toBe('تهران')
      act(() => {
         context?.setCity('شیراز')
      })
   })
})
