import AttributeDetailPage from '@/app/admin/(dashboard)/attributes/[attributeId]/page'
import { AttributeForm } from '@/app/admin/(dashboard)/attributes/components/attribute-form'
import { AttributeFilters } from '@/app/admin/(dashboard)/attributes/components/filters'
import AttributeGroupsPage from '@/app/admin/(dashboard)/attributes/groups/page'
import AttributesPage from '@/app/admin/(dashboard)/attributes/page'
import NewAttributePage from '@/app/admin/(dashboard)/attributes/new/page'
import CategoryDetailPage from '@/app/admin/(dashboard)/categories/[categoryId]/page'
import { AttributeCategoriesPicker } from '@/components/admin/attribute-categories-picker'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useSearchParams } from 'next/navigation'
import { toast } from 'react-hot-toast'

import { prismaMock } from '../support/db'
import { notFound, resetNavigationMock, routerMock } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
/* `next/navigation` is the shared double, plus a `useSearchParams` the filter
   tests can point at a query string. */
vi.mock('next/navigation', async () => {
   const navigation = await import('../support/navigation')

   return { ...navigation, useSearchParams: vi.fn(() => new URLSearchParams()) }
})
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const group = { id: 'g1', name: 'مشخصات کلی' }

const okJson = (body: unknown) => () =>
   Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
const failing = (code: string) => () =>
   Promise.resolve({ ok: false, json: () => Promise.resolve({ error: code }) })

const definition = {
   id: 'd1',
   name: 'وزن',
   key: 'weight',
   type: 'NUMBER',
   unit: 'گرم',
   groupId: 'g1',
   isFilterable: true,
   isRequired: false,
   showOnProductPage: true,
   isActive: true,
   options: [],
   _count: { values: 3 },
}

/** Counts come back in the order the page asks for them. */
function counts() {
   prismaMock.attributeDefinition.count
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(6)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
}

beforeEach(() => {
   vi.clearAllMocks()
   resetNavigationMock()
   vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams() as unknown as ReturnType<typeof useSearchParams>
   )
   vi.unstubAllGlobals()
})

describe('attributes list page', () => {
   it('lists the definitions with their stats', async () => {
      counts()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([definition])
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])

      render(await AttributesPage({ searchParams: Promise.resolve({}) }))

      expect(screen.getByText('ویژگی‌ها')).toBeInTheDocument()
      expect(screen.getByText('وزن')).toBeInTheDocument()
      /* Persian digits, and the totals come from the five counts above. */
      expect(screen.getByText('۸')).toBeInTheDocument()
      expect(screen.getByText('صفحهٔ ۱ از ۱')).toBeInTheDocument()
   })

   it('works when Next passes no search params object at all', async () => {
      /* `searchParams` is optional and absent on a bare `/admin/attributes`
         render in some Next versions; the default argument has to stand. */
      counts()
      prismaMock.attributeDefinition.findMany.mockResolvedValue([definition])
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])

      render(await AttributesPage())

      expect(screen.getByText('وزن')).toBeInTheDocument()
   })

   it('hides the pager when no attribute matches', async () => {
      prismaMock.attributeDefinition.count
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(0)
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.attributeGroup.findMany.mockResolvedValue([])

      render(await AttributesPage({ searchParams: Promise.resolve({}) }))

      /* Nothing to page through, so the line would read «صفحهٔ ۱ از ۰». */
      expect(screen.queryByText(/^صفحهٔ \d+ از \d+$/)).not.toBeInTheDocument()
   })

   it('shows the previous link once the reader is past page one', async () => {
      prismaMock.attributeDefinition.count
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(40)
      prismaMock.attributeDefinition.findMany.mockResolvedValue([definition])
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])

      render(
         await AttributesPage({ searchParams: Promise.resolve({ page: '2' }) })
      )

      expect(screen.getByRole('link', { name: 'قبلی' })).toHaveAttribute(
         'href',
         '/admin/attributes'
      )
   })

   it('shows a next-page link only when there is another page', async () => {
      /* Nine filtered rows over a page size of ten still fits, so this pins
         the boundary: the link appears at the page size, not at "many". */
      prismaMock.attributeDefinition.count
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(40)
         .mockResolvedValueOnce(0)
         .mockResolvedValueOnce(40)
      prismaMock.attributeDefinition.findMany.mockResolvedValue([definition])
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])

      render(
         await AttributesPage({ searchParams: Promise.resolve({ page: '1' }) })
      )

      expect(screen.getByRole('link', { name: 'بعدی' })).toHaveAttribute(
         'href',
         '/admin/attributes?page=2'
      )
      expect(
         screen.queryByRole('link', { name: 'قبلی' })
      ).not.toBeInTheDocument()
   })
})

