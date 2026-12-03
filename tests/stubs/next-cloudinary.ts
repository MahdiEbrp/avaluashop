import { createElement, useEffect } from 'react'
import { vi } from 'vitest'

/**
 * Cloudinary's upload widget needs a third-party script. The double renders the
 * trigger children with a no-op `open`, and remembers the `onSuccess` callbacks of
 * every mounted widget so a test can simulate a finished upload. `onSuccess`
 * keeps the historical "last mounted wins" behaviour; `successes` lists every
 * mounted widget (mount order), which matters for forms with several uploaders.
 */
export const uploadWidget = vi.fn()
export const widgetState: {
   onSuccess?: (result?: unknown) => void
   successes: ((result?: unknown) => void)[]
   opens: number
} = {
   successes: [],
   opens: 0,
}

const open = () => {
   widgetState.opens += 1
   uploadWidget()
}

export const CldUploadWidget = (props: {
   children?: (args: { open: () => void }) => unknown
   onSuccess?: (result?: unknown) => void
}) => {
   const { onSuccess } = props

   useEffect(() => {
      if (!onSuccess) return

      widgetState.successes.push(onSuccess)
      widgetState.onSuccess = onSuccess

      return () => {
         const index = widgetState.successes.lastIndexOf(onSuccess)
         if (index !== -1) widgetState.successes.splice(index, 1)
      }
   }, [onSuccess])

   return props.children ? props.children({ open }) : null
}

export const widgetStateSuccessAll = (result: unknown) => {
   for (const callback of widgetState.successes) {
      callback(result)
   }
}

export const CldImage = (props: { alt?: string } & Record<string, unknown>) =>
   createElement('img', { alt: props.alt ?? 'cloudinary', ...props })
