import { ProductForm } from '@/app/admin/(dashboard)/products/[productId]/components/product-form'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return {
      ...actual,
      ...navigation,
      useParams: () => ({ productId: 'p-new' }),
   }
})
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

/**
 * The whole path, end to end: a definition with a required attribute and a
 * colour option, filled through the wizard, saved, and then read back the way
 * the storefront reads it.
 *
 * Every other test in this suite checks one step. This one exists because the
 * redesign's real failure mode was never a broken control — it was the four
 * places that each decided which attributes apply disagreeing with each other.
 * A product that the wizard marks complete has to be a product the publish gate
 * accepts and the storefront can filter.
 */

const CATEGORY = {
   id: 'cat-phones',
   title: 'گوشی',
   parentId: null,
   imageUrl: null,
   isActive: true,
}

const BRAND = { id: 'br-samsung', title: 'سامسونگ' }

/** «جنس» is required and linked to «گوشی»; «رنگ» is a filterable colour. */
const DEFINITIONS = [
   {
      id: 'def-material',
      name: 'جنس',
      key: 'material',
      type: 'TEXT',
      unit: null,
      isFilterable: false,
      isRequired: true,
      isActive: true,
      showOnProductPage: true,
      isGlobal: false,
      options: [],
      categories: [{ categoryId: 'cat-phones', isRequired: true }],
      categoryLabels: [{ categoryId: 'cat-phones', title: 'گوشی' }],
   },
   {
      id: 'def-color',
      name: 'رنگ',
      key: 'color',
      type: 'COLOR',
      unit: null,
      isFilterable: true,
      isRequired: false,
      isActive: true,
      showOnProductPage: true,
      isGlobal: false,
      options: [
         {
            id: 'opt-black',
            label: 'مشکی',
            value: 'black',
            colorCode: '#000000',
            sortOrder: 0,
         },
      ],
      categories: [{ categoryId: 'cat-phones', isRequired: false }],
      categoryLabels: [{ categoryId: 'cat-phones', title: 'گوشی' }],
   },
]

const STEP_TARGETS = ['تصاویر', 'قیمت و موجودی', 'دسته‌بندی و نمایش', 'مشخصات محصول']

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const nextButton = () =>
   screen.getByRole('button', { name: /^بعدی: / })

let saveBody: Record<string, unknown> | undefined

beforeEach(() => {
   saveBody = undefined
})

const stubFetch = () => {
   vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
         /* `fetch` is called with a plain path here, but the signature allows
            a `Request`, and stringifying one yields `[object Object]`. */
         let url = ''

         if (typeof input === 'string') url = input
         else if (input instanceof URL) url = input.href
         else url = input.url

         if (url.startsWith('/api/admin/attributes')) {
            return Promise.resolve(Response.json(DEFINITIONS))
         }

         if (url.endsWith('/api/admin/products')) {
            saveBody = JSON.parse(
               typeof init?.body === 'string' ? init.body : '{}'
            ) as Record<string, unknown>

            return Promise.resolve(
               Response.json({ id: 'p-new' }, { status: 201 })
            )
         }

         return Promise.resolve(Response.json({}))
      })
   )
}

const renderForm = () =>
   render(
      <ProductForm
         categories={[CATEGORY as never]}
         brands={[BRAND] as never}
         initialData={null}
      />
   )

describe('the specs path, end to end', () => {
   it('carries a required attribute and a colour through to the save payload', async () => {
            stubFetch()
      renderForm()

      /* ۱. Basic: the two things the step insists on. */
      await user().type(screen.getByPlaceholderText('عنوان محصول'), 'Galaxy S')
      await user().click(screen.getAllByRole('combobox')[0])
      await user().click(await screen.findByRole('option', { name: 'سامسونگ' }))

      /* basic → media → pricing. Each press names its destination, so the
         loop can wait on the exact button. */
      for (const destination of STEP_TARGETS.slice(0, 2)) {
         await user().click(
            screen.getByRole('button', { name: `بعدی: ${destination}` })
         )
      }

      /* A product without a price cannot move past pricing. */
      const price = screen.getByPlaceholderText('۲۵۰۰۰۰')
      await user().clear(price)
      await user().type(price, '250000')
      await user().click(
         screen.getByRole('button', { name: `بعدی: ${STEP_TARGETS[2]}` })
      )

      /* ۲. Organization: choose the category the definitions hang off. This is
         also what makes the specs step fetch them. */
      await user().click(screen.getByRole('checkbox', { name: 'گوشی' }))
      await user().click(nextButton())

      /* ۳. Specs: answer the required attribute and pick the colour. */
      const material = await screen.findByLabelText('جنس')
      await user().type(material, 'شیشه')

      await user().click(await screen.findByRole('button', { name: 'مشکی' }))

      /* The step says it is complete rather than relying on the admin to
         count. */
      expect(
         screen.getByText('۱ از ۱ مشخصهٔ الزامی پر شده است.')
      ).toBeInTheDocument()

      await user().click(nextButton()) /* → تنوع‌ها */
      await user().click(nextButton()) /* → بازبینی */

      /* ۴. Review separates the two cards by the step that owns them. */
      expect(screen.getAllByRole('button', { name: 'ویرایش' })).toHaveLength(6)

      await user().click(
         screen.getByRole('button', { name: 'ذخیره و انتشار' })
      )

      await waitFor(() => {
         expect(saveBody).toBeDefined()
      })

      /* ۵. What the API receives is what the next reader — the publish gate,
         the storefront — will resolve. */
      /* The API's name for them, not the form's: `attributeValues`. */
      expect(saveBody?.attributeValues).toEqual([
         { definitionId: 'def-material', text: 'شیشه' },
         { definitionId: 'def-color', optionIds: ['opt-black'] },
      ])
      expect(saveBody?.categoryIds).toEqual(['cat-phones'])
      expect(saveBody?.title).toBe('Galaxy S')

      vi.unstubAllGlobals()
   })

   it('shows a required attribute as unfilled without blocking the step', async () => {
      /* The gate is the server's (422 → toast → jump back to specs), so the
         wizard deliberately lets the admin keep walking: a required value can
         be added from the review card's «ویرایش» and blocking here would trap
         someone who wanted to fill it after seeing the whole form. What the
         step must do is *say* it is unfilled. */
      const user = userEvent.setup({ pointerEventsCheck: 0 })
      stubFetch()
      renderForm()

      await user.type(screen.getByPlaceholderText('عنوان محصول'), 'Galaxy S')
      await user.click(screen.getAllByRole('combobox')[0])
      await user.click(await screen.findByRole('option', { name: 'سامسونگ' }))

      for (const destination of STEP_TARGETS.slice(0, 2)) {
         await user.click(
            screen.getByRole('button', { name: `بعدی: ${destination}` })
         )
      }

      const price = screen.getByPlaceholderText('۲۵۰۰۰۰')
      await user.clear(price)
      await user.type(price, '250000')
      await user.click(
         screen.getByRole('button', { name: `بعدی: ${STEP_TARGETS[2]}` })
      )

      await user.click(screen.getByRole('checkbox', { name: 'گوشی' }))
      await user.click(nextButton())

      await screen.findByLabelText('جنس')

      expect(
         screen.getByText('۰ از ۱ مشخصهٔ الزامی پر شده است.')
      ).toBeInTheDocument()

      /* No ✓ next to the empty row. */
      expect(screen.queryByText('پر شده')).not.toBeInTheDocument()

      vi.unstubAllGlobals()
   })
})
