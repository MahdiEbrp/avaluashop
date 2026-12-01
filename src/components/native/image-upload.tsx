'use client'

import { Button } from '@/components/ui/button'
import { useIsClient } from '@/hooks/use-is-client'
import {
   ALLOWED_IMAGE_FORMATS,
   MAX_UPLOAD_FILE_BYTES,
   isCloudinaryUploadConfigured,
   isSafeMediaUrl,
} from '@/lib/cloudinary-url'
import { ImagePlus, Trash } from 'lucide-react'
import { CldUploadWidget } from 'next-cloudinary'
import { useTranslations } from 'next-intl'
import Image from 'next/image'

interface ImageUploadProps {
   disabled?: boolean
   onChange: (value: string) => void
   onRemove: (value: string) => void
   value: string[]
}

const WIDGET_OPTIONS = {
   sources: ['local'] as 'local'[],
   resourceType: 'image' as const,
   clientAllowedFormats: [...ALLOWED_IMAGE_FORMATS],
   maxFileSize: MAX_UPLOAD_FILE_BYTES,
}

const ImageUpload: React.FC<ImageUploadProps> = ({
   disabled,
   onChange,
   onRemove,
   value,
}) => {
   const t = useTranslations('common')
   const isMounted = useIsClient()

   /* Signed server upload endpoint + strict HTTPS Cloudinary image validation. */
   const onUpload = (result: unknown) => {
      const secureUrl = (
         result as { info?: { secure_url?: string } } | undefined
      )?.info?.secure_url

      if (secureUrl && isSafeMediaUrl(secureUrl)) onChange(secureUrl)
   }

   if (!isMounted) {
      return null
   }

   /* An unset cloud name makes next-cloudinary throw during render — show a
      disabled button naming the missing variable instead of crashing the page. */
   const cloudinaryReady = isCloudinaryUploadConfigured()

   return (
      <div>
         <div className="mb-4 flex items-center gap-4">
            {value.map((url) => (
               <div
                  key={url}
                  className="relative w-50 h-50 rounded-md overflow-hidden"
               >
                  <div className="z-10 absolute top-2 right-2">
                     <Button
                        type="button"
                        onClick={() => {
                           onRemove(url)
                        }}
                        variant="destructive"
                        size="sm"
                     >
                        <Trash className="h-4" />
                     </Button>
                  </div>
                  <Image
                     fill
                     sizes="(min-width: 1000px) 30vw, 50vw"
                     className="object-cover"
                     alt={t('uploadedImageAlt')}
                     src={url}
                  />
               </div>
            ))}
         </div>
         {cloudinaryReady ? (
            <CldUploadWidget
               onSuccess={onUpload}
               signatureEndpoint="/api/admin/uploads/sign"
               options={WIDGET_OPTIONS}
            >
               {({ open }) => {
                  const onClick = () => {
                     open()
                  }

                  return (
                     <Button
                        type="button"
                        disabled={disabled}
                        variant="secondary"
                        onClick={onClick}
                     >
                        <ImagePlus className="h-4 me-2" />
                        {t('uploadImage')}
                     </Button>
                  )
               }}
            </CldUploadWidget>
         ) : (
            <Button
               type="button"
               disabled
               variant="secondary"
               title="NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"
            >
               <ImagePlus className="h-4 me-2" />
               {t('uploadUnavailable')}
            </Button>
         )}
      </div>
   )
}

export default ImageUpload