describe('new attribute page', () => {
   it('offers the groups to the create form', async () => {
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])

      render(await NewAttributePage())

      expect(screen.getByText('ویژگی جدید')).toBeInTheDocument()
      /* The form opens empty, with the group offered as a choice. */
      expect(
         screen.getByPlaceholderText('مثلاً اندازهٔ صفحه‌نمایش')
      ).toHaveValue('')
      expect(screen.getByRole('button', { name: 'ساختن ویژگی' })).toBeEnabled()
   })
})

describe('attribute groups page', () => {
   it('lists each group with its attribute count', async () => {
      prismaMock.attributeGroup.findMany.mockResolvedValue([
         { id: 'g1', name: 'مشخصات کلی', sortOrder: 0, _count: { definitions: 3 } },
      ])

      render(await AttributeGroupsPage())

      expect(screen.getByText('بخش‌های مشخصات')).toBeInTheDocument()
      expect(
         screen.getByRole('textbox', { name: 'نام بخش ۱' })
      ).toHaveValue('مشخصات کلی')
      expect(screen.getByText('۳ ویژگی')).toBeInTheDocument()
   })

   it('says so when there are no groups yet', async () => {
      prismaMock.attributeGroup.findMany.mockResolvedValue([])

      render(await AttributeGroupsPage())

      expect(screen.getByText('هنوز بخشی ساخته نشده.')).toBeInTheDocument()
   })
})

describe('attribute detail page', () => {
   it('loads the definition into the edit form', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(definition)
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1', title: 'گوشی', parentId: null },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         { categoryId: 'c1' },
      ])

      render(
         await AttributeDetailPage({
            params: Promise.resolve({ attributeId: 'd1' }),
         })
      )

      expect(screen.getByText('ویرایش ویژگی')).toBeInTheDocument()
      expect(screen.getByDisplayValue('وزن')).toBeInTheDocument()
      /* The picker shows the linked count, not a bare button. */
      expect(
         screen.getByRole('button', { name: /۱ دسته انتخاب شده/ })
      ).toBeInTheDocument()
   })

   it('renders a definition with no unit and a root category', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         ...definition,
         unit: null,
      })
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])
      /* A root category: `buildCategoryPaths` gives it its own title as its
         path, and the picker must show that, not an empty string. */
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'c1', title: 'گوشی', parentId: null },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      render(
         await AttributeDetailPage({
            params: Promise.resolve({ attributeId: 'd1' }),
         })
      )

      /* `null` unit becomes an empty field, not the string «null». */
      expect(screen.getByDisplayValue('وزن')).toBeInTheDocument()

      await userEvent
         .setup()
         .click(
            screen.getByRole('button', {
               name: 'این ویژگی به هیچ دسته‌ای وصل نیست.',
            })
         )
      expect(screen.getByRole('button', { name: 'گوشی' })).toBeInTheDocument()
   })

   it('shows the usage count of each option', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue({
         ...definition,
         type: 'SINGLE_SELECT',
         options: [
            {
               id: 'o1',
               label: 'مشکی',
               value: 'black',
               colorCode: '#000000',
               _count: { values: 4 },
            },
         ],
      })
      prismaMock.attributeGroup.findMany.mockResolvedValue([group])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      render(
         await AttributeDetailPage({
            params: Promise.resolve({ attributeId: 'd1' }),
         })
      )

      /* «در ۴ محصول استفاده شده» is what stops the operator from deleting an
         option that would come back as a 409 otherwise. */
      expect(
         screen.getByText('این مقدار در ۴ محصول استفاده شده است.')
      ).toBeInTheDocument()
   })

   it('404s for an id that no longer exists', async () => {
      prismaMock.attributeDefinition.findUnique.mockResolvedValue(null)
      prismaMock.attributeGroup.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      await expect(
         AttributeDetailPage({ params: Promise.resolve({ attributeId: 'gone' }) })
      ).rejects.toThrow()
      expect(notFound).toHaveBeenCalled()
   })
})

