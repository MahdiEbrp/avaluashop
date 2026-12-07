import { cn } from '@/lib/utils'
import { ArrowUpRight, Package, ShoppingCart, TrendingUp } from 'lucide-react'

/**
 * The dark half of the sign-in screen.
 *
 * Three fixes over the old panel, which was a flat `bg-brand-ink` rectangle:
 *
 * 1. The store name was `currentColor` on a near-black ground, so it was
 *    invisible. It is explicitly white here.
 * 2. The panel was empty. It now carries one value sentence and a small glass
 *    preview of the dashboard, so the screen says what the product is before
 *    you sign in.
 * 3. The background is a very soft black→midnight-blue gradient with a faint
 *    dot grid, not a solid fill.
 */
export function LoginBrandPanel({ storeName }: Readonly<{ storeName: string }>) {
   return (
      <div
         className={cn(
            'login-panel-bg relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between',
            'p-10 text-white'
         )}
      >
         {/* A single soft glow behind the preview, to give the panel depth
             without a second colour. */}
         <div
            aria-hidden
            className="pointer-events-none absolute -end-24 top-1/3 size-96 rounded-full bg-white/[0.04] blur-3xl"
         />

         <div className="relative flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-sm bg-white/95 text-brand-ink">
               <Package className="size-5" aria-hidden />
            </span>
            <span className="text-base font-semibold text-white">{storeName}</span>
         </div>

         <div className="relative flex flex-col gap-8">
            <div className="flex max-w-md flex-col gap-3">
               <p className="text-2xl font-semibold text-white">
                  فروش، موجودی و سفارش‌ها، در یک نگاه.
               </p>
               <p className="text-sm leading-relaxed text-white/60">
                  هر روز کاری را با تصویری روشن از فروشگاه شروع کنید؛ از سفارش‌های
                  در انتظار تا کالاهایی که باید دوباره سفارش دهید.
               </p>
            </div>

            <DashboardPreview />
         </div>

         <p className="relative text-xs text-white/35">
            © {new Date().getFullYear()} {storeName}
         </p>
      </div>
   )
}

/**
 * A static miniature of the dashboard. It is decorative, so it is
 * `aria-hidden`: a screen reader should hear the value sentence, not a fake
 * metric that is not the user's data.
 */
function DashboardPreview() {
   return (
      <div
         aria-hidden
         className="w-full max-w-sm rounded-lg border border-white/10 bg-white/[0.06] p-4 backdrop-blur-md"
      >
         <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-white/70">فروش امروز</span>
            <span className="inline-flex items-center gap-1 rounded-sm bg-white/10 px-1.5 py-0.5 text-xs text-tone-success">
               <TrendingUp className="size-3" />
               ۱۲٪
            </span>
         </div>

         {/* Sparkline: a plain path, no chart library on a login screen. */}
         <svg viewBox="0 0 200 48" className="mb-3 h-12 w-full" preserveAspectRatio="none">
            <defs>
               <linearGradient id="login-spark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-brand)" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="var(--color-brand)" stopOpacity="0" />
               </linearGradient>
            </defs>
            <path
               d="M0 38 L24 32 L48 34 L72 24 L96 27 L120 16 L144 19 L168 9 L200 12 L200 48 L0 48 Z"
               fill="url(#login-spark)"
            />
            <path
               d="M0 38 L24 32 L48 34 L72 24 L96 27 L120 16 L144 19 L168 9 L200 12"
               fill="none"
               stroke="var(--color-brand)"
               strokeWidth="1.5"
               strokeLinecap="round"
               strokeLinejoin="round"
            />
         </svg>

         <div className="grid grid-cols-2 gap-2">
            <div className="rounded-sm bg-white/[0.06] p-2.5">
               <div className="mb-1 flex items-center gap-1.5 text-white/50">
                  <ShoppingCart className="size-3" />
                  <span className="text-xs">سفارش</span>
               </div>
               <p className="text-sm font-semibold tabular-nums text-white">۱۸</p>
            </div>
            <div className="rounded-sm bg-white/[0.06] p-2.5">
               <div className="mb-1 flex items-center gap-1.5 text-white/50">
                  <ArrowUpRight className="size-3" />
                  <span className="text-xs">فروش</span>
               </div>
               <p className="text-sm font-semibold tabular-nums text-white">
                  ۱۲٫۴م
               </p>
            </div>
         </div>
      </div>
   )
}
