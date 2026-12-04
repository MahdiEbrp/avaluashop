import { VariantPurchase } from '@/components/product/variant-purchase'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

const authValue = { authenticated: false }
vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => authValue,
}))

/* Captures every `useAddToCart(product, variant)` call so the tests can
   assert what a click would have sent to the cart API. */
const addToCartCalls: { product: unknown; variant: unknown }[] = []
const addToCartValue = {
   count: 0,
   fetching: false,
   changeCount: vi.fn(),
}
vi.mock('@/hooks/use-add-to-cart', () => ({
   useAddToCart: (product: unknown, variant: unknown) => {
      addToCartCalls.push({ product, variant })
      return addToCartValue
   },
}))

const toman = new Intl.NumberFormat('fa-IR')

const product = {
   id: 'p1',
   title: 'گوشی هوشمند',
   description: null,
   price: 1000,
   discount: 0,
   images: ['/phone.png'],
   isAvailable: true,
   isFastDelivery: true,
   stock: 9,
}

const options = [
   {
      id: 'color',
      label: 'رنگ',
      values: [
         { id: 'red', label: 'قرمز', hex: '#f00' },
         { id: 'blue', label: 'آبی', hex: '#00f' },
      ],
   },
   {
      id: 'size',
      label: 'سایز',
      values: [
         { id: 's40', label: '۴۰' },
         { id: 's42', label: '۴۲' },
      ],
   },
]

/* v1 inherits the product price, v2 overrides both, v3 is out of stock and
   v4 is not for sale — together they gate every picker state. */
const variants = [
   {
      id: 'v1',
      isAvailable: true,
      stock: 5,
      price: null,
      discount: null,
      image: null,
      title: 'قرمز / ۴۰',
      values: { color: 'red', size: 's40' },
   },
   {
      id: 'v2',
      isAvailable: true,
      stock: 2,
      price: 1500,
      discount: 100,
      image: '/v2.png',
      title: 'قرمز / ۴۲',
      values: { color: 'red', size: 's42' },
   },
   {
      id: 'v3',
      isAvailable: true,
      stock: 0,
      price: 1200,
      discount: null,
      image: null,
      title: 'آبی / ۴۰',
      values: { color: 'blue', size: 's40' },
   },
   {
      id: 'v4',
      isAvailable: false,
      stock: 7,
      price: 1300,
      discount: null,
      image: null,
      title: 'آبی / ۴۲',
      values: { color: 'blue', size: 's42' },
   },
]

function renderPurchase() {
   return render(
      <VariantPurchase
         product={product}
         options={options}
         variants={variants}
         sellerName="آوالونا"
      />
   )
}

beforeEach(() => {
   addToCartCalls.length = 0
   addToCartValue.count = 0
   addToCartValue.fetching = false
   addToCartValue.changeCount.mockClear()
   localStorage.clear()
   routerMock.push.mockClear()
})

describe('VariantPurchase', () => {
   it('shows the aggregate sale and gates unsellable values before any pick', () => {
      renderPurchase()

      /* Nothing selected: the notice explains, and the cheapest sellable
         final price (v1 inherits ۱۰۰۰) seeds the aggregate. */
      expect(
         screen.getByText(/برای دیدن قیمت و موجودی دقیق/)
      ).toBeInTheDocument()
      expect(
         screen.getAllByText(toman.format(1000)).length
      ).toBeGreaterThanOrEqual(2)

      /* Blue has no sellable variant (v3 out of stock, v4 off sale). */
      expect(screen.getByRole('radio', { name: 'آبی' })).toBeDisabled()
      expect(screen.getByRole('radio', { name: 'قرمز' })).toBeEnabled()
      expect(screen.getByRole('radio', { name: '۴۰' })).toBeEnabled()
      expect(screen.getByRole('radio', { name: '۴۲' })).toBeEnabled()
   })

   it('resolves the picked combination into its own price and stock', async () => {
      const user = userEvent.setup()
      renderPurchase()

      /* A partial pick keeps the aggregate and the notice. */
      await user.click(screen.getByRole('radio', { name: 'قرمز' }))
      expect(
         screen.getByText(/برای دیدن قیمت و موجودی دقیق/)
      ).toBeInTheDocument()

      /* The full combination flips to v2: ۱۵۰۰ shelf, ۱۰۰ off, ۲ left. */
      await user.click(screen.getByRole('radio', { name: '۴۲' }))
      expect(
         screen.queryByText(/برای دیدن قیمت و موجودی دقیق/)
      ).not.toBeInTheDocument()
      expect(
         screen.getAllByText(toman.format(1400)).length
      ).toBeGreaterThanOrEqual(2)
      expect(
         screen.getAllByText(toman.format(1500)).length
      ).toBeGreaterThanOrEqual(2)
      expect(
         screen.getByText('فقط ۲ عدد باقی مانده است')
      ).toBeInTheDocument()
   })

   it('adds the selected variant with its snapshot to the cart', async () => {
      const user = userEvent.setup()
      renderPurchase()

      await user.click(screen.getByRole('radio', { name: 'قرمز' }))
      await user.click(screen.getByRole('radio', { name: '۴۲' }))

      /* Buy box AND sticky bar render the same CTA — click the first. */
      const [addButton] = screen.getAllByRole('button', {
         name: 'افزودن به سبد خرید',
      })
      await user.click(addButton)

      expect(addToCartValue.changeCount).toHaveBeenCalledWith(1)
      const lastCall = addToCartCalls.at(-1)
      expect(lastCall?.product).toMatchObject({
         id: 'p1',
         price: 1500,
         discount: 100,
         stock: 2,
         isAvailable: true,
      })
      expect(lastCall?.variant).toEqual({
         id: 'v2',
         title: 'قرمز / ۴۲',
         price: 1500,
         discount: 100,
         image: '/v2.png',
      })
   })

   it('passes no variant snapshot while the selection is incomplete', () => {
      renderPurchase()

      const lastCall = addToCartCalls.at(-1)
      expect(lastCall?.variant).toBeNull()
      expect(lastCall?.product).toMatchObject({ price: 1000, stock: 7 })
   })
})