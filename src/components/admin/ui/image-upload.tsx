'use client'

import { Button } from '@/components/admin/ui/button'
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
   /** Render the built-in thumbnail row. Pass false when the caller renders its own. */
   showGallery?: boolean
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
   showGallery = true,
}) => {
   const t = useTranslations('common')
   const isMounted = useIsClient()

   /* next-cloudinary hands the widget result over as an untyped bag; only
      validated Cloudinary HTTPS raster URLs are accepted into form state. */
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
      disabled button naming the missing variable instead of crashing the
      whole admin page. */
   const cloudinaryReady = isCloudinaryUploadConfigured()

   return (
      <div>
         {showGallery ? (
            <div className="mb-4 flex flex-wrap items-center gap-4">
               {value.map((url) => (
                  <div
                     key={url}
                     className="relative w-50 h-50 rounded-md overflow-hidden"
                  >
                     <div className="absolute end-2 top-2 z-10">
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
         ) : null}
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
                        variant="outline"
                        onClick={onClick}
                        className="flex gap-2"
                     >
                        <ImagePlus className="h-4" />
                        <p>{t('uploadImage')}</p>
                     </Button>
                  )
               }}
            </CldUploadWidget>
         ) : (
            <Button
               type="button"
               disabled
               variant="outline"
               className="flex gap-2"
               title="NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"
            >
               <ImagePlus className="h-4" />
               <p>{t('uploadUnavailable')}</p>
            </Button>
         )}
      </div>
   )
}

export default ImageUpload
