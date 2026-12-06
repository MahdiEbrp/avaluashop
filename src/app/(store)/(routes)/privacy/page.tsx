import { useTranslations } from 'next-intl'

const PrivacyPolicy = () => {
   const t = useTranslations('privacy')

   return (
      <div className="p-6 bg-muted-foreground/5 rounded-md">
         <div className="container mx-auto p-4">
            <h1 className="text-3xl font-semibold mb-4">{t('title')}</h1>

            <p className="mb-4">{t('intro')}</p>

            <h2 className="text-xl font-semibold mb-2">{t('section1Title')}</h2>
            <p className="mb-4">{t('section1Body')}</p>

            <h2 className="text-xl font-semibold mb-2">{t('section2Title')}</h2>
            <p className="mb-4">{t('section2Body')}</p>

            <h2 className="text-xl font-semibold mb-2">{t('contactTitle')}</h2>
            <p className="mb-4">
               {t('contactPrefix')}{' '}
               <a href="mailto:hello@avalunashop.com">hello@avalunashop.com</a>{' '}
               {t('contactSuffix')}
            </p>
         </div>
      </div>
   )
}

export default PrivacyPolicy
