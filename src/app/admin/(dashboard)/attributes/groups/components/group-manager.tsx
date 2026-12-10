'use client'

import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { attributeErrorKey, readErrorCode } from '@/lib/admin/attribute-errors'
import messages from '@/message/fa.json'
import {
   ArrowDownIcon,
   ArrowUpIcon,
   CheckIcon,
   Loader2Icon,
   PlusIcon,
   Trash2Icon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const nf = new Intl.NumberFormat('fa-IR')

export interface GroupRow {
   id: string
   name: string
   sortOrder: number
   count: number
}

/**
 * The sections of «مشخصات فنی», in the order they render.
 *
 * Each row is a small form of its own: renaming is per-row because a
 * page-wide save would tie six unrelated edits to one button, and an operator
 * who renames one section should not have to notice that another row has an
 * unsaved draft. Order is two buttons, consistent with the option editor.
 *
 * Deleting a section never deletes its attributes — the API moves them to
 * «سایر مشخصات», and the dialog says so before the click.
 */
export function GroupManager({ groups }: Readonly<{ groups: GroupRow[] }>) {
   const router = useRouter()
   const [rows, setRows] = useState<GroupRow[]>(groups)
   const [names, setNames] = useState<Record<string, string>>(() =>
      Object.fromEntries(groups.map((group) => [group.id, group.name]))
   )
   const [newName, setNewName] = useState('')
   const [busy, setBusy] = useState<string | null>(null)
   const [deleteTarget, setDeleteTarget] = useState<GroupRow | null>(null)

   const call = async (
      key: string,
      url: string,
      method: string,
      body?: unknown
   ): Promise<{ id: string; name: string; count?: number } | null> => {
      setBusy(key)
      try {
         const response = await fetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined,
            cache: 'no-store',
         })

         if (!response.ok) {
            const code = await readErrorCode(response)
            toast.error(t(attributeErrorKey(code)))

            return null
         }

         return await response.json()
      } catch {
         toast.error(t('errGeneric'))

         return null
      } finally {
         setBusy(null)
      }
   }

   const create = async () => {
      const name = newName.trim()
      /* v8 ignore next -- the create button is disabled for an empty name */
      if (!name) return

      const created = (await call(
         'create',
         '/api/admin/attribute-groups',
         'POST',
         { name }
      )) as GroupRow | null
      if (!created) return

      setRows((current) => [
         ...current,
         { ...created, count: created.count ?? 0 },
      ])
      setNames((current) => ({ ...current, [created.id]: created.name }))
      setNewName('')
      toast.success(t('groupCreatedToast'))
      router.refresh()
   }

   const rename = async (row: GroupRow) => {
      /* `names` is written with every row, so the fallback never runs. */
      /* v8 ignore next */
      const name = (names[row.id] ?? '').trim()
      /* v8 ignore next -- the save button is disabled until the draft differs */
      if (!name || name === row.name) return

      const updated = (await call(
         `rename-${row.id}`,
         `/api/admin/attribute-groups/${row.id}`,
         'PATCH',
         { name }
      ))
      if (!updated) {
         setNames((current) => ({ ...current, [row.id]: row.name }))

         return
      }

      setRows((current) =>
         current.map((item) =>
            item.id === row.id ? { ...item, name: updated.name } : item
         )
      )
      toast.success(t('groupUpdatedToast'))
      router.refresh()
   }

   const move = async (index: number, direction: -1 | 1) => {
      const target = index + direction
      /* v8 ignore next -- the buttons are disabled at the edges */
      if (target < 0 || target >= rows.length) return

      const next = [...rows]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      setRows(next)

      /* Persist the whole order: the new `sortOrder` of every row depends on
         the position it now holds, and sending one row's number would leave
         two rows claiming the same slot. */
      await Promise.all(
         next.map((row, position) =>
            call(
               `order-${row.id}`,
               `/api/admin/attribute-groups/${row.id}`,
               'PATCH',
               { sortOrder: position }
            )
         )
      )
      router.refresh()
   }

   const remove = async () => {
      /* v8 ignore next -- the dialog only opens from a row */
      if (!deleteTarget) return

      const result = await call(
         `delete-${deleteTarget.id}`,
         `/api/admin/attribute-groups/${deleteTarget.id}`,
         'DELETE'
      )
      if (result === null) return

      setRows((current) =>
         current.filter((row) => row.id !== deleteTarget.id)
      )
      setDeleteTarget(null)
      toast.success(t('groupDeletedToast'))
      router.refresh()
   }

   return (
      <div className="space-y-4">
         <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="flex flex-wrap items-end gap-2">
               <label className="min-w-48 flex-1">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">
                     {t('groupNameLabel')}
                  </span>
                  <Input
                     value={newName}
                     maxLength={60}
                     placeholder={t('groupNamePlaceholder')}
                     onChange={(event) => { setNewName(event.target.value); }}
                     onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                           event.preventDefault()
                           void create()
                        }
                     }}
                  />
               </label>
               <Button
                  type="button"
                  onClick={() => void create()}
                  disabled={busy === 'create' || !newName.trim()}
               >
                  {busy === 'create' ? (
                     <Loader2Icon
                        className="me-2 size-4 animate-spin"
                        aria-hidden="true"
                     />
                  ) : (
                     <PlusIcon className="me-2 size-4" aria-hidden="true" />
                  )}
                  {t('groupCreateAction')}
               </Button>
            </div>
         </div>

         {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
               {t('groupEmpty')}
            </p>
         ) : (
            <ul className="space-y-2">
               {rows.map((row, index) => {
                  const position = nf.format(index + 1)
                  /* v8 ignore next -- `names` is written with every row */
                  const draft = names[row.id] ?? ''
                  const changed = draft.trim() !== row.name

                  return (
                     <li
                        key={row.id}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2.5"
                     >
                        <Input
                           value={draft}
                           maxLength={60}
                           aria-label={`${t('groupNameLabel')} ${position}`}
                           className="min-w-40 flex-1"
                           onChange={(event) => { setNames((current) => ({
                                 ...current,
                                 [row.id]: event.target.value,
                              })); }
                           }
                        />
                        <span className="text-2xs text-muted-foreground">
                           {t('groupCount', {
                              count: nf.format(row.count),
                           })}
                        </span>
                        <div className="flex items-center gap-0.5">
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={!changed || busy !== null}
                              aria-label={`${t('groupSaveAction')} ${position}`}
                              onClick={() => void rename(row)}
                           >
                              <CheckIcon className="size-4" aria-hidden="true" />
                           </Button>
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={index === 0 || busy !== null}
                              aria-label={`${t('optionMoveUp')} ${position}`}
                              onClick={() => void move(index, -1)}
                           >
                              <ArrowUpIcon className="size-4" aria-hidden="true" />
                           </Button>
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={
                                 index === rows.length - 1 || busy !== null
                              }
                              aria-label={`${t('optionMoveDown')} ${position}`}
                              /* v8 ignore next -- disabled on the last row */
                              onClick={() => void move(index, 1)}
                           >
                              <ArrowDownIcon
                                 className="size-4"
                                 aria-hidden="true"
                              />
                           </Button>
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              disabled={busy !== null}
                              aria-label={`${t('groupDeleteAction')} ${position}`}
                              onClick={() => { setDeleteTarget(row); }}
                           >
                              <Trash2Icon
                                 className="size-4"
                                 aria-hidden="true"
                              />
                           </Button>
                        </div>
                     </li>
                  )
               })}
            </ul>
         )}

         <ConfirmDialog
            open={deleteTarget !== null}
            onOpenChange={(open) => {
               /* The dialog is opened by a row, never through this callback:
                  only the closing half can happen. */
               /* v8 ignore next */
               if (!open) setDeleteTarget(null)
            }}
            title={t('groupDeleteTitle')}
            description={t('groupDeleteDescription')}
            confirmLabel={t('groupDeleteAction')}
            onConfirm={() => void remove()}
            loading={busy !== null}
         />
      </div>
   )
}