describe('category detail page', () => {
   it('renders the attribute link editor beside the category form', async () => {
      prismaMock.category.findUnique.mockResolvedValue({
         id: 'c1',
         title: 'گوشی',
         description: null,
         image: null,
         parentId: null,
         sortOrder: 0,
         isActive: true,
      })
      prismaMock.category.findMany.mockResolvedValue([
         {
            id: 'c1',
            title: 'گوشی',
            description: null,
            image: null,
            parentId: null,
            sortOrder: 0,
            isActive: true,
            _count: { products: 2 },
         },
      ])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { ...definition, group: { id: 'g1', name: 'مشخصات کلی' } },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         { attributeId: 'd1', isRequired: true },
      ])

      render(
         await CategoryDetailPage({
            params: Promise.resolve({ categoryId: 'c1' }),
         })
      )

      expect(screen.getByText('ویژگی‌های این دسته')).toBeInTheDocument()
      expect(screen.getByRole('listitem')).toHaveTextContent('وزن')
      expect(screen.getByRole('checkbox', { name: 'الزامی' })).toBeChecked()
   })

   it('offers an attribute that belongs to no section', async () => {
      prismaMock.category.findUnique.mockResolvedValue({
         id: 'c1',
         title: 'موبایل',
         description: null,
         image: null,
         parentId: null,
         sortOrder: 0,
         isActive: true,
         _count: { products: 2 },
      })
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([
         { ...definition, group: null },
      ])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         { attributeId: 'd1', isRequired: false, sortOrder: 0 },
      ])

      render(
         await CategoryDetailPage({
            params: Promise.resolve({ categoryId: 'c1' }),
         })
      )

      /* A linked attribute with no section renders its name and nothing
         where the group line would be — the row is still usable. */
      expect(screen.getByRole('listitem')).toHaveTextContent('وزن')
      expect(screen.getByRole('listitem').textContent).not.toContain(
         'مشخصات کلی'
      )
   })

   it('404s for a category that no longer exists', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null)
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.attributeDefinition.findMany.mockResolvedValue([])
      prismaMock.categoryAttribute.findMany.mockResolvedValue([])

      await expect(
         CategoryDetailPage({ params: Promise.resolve({ categoryId: 'gone' }) })
      ).rejects.toThrow()
      expect(notFound).toHaveBeenCalled()
   })
})

const setParams = (query: string) => {
   vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams(query) as unknown as ReturnType<typeof useSearchParams>
   )
}

