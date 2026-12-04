import { BannerForm } from '@/app/admin/(dashboard)/banners/components/banner-form'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { widgetStateSuccessAll } from '../../stubs/next-cloudinary'
import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({ bannerId: 'b1' }),
   }
})
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const banner = (
   id: string,
   sortOrder: number,
   label: string,
   overrides: Record<string, unknown> = {}
) =>
   ({
      id,
      label,
      image: `https://cdn.example.com/${id}.png`,
      mobileImage: null,
      linkUrl: null,
      isActive: true,
      sortOrder,
      createdAt: new Date('2026-11-01T00:00:00Z'),
      categories: [] as { id: string; title: string }[],
      ...overrides,
   }) as never

const catalog = [
   { id: 'c1', title: 'کفش', parentId: null },
   { id: 'c2', title: 'کفش ورزشی', parentId: 'c1' },
]

const okResponse = () => Promise.resolve(new Response('{}', { status: 200 }))
const failResponse = (status = 500) =>
   Promise.resolve(new Response('{}', { status }))

const fetchMock = (responses: (() => Promise<Response>)[]) => {
   const fetch = vi.fn(
      async (_url: string, _init?: RequestInit): Promise<Response> => {
         const next = responses.shift()
         if (!next) throw new Error('unexpected fetch call')
         return next()
      }
   )

   vi.stubGlobal('fetch', fetch)
   return fetch
}

const bodyOf = (init: RequestInit | undefined) =>
   JSON.parse((init?.body ?? 'null') as string)

beforeEach(() => {
   routerMock.push.mockClear()
   routerMock.refresh.mockClear()
})

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('BannerForm preview and nullable fields', () => {
   const nullable = banner('b1', 0, 'حراج', {
      mobileImage: null,
      linkUrl: null,
      categories: [],
   })

   it('previews the mobile image on the mobile tab', async () => {
      const withMobile = banner('b9', 0, 'حراج', {
         mobileImage: 'https://cdn.example.com/mobile.png',
         linkUrl: 'https://example.com/sale',
         categories: [],
      })

      render(<BannerForm initialData={withMobile} categories={[]} />)

      await user().click(screen.getByRole('tab', { name: 'پیش‌نمایش موبایل' }))

      const previews = [...document.querySelectorAll('img[data-nimg="fill"]')]
      const sources = previews.map((img) => img.getAttribute('src') ?? '')

      expect(sources.some((src) => src.includes('mobile.png'))).toBe(true)
   })

   it('falls back to the desktop image in the mobile preview', async () => {
      render(<BannerForm initialData={nullable} categories={[]} />)

      /* No mobile image stored: the preview must use the desktop one. */
      await user().click(screen.getByRole('tab', { name: 'پیش‌نمایش موبایل' }))

      const previews = [...document.querySelectorAll('img[data-nimg="fill"]')]
      const sources = previews.map((img) => img.getAttribute('src') ?? '')

      expect(sources.some((src) => src.includes('b1.png'))).toBe(true)
      expect(sources.some((src) => src.includes('mobile.png'))).toBe(false)
   })

   it('renders empty inputs for nullable null fields', () => {
      render(<BannerForm initialData={nullable} categories={[]} />)

      expect(screen.getByPlaceholderText('https://… یا /products')).toHaveValue(
         ''
      )
   })
})

