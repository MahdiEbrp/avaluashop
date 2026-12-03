import { AddCategoryDialog } from '@/app/admin/(dashboard)/categories/components/add-category-dialog'
import { CategoriesManager } from '@/app/admin/(dashboard)/categories/components/categories-manager'
import { QuickEditDialog } from '@/app/admin/(dashboard)/categories/components/quick-edit-dialog'
import { CategoryTable } from '@/app/admin/(dashboard)/categories/components/table'
import { countCategoryNodes } from '@/lib/admin/categories'
import type { CategoryNode } from '@/lib/category-tree'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async () => {
   const navigation = await import('../support/navigation')

   return { ...navigation, useRouter: () => routerMock }
})
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const user = () => userEvent.setup({ pointerEventsCheck: 0 })

/** Desktop table — mobile cards render a duplicate interactive copy. */
const table = () => within(screen.getByRole('table'))

const node = (
   id: string,
   parentId: string | null,
   sortOrder: number,
   title: string,
   children: CategoryNode[] = [],
   extra: Partial<CategoryNode> = {}
): CategoryNode => ({
   id,
   title,
   description: null,
   image: null,
   parentId,
   sortOrder,
   isActive: true,
   productCount: 0,
   children,
   ...extra,
})

const twoRoots = (): CategoryNode[] => [
   node('r1', null, 0, 'ریشه یک', [
      node('c1', 'r1', 0, 'فرزند اول'),
      node('c2', 'r1', 1, 'فرزند دوم'),
   ]),
   node('r2', null, 1, 'ریشه دو'),
]

const flatOf = (tree: CategoryNode[]) => {
   const flat: {
      id: string
      title: string
      description: string | null
      image: string | null
      parentId: string | null
      sortOrder: number
      isActive: boolean
      productCount: number
   }[] = []
   const walk = (items: CategoryNode[]) => {
      for (const item of items) {
         flat.push(item)
         walk(item.children)
      }
   }
   walk(tree)
   return flat
}

const fetchMock = (responses: (() => Promise<Response>)[]) => {
   const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
      const next = responses.shift()
      if (!next) throw new Error('unexpected fetch call')
      return next()
   })
   vi.stubGlobal('fetch', fetch)
   return fetch
}
const okJson = () => Promise.resolve(Response.json({}, { status: 200 }))
const failJson = (status = 500) =>
   Promise.resolve(Response.json({}, { status }))

afterEach(() => {
   vi.unstubAllGlobals()
   vi.clearAllMocks()
})