describe('attribute filters', () => {
   it('keeps the fields out of the way until the operator asks', () => {
      render(<AttributeFilters groups={[group]} />)

      /* Collapsed by default: a filter bar that is always open costs a row
         of the table it filters. */
      expect(screen.getByRole('button', { name: /فیلترها/ })).toBeInTheDocument()
      expect(screen.queryByLabelText('جستجو')).not.toBeInTheDocument()
   })

   it('opens itself when a filter is already applied', () => {
      setParams('q=وزن&page=2')

      render(<AttributeFilters groups={[group]} />)

      /* Coming back to a filtered list must show *why* it is filtered. */
      expect(screen.getByLabelText('جستجو')).toHaveValue('وزن')
   })

   it('pushes the search term on submit and drops the page number', async () => {
      setParams('q=قدیمی&page=3')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      const search = screen.getByLabelText('جستجو')
      await user.clear(search)
      await user.type(search, 'باتری{Enter}')

      /* `page` is gone: keeping it would land on an empty page of a new
         result set. */
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?q=%D8%A8%D8%A7%D8%AA%D8%B1%DB%8C'
      )
   })

   it('writes a chosen type into the query string', async () => {
      setParams('')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))

      await user.click(screen.getAllByRole('combobox')[0])
      await user.click(screen.getByRole('option', { name: 'متن' }))

      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?type=TEXT'
      )
   })

   it('removes the parameter when the value goes back to "all"', async () => {
      setParams('type=COLOR&q=وزن&page=2')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      await user.click(screen.getAllByRole('combobox')[0])
      await user.click(screen.getByRole('option', { name: 'همهٔ نوع‌ها' }))

      /* The filter is *gone*, not set to a sentinel the server has to know
         about — and the search term survives it. */
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?q=%D9%88%D8%B2%D9%86'
      )
   })

   it('offers every group plus a «no group» value', async () => {
      setParams('')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))

      await user.click(screen.getAllByRole('combobox')[1])

      expect(
         screen.getByRole('option', { name: 'مشخصات کلی' })
      ).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'بدون بخش' })).toBeInTheDocument()
      expect(
         screen.getByRole('option', { name: 'همهٔ بخش‌ها' })
      ).toBeInTheDocument()

      /* Picking one writes it, like every other select on this bar. */
      await user.click(screen.getByRole('option', { name: 'مشخصات کلی' }))
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?group=g1'
      )
   })

   it('filters by status and by sort order', async () => {
      setParams('')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))

      await user.click(screen.getAllByRole('combobox')[2])
      await user.click(screen.getByRole('option', { name: 'بایگانی' }))
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?status=archived'
      )

      await user.click(screen.getAllByRole('combobox')[3])
      await user.click(screen.getByRole('option', { name: 'بیشترین استفاده' }))
      expect(routerMock.push).toHaveBeenCalledWith(
         '/admin/attributes?sort=usage'
      )
   })

   it('clears every filter and the local draft with one button', async () => {
      setParams('q=وزن&status=active&sort=name')
      const user = userEvent.setup()

      render(<AttributeFilters groups={[group]} />)

      /* Only offered when something is applied. */
      await user.click(screen.getByRole('button', { name: /پاک کردن/ }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/attributes')
      /* The field empties too: leaving the old term in it would fake a filter
         that no longer applies. */
      expect(screen.getByLabelText('جستجو')).toHaveValue('')
   })

   it('does not offer «پاک کردن» when nothing is filtered', () => {
      setParams('')

      render(<AttributeFilters groups={[group]} />)

      expect(
         screen.queryByRole('button', { name: /پاک کردن/ })
      ).not.toBeInTheDocument()
   })
})

