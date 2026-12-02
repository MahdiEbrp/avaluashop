import { cn } from '@/lib/utils'

const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })

/**
 * The round crimson discount badge laid over product images. `percent` is a
 * rounded 0–100 number (see `discountPercentOf`).
 */
export function DiscountBadge({
   percent,
   className,
}: Readonly<{
   percent: number
   className?: string
}>) {
   if (!Number.isFinite(percent) || percent <= 0) return null
   const safe = Math.min(100, Math.round(percent))

   return (
      <span
         className={cn(
            'inline-flex items-center gap-0.5 rounded-md bg-digikala px-2 py-0.5 text-[11px] font-bold leading-5 text-white shadow-sm',
            className
         )}
      >
         {faDigits.format(safe)}٪
      </span>
   )
}