describe('CategoryTable', () => {
   it('renders rows, and offers a filter reset when the tree is empty', () => {
      const { unmount } = render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(screen.getAllByText('ریشه یک').length).toBeGreaterThan(0)
      expect(screen.getAllByText('فرزند اول').length).toBeGreaterThan(0)
      expect(screen.getAllByText('ریشه دو').length).toBeGreaterThan(0)

      unmount()

      /* Filters that match nothing prune on the server; the tree renders
         the reset-empty state instead of the search-box-era message. */
      render(
         <CategoryTable
            tree={[]}
            hasActiveFilters
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(
         screen.getByText('دسته‌بندی‌ای پیدا نشد')
      ).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: /پاک‌کردن فیلترها/ })
      ).toHaveAttribute('href', '/admin/categories')
   })

   it('shows the plain empty state when nothing is stored yet', () => {
      render(
         <CategoryTable
            tree={[]}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(
         screen.getByText('هنوز دسته‌بندی‌ای ثبت نشده')
      ).toBeInTheDocument()
   })

   it('renders a pre-pruned tree keeping only matching branches', async () => {
      const onQuickEdit = vi.fn()
      const pruned = [
         node('r1', null, 0, 'ریشه یک', [node('c2', 'r1', 1, 'فرزند دوم')]),
      ]

      render(
         <CategoryTable
            tree={pruned}
            hasActiveFilters
            onQuickEdit={onQuickEdit}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(screen.getAllByText('فرزند دوم').length).toBeGreaterThan(0)
      expect(screen.queryAllByText('فرزند اول')).toHaveLength(0)
      /* Ancestor of the match stays visible as a container. */
      expect(screen.getAllByText('ریشه یک').length).toBeGreaterThan(0)

      await user().click(
         screen.getAllByRole('button', { name: 'ویرایش سریع' })[0]
      )

      expect(onQuickEdit).toHaveBeenCalledWith(
         expect.objectContaining({ id: 'r1' })
      )
   })

   it('collapses and expands a branch', async () => {
      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      await user().click(
         table().getAllByRole('button', { name: 'بستن شاخه' })[0]
      )

      expect(screen.queryAllByText('فرزند اول')).toHaveLength(0)

      await user().click(
         table().getAllByRole('button', { name: 'باز کردن شاخه' })[0]
      )

      expect(screen.getAllByText('فرزند اول').length).toBeGreaterThan(0)
   })

   it('reorders siblings by swapping sort keys', async () => {
      const fetch = fetchMock([okJson])
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      const moveDown = table().getAllByRole('button', {
         name: 'انتقال به پایین',
      })[0]

      await user().click(moveDown)

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      const body = JSON.parse(init?.body as string)
      expect(body.items).toEqual([
         { id: 'r1', parentId: null, sortOrder: 1 },
         { id: 'r2', parentId: null, sortOrder: 0 },
      ])
   })

   it('reorders nested children inside a parent branch', async () => {
      const fetch = fetchMock([okJson])
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      await user().click(
         table().getAllByRole('button', { name: 'انتقال به پایین' })[1]
      )

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      const body = JSON.parse(init?.body as string)
      expect(body.items).toEqual([
         { id: 'c1', parentId: 'r1', sortOrder: 1 },
         { id: 'c2', parentId: 'r1', sortOrder: 0 },
      ])
   })

   it('does nothing at the ends of the list', async () => {
      const fetch = fetchMock([])

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      const up = table().getAllByRole('button', { name: 'انتقال به بالا' })
      const down = table().getAllByRole('button', { name: 'انتقال به پایین' })

      /* First row cannot move up; the last row cannot move down. */
      const first = up[0]
      const lastDown = down.at(-1)

      if (!first || !lastDown) throw new Error('expected reorder buttons')
      await user().click(first)
      await user().click(lastDown)

      expect(fetch).not.toHaveBeenCalled()
   })

   it('keeps quiet state and shows a toast when the reorder fails', async () => {
      fetchMock([() => failJson()])
      const onChanged = vi.fn()
      const { toast } = await import('react-hot-toast')

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      await user().click(
         table().getAllByRole('button', { name: 'انتقال به پایین' })[0]
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(onChanged).not.toHaveBeenCalled()
   })

   it('toggles active state via the API', async () => {
      const fetch = fetchMock([okJson])
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      await user().click(table().getAllByRole('checkbox', { name: 'فعال' })[0])

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      const body = JSON.parse(init?.body as string)
      expect(body).toEqual({ isActive: false })
   })

   it('shows a toast when the active toggle fails', async () => {
      fetchMock([() => failJson()])
      const { toast } = await import('react-hot-toast')
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      await user().click(table().getAllByRole('checkbox', { name: 'فعال' })[0])

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(onChanged).not.toHaveBeenCalled()
   })

   it('deletes a node via the API', async () => {
      const fetch = fetchMock([okJson])
      const onDeleted = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={onDeleted}
            onChanged={vi.fn()}
         />
      )

      await user().click(screen.getAllByRole('button', { name: 'حذف' })[0])

      await waitFor(() => {
         expect(onDeleted).toHaveBeenCalled()
      })
      expect(fetch.mock.calls[0][0]).toContain(
         '/api/admin/categories/r1'
      )
   })

   it('shows a toast when the delete fails', async () => {
      fetchMock([() => failJson()])
      const { toast } = await import('react-hot-toast')
      const onDeleted = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={onDeleted}
            onChanged={vi.fn()}
         />
      )

      await user().click(screen.getAllByRole('button', { name: 'حذف' })[0])

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(onDeleted).not.toHaveBeenCalled()
   })

   it('forwards add-child requests to the parent id', async () => {
      const onAddChild = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={onAddChild}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      await user().click(
         screen.getAllByRole('button', { name: 'افزودن زیر‌دسته' })[0]
      )

      expect(onAddChild).toHaveBeenCalledWith('r1')
   })
})

