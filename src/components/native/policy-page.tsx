import config from '@/config/site'
import { getTranslations } from 'next-intl/server'

/** A titled block of policy copy, already translated. */
export interface PolicySectionData {
   title: string
   body: string
}

export type PolicyNamespace =
   | 'terms'
   | 'shippingPolicy'
   | 'returnsPolicy'
   | 'contactPage'

/**
 * Shared shell for the storefront policy pages (terms, shipping, returns,
 * contact).
 *
 * Their copy is long Persian prose, so it lives in `src/message/fa.json` with
 * the rest of the locale strings: nothing here hard-codes a sentence a lawyer or
 * a support lead may need to reword. Iranian e-commerce rules (the Consumer
 * Protection Act and `e-namad`) expect these pages to be reachable before
 * checkout, which is why the footer and the checkout summary link to them.
 */
export async function PolicyPage({
   namespace,
   sections,
   extra,
}: Readonly<{
   namespace: PolicyNamespace
   sections: PolicySectionData[]
   /** Anything the page renders beyond the prose, e.g. contact details. */
   extra?: React.ReactNode
}>) {
   const t = await getTranslations(namespace)
   const footerT = await getTranslations('footer')

   return (
      <div dir="rtl" className="mx-auto max-w-3xl px-4 py-10">
         <header className="mb-8 space-y-2">
            <h1 className="text-3xl font-bold leading-relaxed">{t('title')}</h1>
            <p className="text-sm leading-7 text-muted-foreground">
               {t('intro')}
            </p>
            <p className="text-xs text-muted-foreground">{t('lastUpdated')}</p>
         </header>

         <div className="space-y-6">
            {sections.map((section) => (
               <section key={section.title} className="space-y-2">
                  <h2 className="text-lg font-bold">{section.title}</h2>
                  <p className="whitespace-pre-line text-sm leading-8 text-muted-foreground">
                     {section.body}
                  </p>
               </section>
            ))}
            {extra}
         </div>

         <footer className="mt-10 space-y-1 rounded-xl border border-border bg-muted/40 p-4 text-sm leading-7">
            <p>
               <span className="font-semibold">{footerT('support')}: </span>
               <a
                  className="text-primary hover:underline"
                  href={config.links.support}
               >
                  {config.supportEmail}
               </a>
            </p>
            <p>
               <a
                  className="text-primary hover:underline"
                  href={`tel:${config.supportPhone}`}
                  dir="ltr"
               >
                  {config.supportPhone}
               </a>
            </p>
         </footer>
      </div>
   )
}

/**
 * Read `section1Title`/`section1Body` … for a namespace.
 *
 * Policy copy is ordered prose, so the keys are numbered rather than named: a
 * reword keeps its slot, and adding a clause is one pair of keys.
 */
export async function policySections(
   namespace: PolicyNamespace,
   count: number
): Promise<PolicySectionData[]> {
   const t = await getTranslations(namespace)
   /* next-intl's typed keys cannot be built dynamically, and the copy is
      numbered by design, so the key names are asserted once here rather than
      repeating seven literal pairs on every page. */
   const typed = t as unknown as (key: string) => string

   return Array.from({ length: count }, (_, index) => ({
      title: typed(`section${index + 1}Title`),
      body: typed(`section${index + 1}Body`),
   }))
}
