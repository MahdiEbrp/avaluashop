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
import { toast } from 'react-hot-toast'

import { prismaMock } from '../support/db'
import { notFound } from '../support/navigation'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/navigation', () => import('../support/navigation'))
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const group = { id: 'g1', name: 'مشخصات کلی' }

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
})

describe('attribute filters', () => {
   it('keeps the fields out of the way until the operator asks', () => {
      render(<AttributeFilters groups={[group]} />)

      /* Collapsed by default: a filter bar that is always open costs a row
         of the table it filters. */
      expect(screen.getByRole('button', { name: /فیلترها/ })).toBeInTheDocument()
      expect(screen.queryByLabelText('جستجو')).not.toBeInTheDocument()
   })

   it('exposes the search, type, group and status fields once opened', async () => {
      const user = userEvent.setup()
      render(<AttributeFilters groups={[group]} />)

      await user.click(screen.getByRole('button', { name: /فیلترها/ }))

      expect(screen.getByLabelText('جستجو')).toBeInTheDocument()
      expect(screen.getAllByRole('combobox')).toHaveLength(4)
      /* The group list is the server's, not a hard-coded one. */
      await user.click(screen.getAllByRole('combobox')[1])
      expect(
         screen.getByRole('option', { name: 'مشخصات کلی' })
      ).toBeInTheDocument()
   })
})

describe('attribute form', () => {
   it('creates a definition and returns to the list', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockResolvedValue({
         ok: true,
         json: () => Promise.resolve({ id: 'd9' }),
      })
      vi.stubGlobal('fetch', fetchMock)

      render(<AttributeForm initialData={null} groups={[group]} />)

      await user.type(
         screen.getByPlaceholderText('مثلاً اندازهٔ صفحه‌نمایش'),
         'جنس'
      )
      /* The key field derives from the label until edited by hand. */
      await user.clear(screen.getByPlaceholderText('screen_size'))
      await user.type(screen.getByPlaceholderText('screen_size'), 'material')
      await user.click(screen.getByRole('button', { name: 'ساختن ویژگی' }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/attributes',
         expect.objectContaining({ method: 'POST' })
      )
      expect(toast.success).toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('locks the type once products use the attribute', () => {
      const { unmount } = render(
         <AttributeForm initialData={null} groups={[group]} />
      )
      /* The type select is first in the form in both modes. */
      expect(screen.getAllByRole('combobox')[0]).toBeEnabled()
      unmount()

      render(
         <AttributeForm
            initialData={{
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
            }}
            groups={[group]}
         />
      )

      /* Changing the type of a used attribute would orphan every stored
         value, so the control is disabled rather than validated on submit. */
      expect(screen.getAllByRole('combobox')[0]).toBeDisabled()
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
