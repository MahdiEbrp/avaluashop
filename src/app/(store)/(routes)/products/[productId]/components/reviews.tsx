'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Loader } from '@/components/ui/loader'
import { Textarea } from '@/components/ui/textarea'
import { useAuthenticated } from '@/hooks/useAuthentication'
import {
   CheckCircle2Icon,
   MessageSquareIcon,
   StarIcon,
   Trash2Icon,
} from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'

interface ReviewView {
   id: string
   rating: number
   text: string
   createdAt: string
   user: { name: string | null } | null
}

interface ReviewSummary {
   count: number
   averageRating: number
}

type LoadState = 'loading' | 'ready' | 'error'

const STARS = [1, 2, 3, 4, 5] as const

/**
 * Ratings and reviews for one product.
 *
 * `GET/POST/DELETE /api/products/[productId]/reviews` were complete — including
 * the verified-purchase rule — but no storefront component ever called them, so
 * the feature was invisible. Everything the API can answer has a state here:
 * loading, empty, error-with-retry, duplicate (409), verified-purchase (403).
 */
export function ProductReviews({
   productId,
}: Readonly<{ productId: string }>) {
   const t = useTranslations('reviews')
   const format = useFormatter()
   const { authenticated } = useAuthenticated()

   const [reviews, setReviews] = useState<ReviewView[]>([])
   const [summary, setSummary] = useState<ReviewSummary>({
      count: 0,
      averageRating: 0,
   })
   const [state, setState] = useState<LoadState>('loading')
   const [rating, setRating] = useState(5)
   const [text, setText] = useState('')
   const [submitting, setSubmitting] = useState(false)
   const [error, setError] = useState('')

   const load = useCallback(async () => {
      setState('loading')
      try {
         const response = await fetch(
            `/api/products/${encodeURIComponent(productId)}/reviews`,
            { cache: 'no-store' }
         )
         if (!response.ok) {
            setState('error')
            return
         }
         const body = (await response.json()) as {
            reviews: ReviewView[]
            summary: ReviewSummary
         }
         setReviews(body.reviews ?? [])
         setSummary({
            count: body.summary?.count ?? 0,
            averageRating: body.summary?.averageRating ?? 0,
         })
         setState('ready')
      } catch {
         setState('error')
      }
   }, [productId])

   useEffect(() => {
      /* eslint-disable-next-line react-hooks/set-state-in-effect -- the initial
         fetch; `load` owns its own loading flag and cannot run during render */
      void load()
   }, [load])

   async function submitReview() {
      setSubmitting(true)
      setError('')

      try {
         const response = await fetch(
            `/api/products/${encodeURIComponent(productId)}/reviews`,
            {
               method: 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({ rating, text: text.trim() }),
            }
         )

         if (response.status === 401) {
            setError(t('errLoginRequired'))
            return
         }
         if (response.status === 403) {
            setError(t('errVerifiedPurchase'))
            return
         }
         if (response.status === 409) {
            setError(t('errAlreadyReviewed'))
            return
         }
         if (!response.ok) {
            setError(t('errSubmitFailed'))
            return
         }

         setText('')
         setRating(5)
         toast.success(t('submitted'))
         await load()
      } catch {
         setError(t('errSubmitFailed'))
      } finally {
         setSubmitting(false)
      }
   }

   async function deleteReview() {
      try {
         const response = await fetch(
            `/api/products/${encodeURIComponent(productId)}/reviews`,
            { method: 'DELETE' }
         )
         if (!response.ok) {
            toast.error(t('errDeleteFailed'))
            return
         }
         toast.success(t('deleted'))
         await load()
      } catch {
         toast.error(t('errDeleteFailed'))
      }
   }

   const averageLabel = format.number(summary.averageRating, {
      maximumFractionDigits: 2,
   })

   return (
      <Card className="mt-6">
         <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-bold">
               <MessageSquareIcon className="h-5 w-5 text-primary" />
               {t('heading')}
            </h2>
            <p className="text-sm text-muted-foreground">
               {summary.count === 0
                  ? t('noRatingsYet')
                  : t('summary', {
                       count: summary.count,
                       average: averageLabel,
                    })}
            </p>
         </CardHeader>
         <CardContent className="space-y-4">
            {state === 'loading' ? (
               <div className="flex min-h-24 items-center justify-center">
                  <Loader />
               </div>
            ) : null}

            {state === 'error' ? (
               <div className="space-y-3 rounded-lg border border-dashed border-border p-4 text-center">
                  <p className="text-sm">{t('loadFailed')}</p>
                  <Button
                     variant="outline"
                     onClick={() => {
                        void load()
                     }}
                  >
                     {t('retry')}
                  </Button>
               </div>
            ) : null}

            {state === 'ready' && reviews.length === 0 ? (
               <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  {t('empty')}
               </p>
            ) : null}

            {state === 'ready' && reviews.length > 0 ? (
               <ul className="space-y-3">
                  {reviews.map((review) => (
                     <li
                        key={review.id}
                        className="rounded-lg border border-border/70 p-3 text-sm"
                     >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                           <div className="flex items-center gap-2">
                              <span className="font-semibold">
                                 {review.user?.name ?? t('anonymousReviewer')}
                              </span>
                              <span
                                 className="flex items-center gap-0.5"
                                 aria-label={t('ratingAria', {
                                    rating: review.rating,
                                 })}
                              >
                                 {STARS.map((star) => (
                                    <StarIcon
                                       key={star}
                                       aria-hidden="true"
                                       className={
                                          star <= review.rating
                                             ? 'h-3.5 w-3.5 fill-primary text-primary'
                                             : 'h-3.5 w-3.5 text-muted-foreground/40'
                                       }
                                    />
                                 ))}
                              </span>
                              <CheckCircle2Icon
                                 aria-hidden="true"
                                 className="h-3.5 w-3.5 text-success"
                              />
                              <span className="text-xs text-muted-foreground">
                                 {t('verifiedBadge')}
                              </span>
                           </div>
                           <span className="text-xs text-muted-foreground">
                              {format.dateTime(new Date(review.createdAt), {
                                 dateStyle: 'medium',
                              })}
                           </span>
                        </div>
                        <p className="mt-2 whitespace-pre-line leading-7">
                           {review.text}
                        </p>
                     </li>
                  ))}
               </ul>
            ) : null}

            {authenticated ? (
               <div className="space-y-3 border-t pt-4">
                  <div className="flex items-center gap-2">
                     <span className="text-sm font-medium">
                        {t('ratingLabel')}
                     </span>
                     <div className="flex items-center gap-1">
                        {STARS.map((star) => (
                           <button
                              key={star}
                              type="button"
                              aria-label={t('setRatingAria', { rating: star })}
                              aria-pressed={rating === star}
                              disabled={submitting}
                              onClick={() => {
                                 setRating(star)
                              }}
                           >
                              <StarIcon
                                 aria-hidden="true"
                                 className={
                                    star <= rating
                                       ? 'h-5 w-5 fill-primary text-primary'
                                       : 'h-5 w-5 text-muted-foreground/40'
                                 }
                              />
                           </button>
                        ))}
                     </div>
                  </div>
                  <label htmlFor="review-text" className="sr-only">
                     {t('textLabel')}
                  </label>
                  <Textarea
                     id="review-text"
                     rows={3}
                     maxLength={1000}
                     disabled={submitting}
                     value={text}
                     placeholder={t('textPlaceholder')}
                     onChange={(event) => {
                        setText(event.target.value)
                     }}
                  />
                  <p className="text-xs text-muted-foreground">
                     {t('verifiedPurchaseHint')}
                  </p>
                  {error ? (
                     <p role="alert" className="text-sm text-destructive">
                        {error}
                     </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                     <Button
                        disabled={submitting || text.trim().length < 3}
                        onClick={() => {
                           void submitReview()
                        }}
                     >
                        {submitting ? t('submitting') : t('submit')}
                     </Button>
                     <Button
                        variant="outline"
                        disabled={submitting}
                        onClick={() => {
                           void deleteReview()
                        }}
                     >
                        <Trash2Icon className="me-1 h-4 w-4" aria-hidden="true" />
                        {t('deleteMine')}
                     </Button>
                  </div>
               </div>
            ) : (
               <p className="border-t pt-4 text-xs text-muted-foreground">
                  {t('loginToReview')}
               </p>
            )}
         </CardContent>
      </Card>
   )
}
