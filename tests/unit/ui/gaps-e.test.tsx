import { AlertModal as AdminAlertModal } from '@/components/admin/modals/alert-modal'
import { useFormField as useAdminFormField } from '@/components/admin/ui/form'
import AdminImageUpload from '@/components/admin/ui/image-upload'
import { Modal } from '@/components/admin/ui/modal'
import { SelectSeparator } from '@/components/admin/ui/select'
import { Separator as AdminSelectSeparatorTrigger } from '@/components/admin/ui/separator'
import { AlertModal as StoreAlertModal } from '@/components/modals/alert-modal'
import StoreImageUpload from '@/components/native/image-upload'
import {
   DropdownMenu,
   DropdownMenuCheckboxItem,
   DropdownMenuContent,
   DropdownMenuRadioGroup,
   DropdownMenuRadioItem,
   DropdownMenuSub,
   DropdownMenuSubContent,
   DropdownMenuSubTrigger,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useFormField } from '@/components/ui/form'
import { useIsClient } from '@/hooks/use-is-client'
import { useLocalCart } from '@/hooks/use-local-cart'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { ModalProvider } from '@/providers/modal-provider'
import { CartContextProvider, useCartContext } from '@/state/Cart'
import { UserContextProvider, useUserContext } from '@/state/User'
import { AppInstallBanner } from '@/components/layout/app-install-banner'
import { PromoTopBanner } from '@/components/layout/promo-top-banner'
import { CityProvider, useCity } from '@/state/City'
import {
   act,
   fireEvent,
   render,
   renderHook,
   screen,
   waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'

import { present } from '../support/assert'
import { setCookie } from '../support/cookies'

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

describe('server snapshots', () => {
   /* `renderToString` runs the server snapshot, which never runs in jsdom. */
   it('useIsClient reports false while server rendering', () => {
      function Probe() {
         return <p>{String(useIsClient())}</p>
      }

      expect(renderToString(<Probe />)).toContain('false')
   })

   it('useLocalCart is null while server rendering', () => {
      function Probe() {
         const cart = useLocalCart()
         return <p>cart:{cart === null ? 'null' : 'present'}</p>
      }

      expect(renderToString(<Probe />)).toContain('cart:<!-- -->null')
   })

   it('promo banners render their content on the server pass', () => {
      expect(renderToString(<PromoTopBanner />)).toContain('role="region"')
      expect(renderToString(<AppInstallBanner />)).toContain('role="region"')
   })

   it('CityProvider falls back to the default city on the server pass', () => {
      function Probe() {
         const { city } = useCity()
         return <p>city:{city}</p>
      }

      expect(renderToString(<CityProvider><Probe /></CityProvider>)).toContain('تهران')
   })

   it('useAuthenticated is false while server rendering', () => {
      setCookie('logged-in=true')

      function Probe() {
         return <p>{String(useAuthenticated().authenticated)}</p>
      }

      expect(renderToString(<Probe />)).toContain('false')
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })
})

describe('client-only guards before hydration', () => {
   /* Each guard renders null on the server pass. `renderToString` exercises
      exactly that pass, which jsdom never does. */
   it('every hydration guard renders nothing on the server', () => {
      const html = renderToString(
         <>
            <StoreAlertModal
               isOpen
               onClose={vi.fn()}
               onConfirm={vi.fn()}
               loading={false}
            />
            <AdminAlertModal
               isOpen
               onClose={vi.fn()}
               onConfirm={vi.fn()}
               loading={false}
            />
            <AdminImageUpload
               disabled={false}
               value={[]}
               onChange={vi.fn()}
               onRemove={vi.fn()}
            />
            <StoreImageUpload
               value={[]}
               onChange={vi.fn()}
               onRemove={vi.fn()}
            />
            <ModalProvider />
         </>
      )

      expect(html).toBe('')
   })

   it('both render their children after hydration', async () => {
      render(
         <>
            <ModalProvider />
            <StoreAlertModal
               isOpen
               onClose={vi.fn()}
               onConfirm={vi.fn()}
               loading={false}
            />
            <AdminImageUpload
               disabled={false}
               value={[]}
               onChange={vi.fn()}
               onRemove={vi.fn()}
            />
         </>
      )

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(screen.getByText(/بارگذاری تصویر/i)).toBeInTheDocument()
   })
})

describe('default contexts without a provider', () => {
   it('useUserContext exposes inert defaults', () => {
      const { result } = renderHook(() => useUserContext())

      expect(result.current.user).toBeNull()
      expect(result.current.loading).toBe(true)

      /* The no-op refresher resolves without touching the network. */
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      act(() => {
         result.current.refreshUser()
      })
      expect(fetchMock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('useCartContext exposes inert defaults', () => {
      const { result } = renderHook(() => useCartContext())

      expect(result.current.cart).toBeNull()
      expect(result.current.loading).toBe(true)
      expect(() => {
         result.current.refreshCart()
         result.current.dispatchCart({ items: [] })
      }).not.toThrow()
   })

   it('UserContextProvider refreshes through the API', async () => {
      setCookie('logged-in=true')
      const fetchMock = vi.fn(() =>
         Promise.resolve(Response.json({ id: 'u1', name: 'Ada' }))
      )
      vi.stubGlobal('fetch', fetchMock)

      const { result } = renderHook(() => useUserContext(), {
         wrapper: UserContextProvider,
      })

      await waitFor(() => {
         expect(result.current.user).not.toBeNull()
      })
      expect(result.current.user).toEqual({ id: 'u1', name: 'Ada' })
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
   })

   it('UserContextProvider logs a refused profile read', async () => {
      setCookie('logged-in=true')
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )

      renderHook(() => useUserContext(), { wrapper: UserContextProvider })

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
      errorSpy.mockRestore()
   })

   it('CartContextProvider publishes guest changes into localStorage', async () => {
      const { result } = renderHook(() => useCartContext(), {
         wrapper: CartContextProvider,
      })

      await waitFor(() => {
         expect(result.current.loading).toBe(false)
      })

      await act(() => {
         result.current.dispatchCart({
            items: [
               {
                  productId: 'p1',
                  count: 2,
                  product: {
                     id: 'p1',
                     title: 'Shoe',
                     images: ['/a.png'],
                     description: 'Blue',
                     price: 100,
                     discount: 0,
                  },
               },
            ],
         })
         return Promise.resolve()
      })

      expect(JSON.parse(present(localStorage.getItem('Cart')))).toMatchObject({
         items: [expect.objectContaining({ productId: 'p1', count: 2 })],
      })
   })
})

describe('useFormField outside a form', () => {
   /* The field context defaults to `{}`, so the "must be used within
      <FormField>" guard cannot fire; the missing FormProvider is what throws. */
   it('fails loudly for the storefront form helper', () => {
      expect(() => renderHook(() => useFormField())).toThrow()
   })

   it('fails loudly for the admin form helper', () => {
      expect(() => renderHook(() => useAdminFormField())).toThrow()
   })
})

describe('dropdown submenus', () => {
   it('renders the storefront inset sub-trigger', async () => {
      render(
         <DropdownMenu open>
            <DropdownMenuTrigger>open</DropdownMenuTrigger>
            <DropdownMenuContent>
               <DropdownMenuSub open>
                  <DropdownMenuSubTrigger inset>More</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                     <p>nested</p>
                  </DropdownMenuSubContent>
               </DropdownMenuSub>
            </DropdownMenuContent>
         </DropdownMenu>
      )

      expect(await screen.findByText('More')).toBeInTheDocument()
   })

   it('renders the storefront checkbox and radio items', async () => {
      const onChecked = vi.fn()

      render(
         <DropdownMenu open>
            <DropdownMenuTrigger>open</DropdownMenuTrigger>
            <DropdownMenuContent>
               <DropdownMenuCheckboxItem checked onCheckedChange={onChecked}>
                  Show hidden
               </DropdownMenuCheckboxItem>
               <DropdownMenuRadioGroup value="a">
                  <DropdownMenuRadioItem value="a">
                     Option A
                  </DropdownMenuRadioItem>
               </DropdownMenuRadioGroup>
            </DropdownMenuContent>
         </DropdownMenu>
      )

      await user().click(await screen.findByText('Show hidden'))
      expect(onChecked).toHaveBeenCalled()
      expect(screen.getAllByText('Option A').length).toBeGreaterThan(0)
   })

})

describe('select separator', () => {
   it('renders the separator node', () => {
      const { container } = render(<SelectSeparator />)

      expect(container.firstChild).toBeInTheDocument()
   })

   it('renders the admin separator node', () => {
      const { container } = render(
         <AdminSelectSeparatorTrigger orientation="horizontal" />
      )

      expect(container.querySelector('[data-orientation]')).toBeInTheDocument()
   })
})

describe('admin modal dismissal', () => {
   it('calls onClose when the dialog asks to close', async () => {
      const onClose = vi.fn()

      render(
         <Modal title="Delete?" description="Gone." isOpen onClose={onClose}>
            <p>body</p>
         </Modal>
      )

      /* The dialog ships its own close control, which goes through
         onOpenChange(false) and therefore the modal's own wrapper. */
      fireEvent.click(screen.getByRole('button', { name: 'بستن' }))

      await waitFor(() => {
         expect(onClose).toHaveBeenCalled()
      })
   })
})

describe('storefront modal dismissal', () => {
   it('calls onClose when the dialog asks to close', async () => {
      const onClose = vi.fn()

      render(
         <StoreAlertModal
            isOpen
            onClose={onClose}
            onConfirm={vi.fn()}
            loading={false}
         />
      )

      fireEvent.click(await screen.findByRole('button', { name: 'بستن' }))

      await waitFor(() => {
         expect(onClose).toHaveBeenCalled()
      })
   })
})