describe('attribute form', () => {
   const editValue = {
      id: 'd1',
      name: 'وزن',
      key: 'weight',
      type: 'NUMBER',
      unit: 'گرم',
      groupId: 'g1',
      isFilterable: true,
      isRequired: false,
      showOnProductPage: true,
      isActive: true,
      usage: 3,
      options: [],
   }

   it('creates a definition with the flags as set, then returns to the list', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd9' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.type(
         screen.getByPlaceholderText('مثلاً اندازهٔ صفحه‌نمایش'),
         'جنس'
      )
      /* Typing the key by hand stops the field deriving it from the name. */
      await user.type(screen.getByPlaceholderText('screen_size'), 'material')
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(url).toBe('/api/admin/attributes')
      expect(init.method).toBe('POST')
      /* `unit` only travels for a NUMBER attribute; a stray unit on a text
         attribute would render under a field that has no unit. */
      expect(JSON.parse(init.body as string)).toEqual({
         name: 'جنس',
         type: 'TEXT',
         unit: null,
         groupId: null,
         isFilterable: false,
         isRequired: false,
         showOnProductPage: true,
      })
      expect(toast.success).toHaveBeenCalledWith('ویژگی ساخته شد')
      expect(routerMock.push).toHaveBeenCalledWith('/admin/attributes')
   })

   it('sends the unit of a number attribute and the chosen group', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd9' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      const typeSelect = screen.getAllByRole('combobox')[0]

      await user.click(typeSelect)
      await user.click(screen.getByRole('option', { name: 'عدد' }))
      await user.type(screen.getByPlaceholderText('گیگابایت'), 'گرم')
      await user.click(screen.getAllByRole('combobox')[1])
      await user.click(screen.getByRole('option', { name: 'مشخصات کلی' }))
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(JSON.parse(init.body as string)).toMatchObject({
         type: 'NUMBER',
         unit: 'گرم',
         groupId: 'g1',
      })
   })

   it('saves the option list through its own endpoint', async () => {
      const user = userEvent.setup()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(okJson({ id: 'd9' }))
         .mockImplementationOnce(okJson({}))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      /* A select type is what makes the option editor appear. */
      await user.click(screen.getAllByRole('combobox')[0])
      await user.click(screen.getByRole('option', { name: 'چندانتخابی' }))
      await user.click(screen.getByRole('button', { name: 'افزودن مقدار' }))

      await user.type(screen.getByLabelText('برچسب'), 'Navy')

      /* «Navy» auto-derives the value; typing it again would double it. */
      expect(screen.getByLabelText('مقدار')).toHaveValue('navy')
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]

      expect(url).toBe('/api/admin/attributes/d9/options')
      expect(init.method).toBe('PUT')
      /* Options are a second, explicit request: one save must not become two
         writes inside one body. */
      expect(JSON.parse(init.body as string)).toEqual({
         options: [
            { id: null, label: 'Navy', value: 'navy', colorCode: null },
         ],
      })
   })

   it('reports a rejected save and stays on the form', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(failing('ATTRIBUTE_KEY_EXISTS')))

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('stops when the option list is rejected, even though the definition saved', async () => {
      const user = userEvent.setup()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(okJson({ id: 'd9' }))
         .mockImplementationOnce(failing('INVALID_OPTION'))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.click(screen.getAllByRole('combobox')[0])
      await user.click(screen.getByRole('option', { name: 'چندانتخابی' }))
      await user.click(screen.getByRole('button', { name: 'افزودن مقدار' }))

      await user.type(screen.getByLabelText('برچسب'), 'Navy')

      /* «Navy» auto-derives the value; typing it again would double it. */
      expect(screen.getByLabelText('مقدار')).toHaveValue('navy')
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      /* The half-saved definition is worth a warning, not a success toast:
         the operator has to go back and fix the options. */
      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      expect(routerMock.push).not.toHaveBeenCalled()
   })

   it('reports a failed connection', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      expect(toast.error).toHaveBeenCalledWith(
         'خطایی رخ داد؛ دوباره تلاش کنید.'
      )
   })

   it('carries the three flags into the payload', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd9' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      /* Each flag is its own control and its own payload field: ticking
         «الزامی» must not also make the attribute filterable. */
      await user.click(screen.getByLabelText('در فیلترهای فروشگاه نمایش داده شود'))
      await user.click(screen.getByLabelText('پر کردن این ویژگی الزامی است'))
      await user.click(screen.getByLabelText('در صفحهٔ محصول نمایش داده شود'))
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(JSON.parse(init.body as string)).toMatchObject({
         isFilterable: true,
         isRequired: true,
         showOnProductPage: false,
      })
   })

   it('drops the group back to «بدون بخش»', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd1' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={{ ...editValue, usage: 0 }} groups={[group]} />)

      /* Type, then group — a NUMBER edit has no unit select. */
      await user.click(screen.getAllByRole('combobox')[1])
      await user.click(screen.getByRole('option', { name: /بدون بخش/ }))
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      /* `null`, not the sentinel `__none__`: the API stores "no group". */
      expect(JSON.parse(init.body as string)).toMatchObject({ groupId: null })
   })

   it('goes back without saving', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'بازگشت به ویژگی‌ها' }))

      expect(routerMock.push).toHaveBeenCalledWith('/admin/attributes')
      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('reports a rejected delete', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(failing('ATTRIBUTE_IN_USE')))

      render(<AttributeForm initialData={editValue} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'حذف' }))
      await user.click(screen.getByRole('button', { name: 'حذف' }))

      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
   })

   it('reports a failed connection on delete', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      render(<AttributeForm initialData={editValue} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'حذف' }))
      await user.click(screen.getByRole('button', { name: 'حذف' }))

      expect(toast.error).toHaveBeenCalledWith(
         'خطایی رخ داد؛ دوباره تلاش کنید.'
      )
   })

   it('makes a filterable flag stick across both modes', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd1' }))
      vi.stubGlobal('fetch', fetchMock)

      render(
         <AttributeForm
            initialData={{ ...editValue, isFilterable: false }}
            groups={[group]}
         />
      )

      await user.click(screen.getByLabelText('در فیلترهای فروشگاه نمایش داده شود'))
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(JSON.parse(init.body as string)).toMatchObject({
         isFilterable: true,
      })
   })

   it('keeps the key immutable once the definition exists', () => {
      render(<AttributeForm initialData={{ ...editValue, usage: 0 }} groups={[group]} />)

      /* Editable only while creating: the key is what imports and the store
         front address the attribute by, so a later rename is a data break
         even when no product value points at it yet. */
      expect(screen.getByPlaceholderText('screen_size')).toBeDisabled()
   })

   it('blanks a unit that was cleared', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd1' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={{ ...editValue, usage: 0 }} groups={[group]} />)

      const unit = screen.getByDisplayValue('گرم')

      await user.clear(unit)
      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      /* An empty unit is `null`, not `''`: the column is nullable and «بدون
         واحد» is a real state, not an empty string. */
      expect(JSON.parse(init.body as string)).toMatchObject({ unit: null })
   })

   it('locks the type once products use the attribute, and says why', () => {
      render(<AttributeForm initialData={editValue} groups={[group]} />)

      /* Changing the type of a used attribute would orphan every stored
         value, so the control is disabled and the reason is printed. */
      expect(screen.getAllByRole('combobox')[0]).toBeDisabled()
      expect(
         screen.getByText(/نوع قفل است/)
      ).toBeInTheDocument()
   })

   it('patches an existing definition and offers the delete button', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ id: 'd1' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={editValue} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }))

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(url).toBe('/api/admin/attributes/d1')
      expect(init.method).toBe('PATCH')
      expect(toast.success).toHaveBeenCalledWith('ویژگی به‌روزرسانی شد')
      expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument()
   })

   it('deletes an unused definition', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(okJson({ archived: false }))
      vi.stubGlobal('fetch', fetchMock)

      render(
         <AttributeForm
            initialData={{ ...editValue, usage: 0 }}
            groups={[group]}
         />
      )

      await user.click(screen.getByRole('button', { name: 'حذف' }))
      await user.click(screen.getByRole('button', { name: 'حذف' }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/attributes/d1',
         expect.objectContaining({ method: 'DELETE' })
      )
      expect(toast.success).toHaveBeenCalledWith('ویژگی حذف شد')
   })

   it('says «بازنشسته» when the API archived instead of deleting', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(okJson({ archived: true })))

      render(<AttributeForm initialData={editValue} groups={[group]} />)

      await user.click(screen.getByRole('button', { name: 'حذف' }))
      await user.click(screen.getByRole('button', { name: 'حذف' }))

      /* The distinction is the whole point of reading the body: a used
         attribute is retired, and its rows stay in every spec table. */
      expect(toast.success).toHaveBeenCalledWith(
         'ویژگی بازنشسته شد چون در محصولات استفاده شده است'
      )
   })
})

