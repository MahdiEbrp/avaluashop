import { Button } from '@/components/ui/button'
import { CompassIcon } from 'lucide-react'
import Link from 'next/link'

/* A 404 that keeps the visitor inside the shop instead of dead-ending. */
export default function NotFound() {
   return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
         <CompassIcon className="h-10 w-10 text-foreground/40" aria-hidden />
         <h1 className="text-2xl font-semibold tracking-tight">
            صفحه مورد نظر پیدا نشد
         </h1>
         <p className="max-w-md text-sm text-foreground/70">
            ممکن است نشانی تغییر کرده باشد یا این محصول دیگر در فروشگاه موجود
            نباشد. سایر محصولات فروشگاه با یک کلیک در دسترس شما هستند.
         </p>
         <div className="flex gap-2">
            <Button asChild>
               <Link href="/products">مشاهده محصولات</Link>
            </Button>
            <Button asChild variant="outline">
               <Link href="/">بازگشت به صفحه اصلی</Link>
            </Button>
         </div>
      </div>
   )
}
