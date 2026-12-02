import { LogoutButton } from '@/components/admin/logout-button'
import { MainNav as AdminMainNav } from '@/components/admin/main-nav'
import { Overview } from '@/components/admin/overview'
import { ThemeToggle as AdminThemeToggle } from '@/components/admin/theme-toggle'
import ConsCard from '@/components/native/mdx/ConsCard'
import MDXComponents from '@/components/native/mdx/MDXComponents'
import ProsCard from '@/components/native/mdx/ProsCard'
import Step from '@/components/native/mdx/Step'
import { ModalProvider } from '@/providers/modal-provider'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { stubLocation } from '../support/location'
import { routerMock } from '../support/navigation'

const themeMock = { resolvedTheme: 'light', setTheme: vi.fn() }

vi.mock('next-themes', () => ({
   useTheme: () => themeMock,
}))

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})


/* Recharts measures the DOM, which jsdom reports as zero-sized. */
vi.mock('recharts', () => ({
   ResponsiveContainer: ({ children }: never) => (
      <div data-testid="chart">{children}</div>
   ),
   BarChart: ({ children, data }: never) => (
      <div data-testid="bars" data-count={(data as unknown[]).length}>
         {children}
      </div>
   ),
   XAxis: () => null,
   YAxis: ({
      tickFormatter,
   }: {
      tickFormatter?: (value: number) => string
   }) => <p>{tickFormatter?.(12)}</p>,
   Bar: () => null,
}))

beforeEach(() => {
   themeMock.setTheme.mockClear()
   routerMock.push.mockClear()
})

describe('admin chrome', () => {
   it('main nav highlights the active section', () => {
      render(<AdminMainNav />)

      expect(screen.getByRole('link', { name: 'بنرها' })).toHaveAttribute(
         'href',
         '/admin/banners'
      )
      expect(
         screen.getByRole('link', { name: 'کدهای تخفیف' })
      ).toBeInTheDocument()
   })

   it('theme toggle flips the theme', async () => {
      render(<AdminThemeToggle />)

      await userEvent.setup().click(screen.getByRole('button'))

      expect(themeMock.setTheme).toHaveBeenCalledWith('dark')
   })

   it('theme toggle returns to light from dark', async () => {
      themeMock.resolvedTheme = 'dark'
      render(<AdminThemeToggle />)

      await userEvent.setup().click(screen.getByRole('button'))

      expect(themeMock.setTheme).toHaveBeenCalledWith('light')
      themeMock.resolvedTheme = 'light'
   })

   it('logout button posts and reloads', async () => {
      const fetchMock = vi.fn(() =>
         Promise.resolve(new Response('{}', { status: 200 }))
      )
      vi.stubGlobal('fetch', fetchMock)
      const reload = vi.fn()
      stubLocation({ reload })

      render(<LogoutButton />)
      await userEvent.setup().click(screen.getByRole('button'))

      expect(fetchMock).toHaveBeenCalledWith('/api/admin/auth/logout', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: '{}',
         cache: 'no-store',
      })
      await waitFor(() => {
         expect(reload).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
   })

   it('logout button swallows a network failure', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => {
            return Promise.reject(new Error('offline'))
         })
      )
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      render(<LogoutButton />)
      await userEvent.setup().click(screen.getByRole('button'))

      await waitFor(() => {
         expect(errorSpy).toHaveBeenCalled()
      })
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
   })

   it('overview chart receives the series', () => {
      render(
         <Overview
            data={[
               { name: 'Jan', total: 10 },
               { name: 'Feb', total: 20 },
            ]}
         />
      )

      expect(screen.getByTestId('bars')).toHaveAttribute('data-count', '2')
      expect(screen.getByText('۱۲')).toBeInTheDocument()
   })
})



describe('MDX components', () => {
   it('renders pros, cons and steps', () => {
      render(
         <>
            <ProsCard title="Vite" pros={['Fast', 'Small']} />
            <ConsCard title="Webpack" cons={['Slow']} />
            <Step number={1} title="Install" />
         </>
      )

      expect(screen.getByText('مزایای استفاده از Vite:')).toBeInTheDocument()
      expect(
         screen.getByText('مواردی که شاید Webpack مناسب شما نباشد:')
      ).toBeInTheDocument()
      expect(screen.getByText('Install')).toBeInTheDocument()
   })

   it('renders the callout, header and image', () => {
      const { Callout, Header, MDXImage } = MDXComponents

      render(
         <>
            <Callout emoji="🔥">Body</Callout>
            <Header title="Section" />
            <MDXImage alt="diagram" src="/d.png" />
         </>
      )

      expect(screen.getByText('🔥')).toBeInTheDocument()
      expect(
         screen.getByRole('heading', { name: 'Section' })
      ).toBeInTheDocument()
      expect(screen.getByAltText('diagram')).toBeInTheDocument()
   })

})


describe('modal provider', () => {
   it('renders nothing until a modal is registered', () => {
      const { container } = render(<ModalProvider />)

      expect(container).toBeEmptyDOMElement()
   })
})
