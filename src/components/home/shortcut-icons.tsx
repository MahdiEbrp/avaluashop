import { cn } from '@/lib/utils'
import type { ShortcutItem } from '@/types/home'
import {
   HomeIcon,
   CableIcon,
   GiftIcon,
   HeadphonesIcon,
   LaptopIcon,
   PhoneIcon,
   ShirtIcon,
   ShoppingBagIcon,
   SparklesIcon,
   WatchIcon,
   type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'

const ICONS: Record<ShortcutItem['icon'], LucideIcon> = {
   phone: PhoneIcon,
   laptop: LaptopIcon,
   watch: WatchIcon,
   headphones: HeadphonesIcon,
   cable: CableIcon,
   bag: ShoppingBagIcon,
   gift: GiftIcon,
   shirt: ShirtIcon,
   sparkles: SparklesIcon,
   home: HomeIcon,
}

/**
 * The round icon rail under the hero. Horizontal scroll on mobile, wrapped
 * grid on desktop. Entries come from the home page (derived from categories).
 */
export function ShortcutIcons({
   items,
   ariaLabel,
   className,
}: Readonly<{
   items: ShortcutItem[]
   ariaLabel: string
   className?: string
}>) {
   if (items.length === 0) return null

   return (
      <nav
         aria-label={ariaLabel}
         className={cn(
            'flex gap-4 overflow-x-auto pb-2 pt-1 md:justify-between md:gap-2 md:overflow-visible',
            className
         )}
      >
         {items.map((item) => {
            const Icon = ICONS[item.icon] ?? SparklesIcon
            return (
               <Link
                  key={item.id}
                  href={item.href}
                  className="group flex w-16 shrink-0 flex-col items-center gap-2 md:w-auto md:min-w-20"
               >
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-digikala shadow-sm transition group-hover:-translate-y-0.5 group-hover:border-digikala/40 md:h-16 md:w-16">
                     <Icon className="h-6 w-6 md:h-7 md:w-7" aria-hidden="true" />
                  </span>
                  <span className="line-clamp-2 max-w-16 text-center text-[10px] font-medium leading-4 text-foreground md:max-w-24 md:text-[11px]">
                     {item.label}
                  </span>
               </Link>
            )
         })}
      </nav>
   )
}
