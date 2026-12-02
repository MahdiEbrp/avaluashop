import { CategoriesCombobox } from '@/app/(store)/(routes)/products/components/options'
import { render, screen } from '@testing-library/react'

/* The component reads the auth flag through a partial mock so the effect runs
   without a real session cookie. */
const authState = { authenticated: true }

vi.mock('@/hooks/useAuthentication', () => ({
   useAuthenticated: () => ({ authenticated: authState.authenticated }),
}))

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation, useParams: () => ({ productId: 'p1' }) }
})

const product = { id: 'p1', title: 'Shoe' }

afterEach(() => {
   vi.unstubAllGlobals()
   authState.authenticated = true
})


describe('combobox triggers without a matching option', () => {
   it('shows the raw category value when nothing matches', () => {
      render(
         <CategoriesCombobox
            initialCategory="Ghost"
            categories={[{ id: 'c1', title: 'Shoes' }]}
         />
      )

      /* The redesign prints the synced value verbatim instead of resolving it
         through the category list. */
      expect(screen.getByRole('combobox')).toHaveTextContent('Ghost')
      expect(screen.getByRole('combobox')).not.toHaveTextContent('Shoes')
   })

   /* The accessories-only storefront drops brand filtering, so the raw brand
      fallback no longer exists. */
})