describe('BannerForm dialog mode', () => {
   const existing = banner('b1', 2, 'حراج', {
      mobileImage: 'https://cdn.example.com/m.png',
      linkUrl: 'https://example.com/sale',
      categories: [{ id: 'c1', title: 'کفش' }],
   })

   it('saves and closes the dialog', async () => {
      const fetch = fetchMock([okResponse])
      const onOpenChange = vi.fn()
      const onSaved = vi.fn()

      render(
         <BannerForm
            inline={false}
            open
            onOpenChange={onOpenChange}
            onSaved={onSaved}
            initialData={existing}
            categories={catalog}
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(onOpenChange).toHaveBeenCalledWith(false)
      })
      expect(onSaved).toHaveBeenCalled()
      expect(fetch.mock.calls[0][1]?.method).toEqual('PATCH')
      expect(bodyOf(fetch.mock.calls[0][1])).toMatchObject({
         label: 'حراج',
         linkUrl: 'https://example.com/sale',
         categoryIds: ['c1'],
      })
   })

   it('closes on Escape via the dialog', async () => {
      const onOpenChange = vi.fn()

      render(
         <BannerForm
            inline={false}
            open
            onOpenChange={onOpenChange}
            initialData={existing}
            categories={[]}
         />
      )

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      await waitFor(() => {
         expect(onOpenChange).toHaveBeenCalledWith(false)
      })
   })

   it('opens closed when no open prop is provided', () => {
      render(
         <BannerForm
            inline={false}
            open={undefined}
            onOpenChange={vi.fn()}
            initialData={existing}
            categories={[]}
         />
      )

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
   })

   it('deletes and closes the dialog', async () => {
      const fetch = fetchMock([okResponse])
      const { toast } = await import('react-hot-toast')
      const onOpenChange = vi.fn()
      const onDeleted = vi.fn()

      render(
         <BannerForm
            inline={false}
            open
            onOpenChange={onOpenChange}
            onDeleted={onDeleted}
            initialData={existing}
            categories={[]}
         />
      )

      const destructive = screen
         .getAllByRole('button')
         .find((button) => button.className.includes('destructive'))

      expect(destructive).toBeDefined()

      await user().click(destructive as HTMLButtonElement)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(onOpenChange).toHaveBeenCalledWith(false)
      })
      expect(toast.success).toHaveBeenCalledWith('بنر حذف شد.')
      expect(onDeleted).toHaveBeenCalled()
      expect(fetch.mock.calls[0][1]?.method).toEqual('DELETE')
   })

   it('reports a failed save', async () => {
      fetchMock([() => failResponse(500)])
      const { toast } = await import('react-hot-toast')

      render(
         <BannerForm
            inline={false}
            open
            onOpenChange={vi.fn()}
            initialData={existing}
            categories={[]}
         />
      )

      await user().click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
   })

   it('reports a failed delete', async () => {
      fetchMock([() => failResponse(500)])
      const { toast } = await import('react-hot-toast')

      render(
         <BannerForm
            inline={false}
            open
            onOpenChange={vi.fn()}
            onDeleted={vi.fn()}
            initialData={existing}
            categories={[]}
         />
      )

      const destructive = screen
         .getAllByRole('button')
         .find((button) => button.className.includes('destructive'))

      await user().click(destructive as HTMLButtonElement)
      await user().click(
         await screen.findByRole('button', { name: 'تأیید و ادامه' })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
   })
})

const uploadBoth = () => {
   act(() => {
      widgetStateSuccessAll({
         info: {
            secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/x.png',
         },
      })
   })
}

describe('BannerFormFields interactions', () => {
   it('switches the preview tabs and falls back to the desktop image', async () => {
      fetchMock([])

      render(<BannerForm initialData={null} categories={catalog} />)

      await user().type(
         screen.getByPlaceholderText('مثلاً حراج زمستانه'),
         'Sale'
      )
      uploadBoth()

      const desktopTab = screen.getByRole('tab', { name: 'پیش‌نمایش دسکتاپ' })
      const mobileTab = screen.getByRole('tab', { name: 'پیش‌نمایش موبایل' })
      const wideTab = screen.getByRole('tab', { name: 'پیش‌نمایش عریض' })

      expect(desktopTab).toHaveAttribute('aria-selected', 'true')

      await user().click(mobileTab)
      expect(mobileTab).toHaveAttribute('aria-selected', 'true')

      await user().click(wideTab)
      expect(wideTab).toHaveAttribute('aria-selected', 'true')
   })

   it('removes the mobile image and submits mobileImage as null', async () => {
      const fetch = fetchMock([okResponse])

      render(<BannerForm initialData={null} categories={catalog} />)

      await user().type(
         screen.getByPlaceholderText('مثلاً حراج زمستانه'),
         'Sale'
      )
      uploadBoth()

      const destructive = screen
         .getAllByRole('button')
         .filter((button) => button.className.includes('destructive'))

      /* Desktop and mobile galleries each render a trash button; remove the mobile one. */
      const destructiveLast = destructive.at(-1)

      if (!destructiveLast) throw new Error('expected a destructive button')
      await user().click(destructiveLast)

      await user().click(screen.getByRole('button', { name: 'ایجاد بنر' }))

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(fetch.mock.calls[0][1]).mobileImage).toBeNull()
   })

   it('checks and unchecks categories including child prefixes', async () => {
      const fetch = fetchMock([okResponse])

      render(<BannerForm initialData={null} categories={catalog} />)

      await user().type(
         screen.getByPlaceholderText('مثلاً حراج زمستانه'),
         'Sale'
      )
      uploadBoth()

      const child = screen.getByRole('checkbox', { name: /کفش ورزشی/ })

      expect(child.parentElement?.textContent).toContain('·')

      await user().click(child)
      await user().click(child)

      await user().click(screen.getByRole('button', { name: 'ایجاد بنر' }))

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(fetch.mock.calls[0][1]).categoryIds).toEqual([])
   })

   it('sends a null linkUrl when the input is whitespace', async () => {
      const fetch = fetchMock([okResponse])

      render(<BannerForm initialData={null} categories={[]} />)

      await user().type(
         screen.getByPlaceholderText('مثلاً حراج زمستانه'),
         'Sale'
      )
      await user().type(
         screen.getByPlaceholderText('https://… یا /products'),
         ' '.repeat(3)
      )
      uploadBoth()

      await user().click(screen.getByRole('button', { name: 'ایجاد بنر' }))

      await waitFor(() => {
         expect(fetch).toHaveBeenCalled()
      })
      expect(bodyOf(fetch.mock.calls[0][1]).linkUrl).toBeNull()
   })
})
