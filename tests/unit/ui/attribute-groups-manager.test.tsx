import {
   GroupManager,
   type GroupRow,
} from '@/app/admin/(dashboard)/attributes/groups/components/group-manager'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'react-hot-toast'

import { resetNavigationMock, routerMock } from '../support/navigation'

vi.mock('next/navigation', () => import('../support/navigation'))
vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const groups: GroupRow[] = [
   { id: 'g1', name: 'مشخصات کلی', sortOrder: 0, count: 3 },
   { id: 'g2', name: 'باتری', sortOrder: 1, count: 1 },
]

const ok = (body: unknown = {}) => () =>
   Promise.resolve({ ok: true, json: () => Promise.resolve(body) })

const fails = (code: string) => () =>
   Promise.resolve({
      ok: false,
      json: () => Promise.resolve({ error: code }),
   })

beforeEach(() => {
   vi.clearAllMocks()
   resetNavigationMock()
   vi.unstubAllGlobals()
})

describe('GroupManager', () => {
   it('lists the sections in order with their counts', () => {
      render(<GroupManager groups={groups} />)

      const rows = screen.getAllByRole('listitem')

      /* The name lives in a text field, not in the row's text: it is the
         editable draft, and the count is the only static text beside it. */
      expect(within(rows[0]).getByRole('textbox')).toHaveValue('مشخصات کلی')
      expect(rows[0]).toHaveTextContent('۳ ویژگی')
      expect(within(rows[1]).getByRole('textbox')).toHaveValue('باتری')
   })

   it('says so when there are no sections yet', () => {
      render(<GroupManager groups={[]} />)

      expect(
         screen.getByText('هنوز بخشی ساخته نشده.')
      ).toBeInTheDocument()
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
   })

   it('creates a section and appends it to the list', async () => {
      const user = userEvent.setup()
      const fetchMock = vi
         .fn()
         .mockImplementation(ok({ id: 'g9', name: 'دوربین', count: 0 }))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      await user.type(
         screen.getByPlaceholderText('مثلاً مشخصات کلی'),
         'دوربین'
      )
      await user.click(screen.getByRole('button', { name: /افزودن بخش/ }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/attribute-groups',
         expect.objectContaining({ method: 'POST' })
      )
      /* The new row arrives without a refetch, and the input is cleared so
         the same name cannot be submitted twice by a second click. */
      expect(screen.getAllByRole('listitem')).toHaveLength(3)
      expect(screen.getByDisplayValue('دوربین')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('مثلاً مشخصات کلی')).toHaveValue('')
      expect(toast.success).toHaveBeenCalledWith('بخش ساخته شد')
      expect(routerMock.refresh).toHaveBeenCalled()
   })

   it('creates from the keyboard as well as the button', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
         'fetch',
         vi.fn().mockImplementation(ok({ id: 'g9', name: 'دوربین', count: 0 }))
      )

      render(<GroupManager groups={[]} />)

      const input = screen.getByPlaceholderText('مثلاً مشخصات کلی')

      await user.type(input, 'دوربین{Enter}')

      expect(screen.getAllByRole('listitem')).toHaveLength(1)
   })

   it('will not submit a blank name', () => {
      render(<GroupManager groups={[]} />)

      /* Disabled rather than validated on submit: an empty name has no
         server-side meaning, and a 422 toast for it is noise. */
      expect(screen.getByRole('button', { name: /افزودن بخش/ })).toBeDisabled()
   })

   it('keeps the draft when the create is rejected', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(fails('ATTRIBUTE_KEY_EXISTS')))

      render(<GroupManager groups={[]} />)

      await user.type(screen.getByPlaceholderText('مثلاً مشخصات کلی'), 'تکراری{Enter}')

      expect(toast.error).toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      /* The name stays in the field: retyping it after a 409 is the one thing
         the operator should not have to do. */
      expect(screen.getByPlaceholderText('مثلاً مشخصات کلی')).toHaveValue(
         'تکراری'
      )
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
   })

   it('reports a failed connection on create', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

      render(<GroupManager groups={[]} />)

      await user.type(screen.getByPlaceholderText('مثلاً مشخصات کلی'), 'دوربین{Enter}')

      expect(toast.error).toHaveBeenCalledWith(
         'خطایی رخ داد؛ دوباره تلاش کنید.'
      )
   })

   it('defaults a created section to a zero count when the API omits it', async () => {
      const user = userEvent.setup()
      /* The POST returns the row without `count`; the list still has to
         render it rather than print "undefined ویژگی". */
      vi.stubGlobal(
         'fetch',
         vi.fn().mockImplementation(ok({ id: 'g9', name: 'دوربین' }))
      )

      render(<GroupManager groups={[]} />)

      await user.type(screen.getByPlaceholderText('مثلاً مشخصات کلی'), 'دوربین{Enter}')

      expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('۰ ویژگی')
   })

   it('renames a section and shows the new name', async () => {
      const user = userEvent.setup()
      const fetchMock = vi
         .fn()
         .mockImplementation(ok({ id: 'g1', name: 'مشخصات فیزیکی' }))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      const row = screen.getAllByRole('listitem')[0]
      const nameField = within(row).getByRole('textbox')

      /* The save button is dead until the draft actually differs. */
      expect(within(row).getByRole('button', { name: 'ذخیره ۱' })).toBeDisabled()

      await user.clear(nameField)
      await user.type(nameField, 'مشخصات فیزیکی')
      await user.click(within(row).getByRole('button', { name: 'ذخیره ۱' }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/attribute-groups/g1',
         expect.objectContaining({ method: 'PATCH' })
      )
      expect(screen.getByDisplayValue('مشخصات فیزیکی')).toBeInTheDocument()
      expect(toast.success).toHaveBeenCalledWith('بخش به‌روزرسانی شد')
   })

   it('restores the old name when the rename is rejected', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(fails('ATTRIBUTE_KEY_EXISTS')))

      render(<GroupManager groups={groups} />)

      const row = screen.getAllByRole('listitem')[0]
      const nameField = within(row).getByRole('textbox')

      await user.clear(nameField)
      await user.type(nameField, 'اسم جدید')
      await user.click(within(row).getByRole('button', { name: 'ذخیره ۱' }))

      /* The field cannot keep a name the server refused, or the page would
         show a section that does not exist under that name. */
      expect(within(row).getByRole('textbox')).toHaveValue('مشخصات کلی')
      expect(toast.success).not.toHaveBeenCalled()
   })

   it('does nothing when the name is unchanged', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(ok({}))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      const row = screen.getAllByRole('listitem')[0]

      await user.click(within(row).getByRole('button', { name: 'ذخیره ۱' }))

      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('persists the whole order after a move', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(ok({}))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      await user.click(screen.getByRole('button', { name: 'بالا بردن ۲' }))

      /* Every row is patched with the position it now holds: sending only the
         moved row would leave two rows claiming the same slot. */
      const patches = fetchMock.mock.calls.filter(
         ([, init]) => (init as RequestInit).method === 'PATCH'
      )

      expect(patches).toHaveLength(2)
      expect(JSON.parse((patches[0][1] as RequestInit).body as string)).toEqual({
         sortOrder: 0,
      })
      expect(patches[0][0]).toBe('/api/admin/attribute-groups/g2')
      /* Scoped to the rows: the first textbox on the page is the «add a
         section» field above the list. */
      expect(
         within(screen.getAllByRole('listitem')[0]).getByRole('textbox')
      ).toHaveValue('باتری')
   })

   it('disables the ends of the list', () => {
      render(<GroupManager groups={groups} />)

      expect(screen.getByRole('button', { name: 'بالا بردن ۱' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'پایین آوردن ۲' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'بالا بردن ۲' })).toBeEnabled()
   })

   it('asks before deleting, and says where the attributes go', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(ok({}))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      await user.click(screen.getByRole('button', { name: 'حذف بخش ۱' }))

      expect(screen.getByText('حذف بخش؟')).toBeInTheDocument()
      expect(
         screen.getByText(
            'ویژگی‌های این بخش حذف نمی‌شوند؛ به «سایر مشخصات» منتقل می‌شوند.'
         )
      ).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'حذف بخش' }))

      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/attribute-groups/g1',
         expect.objectContaining({ method: 'DELETE' })
      )
      expect(screen.queryByText('مشخصات کلی')).not.toBeInTheDocument()
      expect(toast.success).toHaveBeenCalledWith(
         'بخش حذف شد و ویژگی‌هایش به «سایر مشخصات» رفتند'
      )
   })

   it('clears the delete target when the dialog is dismissed with Escape', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockImplementation(ok({}))
      vi.stubGlobal('fetch', fetchMock)

      render(<GroupManager groups={groups} />)

      await user.click(screen.getByRole('button', { name: 'حذف بخش ۱' }))
      expect(screen.getByText('حذف بخش؟')).toBeInTheDocument()

      await user.keyboard('{Escape}')

      /* Escape is the other way out of this dialog, and it must not leave a
         stale target behind for the next open. */
      expect(screen.queryByText('حذف بخش؟')).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
   })

   it('keeps the row when the delete is refused', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(fails('ATTRIBUTE_GROUP_NOT_FOUND')))

      render(<GroupManager groups={groups} />)

      await user.click(screen.getByRole('button', { name: 'حذف بخش ۱' }))
      await user.click(screen.getByRole('button', { name: 'حذف بخش' }))

      /* A refused delete keeps both the row and the dialog: the dialog is
         where the error is explained, and closing it would leave the operator
         looking at a list that looks unchanged with no reason why. */
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.getByText('حذف بخش؟')).toBeInTheDocument()
      expect(toast.error).toHaveBeenCalled()
   })

   it('closes the dialog without deleting', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(ok({})))

      render(<GroupManager groups={groups} />)

      await user.click(screen.getByRole('button', { name: 'حذف بخش ۱' }))
      await user.click(screen.getByRole('button', { name: 'انصراف' }))

      expect(screen.getAllByRole('listitem')).toHaveLength(2)
    })
})