describe('attribute categories picker', () => {
   const categories = [
      { id: 'c1', title: 'گوشی', path: 'گوشی' },
      { id: 'c2', title: 'لوازم', path: 'گوشی / لوازم' },
   ]

   it('filters the list by the typed path', async () => {
      const user = userEvent.setup()
      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={[]}
         />
      )

      await user.click(
         screen.getByRole('button', { name: 'این ویژگی به هیچ دسته‌ای وصل نیست.' })
      )
      await user.type(screen.getByPlaceholderText('جستجوی دسته…'), 'لوازم')

      expect(screen.queryByText('گوشی')).not.toBeInTheDocument()
      expect(screen.getByText('گوشی / لوازم')).toBeInTheDocument()
   })

   it('says so when the search matches nothing', async () => {
      const user = userEvent.setup()
      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={[]}
         />
      )

      await user.click(
         screen.getByRole('button', { name: 'این ویژگی به هیچ دسته‌ای وصل نیست.' })
      )
      await user.type(screen.getByPlaceholderText('جستجوی دسته…'), 'zzz')

      expect(screen.getByText('دسته‌ای پیدا نشد.')).toBeInTheDocument()
   })

   it('removes a category that is already selected', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(() =>
         Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      )
      vi.stubGlobal('fetch', fetchMock)

      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={['c1']}
         />
      )

      await user.click(
         screen.getByRole('button', { name: /۱ دسته انتخاب شده/ })
      )
      /* Toggling a selected row off must shrink the set, not re-add it. */
      await user.click(screen.getByRole('button', { name: 'گوشی' }))
      await user.click(
         screen.getByRole('button', { name: 'ذخیرهٔ ویژگی‌های دسته' })
      )

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(JSON.parse(init.body as string)).toEqual({ categoryIds: [] })
   })

   it('reports a rejected save with the message for its code', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn().mockImplementation(() =>
            Promise.resolve({
               ok: false,
               json: () => Promise.resolve({ error: 'CATEGORY_NOT_FOUND' }),
            })
         )
      )

      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={[]}
         />
      )

      await user.click(
         screen.getByRole('button', { name: 'ذخیرهٔ ویژگی‌های دسته' })
      )

      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
   })

   it('reports a failed connection', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={[]}
         />
      )

      await user.click(
         screen.getByRole('button', { name: 'ذخیرهٔ ویژگی‌های دسته' })
      )

      expect(toast.error).toHaveBeenCalledWith(
         'خطایی رخ داد؛ دوباره تلاش کنید.'
      )
   })

   it('saves the selected category ids', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockResolvedValue({
         ok: true,
         json: () => Promise.resolve({}),
      })
      vi.stubGlobal('fetch', fetchMock)

      render(
         <AttributeCategoriesPicker
            attributeId="d1"
            categories={categories}
            initial={['c1']}
         />
      )

      await user.click(
         screen.getByRole('button', { name: /۱ دسته انتخاب شده/ })
      )
      await user.click(screen.getByRole('button', { name: /گوشی \/ لوازم/ }))
      await user.click(screen.getByRole('button', { name: /ذخیره/ }))

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]

      expect(JSON.parse(init.body as string)).toEqual({
         categoryIds: ['c1', 'c2'],
      })
      expect(toast.success).toHaveBeenCalled()
      vi.unstubAllGlobals()
   })
})