describe('AddCategoryDialog', () => {
   const renderDialog = (
      overrides: Partial<Parameters<typeof AddCategoryDialog>[0]> = {}
   ) => {
      const props = {
         isOpen: true,
         parentId: null as string | null,
         parentTitle: null as string | null,
         onOpenChange: vi.fn(),
         onSaved: vi.fn(),
         ...overrides,
      }
      render(<AddCategoryDialog {...props} />)
      return props
   }

   it('creates a root category from the form', async () => {
      const fetch = fetchMock([okJson])
      const props = renderDialog()

      await user().type(
         screen.getByLabelText('عنوان دسته‌بندی'),
         'کفش ورزشی'
      )
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(props.onSaved).toHaveBeenCalled()
      })
      expect(props.onOpenChange).toHaveBeenCalledWith(false)
      const [url, init] = fetch.mock.calls[0]
      expect(url).toEqual('/api/admin/categories')
      expect(JSON.parse(init?.body as string)).toEqual({ title: 'کفش ورزشی' })
   })

   it('falls back to an empty parent name when none is provided', () => {
      renderDialog({ parentId: 'p1', parentTitle: null })

      expect(
         screen.getByRole('heading', { name: 'زیر‌دستهٔ «»' })
      ).toBeInTheDocument()
   })

   it('creates a child category with the parent id', async () => {
      const fetch = fetchMock([okJson])
      const props = renderDialog({ parentId: 'p1', parentTitle: 'کفش' })

      expect(
         screen.getByRole('heading', { name: /کفش/ })
      ).toBeInTheDocument()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'پیاده‌روی')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(props.onSaved).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      expect(JSON.parse(init?.body as string)).toEqual({
         title: 'پیاده‌روی',
         parentId: 'p1',
      })
   })

   it('saves on Enter', async () => {
      fetchMock([okJson])
      const props = renderDialog()

      const input = screen.getByLabelText('عنوان دسته‌بندی')

      await user().type(input, 'لباس{Enter}')

      await waitFor(() => {
         expect(props.onSaved).toHaveBeenCalled()
      })
   })

   it('rejects a too-short title without calling the API', async () => {
      const fetch = fetchMock([])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'ک')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      expect(toast.error).toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('reports duplicates with 409', async () => {
      fetchMock([() => failJson(409)])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'کفش')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('reports other failures generically', async () => {
      fetchMock([() => failJson(500)])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'کفش')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('closes without saving via the cancel button', async () => {
      const props = renderDialog()

      await user().click(screen.getByRole('button', { name: 'انصراف' }))

      expect(props.onOpenChange).toHaveBeenCalledWith(false)
   })

   it('resets the typed title when closed via Escape', async () => {
      const props = renderDialog()
      const input = screen.getByLabelText('عنوان دسته‌بندی')

      await user().type(input, 'کفش')
      expect(input).toHaveValue('کفش')

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      expect(props.onOpenChange).toHaveBeenCalledWith(false)
      expect(input).toHaveValue('')
   })
})

describe('QuickEditDialog', () => {
   const target = { id: 'q1', title: 'عنوان قدیم', description: 'توضیح قدیم', parentId: null }
   const renderDialog = (overrides: Partial<Parameters<typeof QuickEditDialog>[0]> = {}) => {
      const props = {
         target,
         onOpenChange: vi.fn(),
         onSaved: vi.fn(),
         ...overrides,
      }
      render(<QuickEditDialog {...props} />)
      return props
   }

   it('renders the target values and saves the edits', async () => {
      const fetch = fetchMock([okJson])
      const props = renderDialog()

      const title = screen.getByLabelText('عنوان دسته‌بندی')

      expect(title).toHaveValue('عنوان قدیم')

      await user().clear(title)
      await user().type(title, 'عنوان جدید')
      const description = screen.getByLabelText('توضیحات')

      await user().clear(description)
      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      await waitFor(() => {
         expect(props.onSaved).toHaveBeenCalled()
      })
      expect(props.onOpenChange).toHaveBeenCalledWith(false)
      const [url, init] = fetch.mock.calls[0]

      expect(url).toEqual('/api/admin/categories/q1')
      expect(JSON.parse(init?.body as string)).toEqual({
         title: 'عنوان جدید',
         description: null,
      })
   })

   it('keeps a non-empty trimmed description', async () => {
      const fetch = fetchMock([okJson])
      const props = renderDialog()

      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      await waitFor(() => {
         expect(props.onSaved).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]

      expect(JSON.parse(init?.body as string).description).toEqual('توضیح قدیم')
   })

   it('rejects a too-short title without calling the API', async () => {
      const fetch = fetchMock([])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()
      const title = screen.getByLabelText('عنوان دسته‌بندی')

      await user().clear(title)
      await user().type(title, 'ک')
      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      expect(toast.error).toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('reports duplicates with 409', async () => {
      fetchMock([() => failJson(409)])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()

      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('reports other failures generically', async () => {
      fetchMock([() => failJson(500)])
      const { toast } = await import('react-hot-toast')
      const props = renderDialog()

      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalled()
      })
      expect(props.onSaved).not.toHaveBeenCalled()
   })

   it('closes without saving via the cancel button', async () => {
      const props = renderDialog()

      await user().click(screen.getByRole('button', { name: 'انصراف' }))

      expect(props.onOpenChange).toHaveBeenCalledWith(false)
   })

   it('does not fetch while closed', () => {
      fetchMock([])

      render(<QuickEditDialog target={null} onOpenChange={vi.fn()} onSaved={vi.fn()} />)

      expect(screen.queryByLabelText('عنوان دسته‌بندی')).not.toBeInTheDocument()
   })
})

describe('CategoriesManager', () => {
   const renderManager = (tree = twoRoots()) =>
      render(
         <CategoriesManager
            tree={tree}
            flat={flatOf(tree)}
            visibleCount={countCategoryNodes(tree)}
            sort="default"
            hasActiveFilters={false}
         />
      )

   it('renders the stats and the tree', () => {
      renderManager()

      expect(screen.getAllByText('ریشه یک').length).toBeGreaterThan(0)
      expect(screen.getByText('کل دسته‌ها')).toBeInTheDocument()
      expect(screen.getByText('دسته‌های اصلی')).toBeInTheDocument()
   })

   it('opens the add dialog for a root category and refreshes on save', async () => {
      const fetch = fetchMock([okJson])

      renderManager()
      await user().click(
         screen.getByRole('button', { name: 'افزودن دسته‌بندی جدید' })
      )

      expect(
         screen.getByRole('heading', { name: 'دسته‌بندی اصلی جدید' })
      ).toBeInTheDocument()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'جدید')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      expect(JSON.parse(init?.body as string)).toEqual({ title: 'جدید' })
   })

   it('finds the title of a child behind a non-matching subtree', async () => {
      const fetch = fetchMock([okJson])

      renderManager()
      const addButtons = screen.getAllByRole('button', {
         name: 'افزودن زیر‌دسته',
      })

      /* c2 sits behind the c1 subtree: the search has to recurse through it. */
      await user().click(addButtons[2])

      expect(
         screen.getByRole('heading', { name: 'زیر‌دستهٔ «فرزند دوم»' })
      ).toBeInTheDocument()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'نوه')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]

      expect(JSON.parse(init?.body as string)).toEqual({
         title: 'نوه',
         parentId: 'c2',
      })
   })

   it('opens the add dialog for a child with the parent locked in', async () => {
      const fetch = fetchMock([okJson])

      renderManager()
      await user().click(
         screen.getAllByRole('button', { name: 'افزودن زیر‌دسته' })[1]
      )

      expect(
         screen.getByRole('heading', { name: 'زیر‌دستهٔ «فرزند اول»' })
      ).toBeInTheDocument()

      await user().type(screen.getByLabelText('عنوان دسته‌بندی'), 'نوه')
      await user().click(screen.getByRole('button', { name: 'ایجاد' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]
      expect(JSON.parse(init?.body as string)).toEqual({ title: 'نوه', parentId: 'c1' })
   })

   it('opens the quick-edit dialog from the tree and refreshes on save', async () => {
      const fetch = fetchMock([okJson])

      renderManager()
      await user().click(
         screen.getAllByRole('button', { name: 'ویرایش سریع' })[1]
      )

      const title = screen.getByLabelText('عنوان دسته‌بندی')

      expect(title).toHaveValue('فرزند اول')

      await user().clear(title)
      await user().type(title, 'فرزند تغییر کرده')
      await user().click(screen.getByRole('button', { name: 'ذخیره' }))

      await waitFor(() => {
         expect(routerMock.refresh).toHaveBeenCalled()
      })
      const [url] = fetch.mock.calls[0]

      expect(url).toEqual('/api/admin/categories/c1')
   })

   it('closes the quick-edit dialog via Escape', async () => {
      renderManager()
      await user().click(
         screen.getAllByRole('button', { name: 'ویرایش سریع' })[0]
      )

      expect(screen.getByRole('dialog')).toBeInTheDocument()

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      await waitFor(() => {
         expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
   })

   it('counts inactive categories in the warning stat', () => {
      const tree = twoRoots()

      tree[0].isActive = false
      renderManager(tree)

      expect(screen.getAllByText('غیرفعال').length).toBeGreaterThan(0)
   })
})

const listScope = () => within(screen.getByRole('list'))

describe('CategoryTable mobile cards', () => {
   it('collapses and expands a branch from the mobile cards', async () => {
      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      await user().click(listScope().getByRole('button', { name: 'بستن شاخه' }))

      expect(screen.queryAllByText('فرزند اول')).toHaveLength(0)

      await user().click(listScope().getByRole('button', { name: 'باز کردن شاخه' }))

      expect(screen.getAllByText('فرزند اول').length).toBeGreaterThan(0)
   })

   it('wires the mobile row actions and the description line', async () => {
      const fetch = fetchMock([okJson, okJson, okJson])
      const onQuickEdit = vi.fn()
      const onAddChild = vi.fn()
      const onDeleted = vi.fn()
      const onChanged = vi.fn()
      const described = twoRoots()

      const [child] = described[0].children

      if (child) {
         child.description = 'توضیح فرزند'
      }

      render(
         <CategoryTable
            tree={described}
            onQuickEdit={onQuickEdit}
            onAddChild={onAddChild}
            onDeleted={onDeleted}
            onChanged={onChanged}
         />
      )

      expect(listScope().getByText('توضیح فرزند')).toBeInTheDocument()

      await user().click(listScope().getAllByRole('button', { name: 'ویرایش سریع' })[0])

      expect(onQuickEdit).toHaveBeenCalledWith(
         expect.objectContaining({ id: 'r1' })
      )

      await user().click(listScope().getAllByRole('button', { name: 'افزودن زیر‌دسته' })[0])

      expect(onAddChild).toHaveBeenCalledWith('r1')

      await user().click(listScope().getAllByRole('button', { name: 'انتقال به پایین' })[0])

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })

      await user().click(listScope().getAllByRole('button', { name: 'حذف' })[0])

      await waitFor(() => {
         expect(onDeleted).toHaveBeenCalled()
      })

      await user().click(listScope().getAllByRole('checkbox', { name: 'فعال' })[0])

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalledTimes(2)
      })

      const urls = fetch.mock.calls.map((call) => call[0])

      expect(urls[0]).toBe('/api/admin/categories/reorder')
      expect(urls[1]).toBe('/api/admin/categories/r1')
      expect(urls[2]).toBe('/api/admin/categories/r1')
   })
})

describe('CategoryTable reorder regression', () => {
   it('reorders the second root sibling', async () => {
      const fetch = fetchMock([okJson])
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      const downButtons = table().getAllByRole('button', {
         name: 'انتقال به پایین',
      })

      /* Roots are rendered first: the second root's "down" is on the r2 row,
         which used to be unreachable because the search stopped after r1. */
      await user().click(downButtons.at(-1) as HTMLButtonElement)

      expect(fetch).not.toHaveBeenCalled()

      await user().click(
         table().getAllByRole('button', { name: 'انتقال به بالا' }).at(-1) as HTMLButtonElement
      )

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]

      expect(JSON.parse(init?.body as string).items).toEqual([
         { id: 'r2', parentId: null, sortOrder: 0 },
         { id: 'r1', parentId: null, sortOrder: 1 },
      ])
   })

   it('reorders the second nested child', async () => {
      const fetch = fetchMock([okJson])
      const onChanged = vi.fn()

      render(
         <CategoryTable
            tree={twoRoots()}
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={onChanged}
         />
      )

      /* c2 is the second child of r1; moving it up must work. */
      await user().click(
         table().getAllByRole('button', { name: 'انتقال به بالا' })[2]
      )

      await waitFor(() => {
         expect(onChanged).toHaveBeenCalled()
      })
      const [, init] = fetch.mock.calls[0]

      expect(JSON.parse(init?.body as string).items).toEqual([
         { id: 'c2', parentId: 'r1', sortOrder: 0 },
         { id: 'c1', parentId: 'r1', sortOrder: 1 },
      ])
   })
})

describe('CategoryTable sort handling', () => {
   it('hides the reorder buttons when the tree is sorted by title', () => {
      render(
         <CategoryTable
            tree={twoRoots()}
            sort="title"
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(
         screen.queryByRole('button', { name: 'انتقال به بالا' })
      ).not.toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: 'انتقال به پایین' })
      ).not.toBeInTheDocument()
   })

   it('keeps the reorder buttons in the default sort', () => {
      render(
         <CategoryTable
            tree={twoRoots()}
            sort="default"
            onQuickEdit={vi.fn()}
            onAddChild={vi.fn()}
            onDeleted={vi.fn()}
            onChanged={vi.fn()}
         />
      )

      expect(
         screen.getAllByRole('button', { name: 'انتقال به بالا' }).length
      ).toBeGreaterThan(0)
   })
})
