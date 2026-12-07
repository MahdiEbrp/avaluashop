import ConsCard from '@/components/native/mdx/ConsCard'
import MDXComponents from '@/components/native/mdx/MDXComponents'
import ProsCard from '@/components/native/mdx/ProsCard'
import Step from '@/components/native/mdx/Step'
import { ModalProvider } from '@/providers/modal-provider'
import { render, screen } from '@testing-library/react'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})


beforeEach(() => {
   routerMock.push.mockClear()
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
      expect(screen.getByAltText('diagram').parentElement).toHaveClass('relative', 'aspect-video')
   })

})


describe('modal provider', () => {
   it('renders nothing until a modal is registered', () => {
      const { container } = render(<ModalProvider />)

      expect(container).toBeEmptyDOMElement()
   })
})
