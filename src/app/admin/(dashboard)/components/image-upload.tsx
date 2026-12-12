'use client'

import { Button } from '@/components/admin/ui/button'
import { useIsClient } from '@/hooks/use-is-client'
import {
   ALLOWED_IMAGE_FORMATS,
   MAX_UPLOAD_FILE_BYTES,
   isBlobUploadConfigured,
   isCloudinaryUploadConfigured,
   isSafeMediaUrl,
} from '@/lib/media-url'
import { uploadErrorMessage, uploadImageToBlob } from '@/lib/upload-blob'
import { ImagePlus, Trash } from 'lucide-react'
import { CldUploadWidget } from 'next-cloudinary'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import { useRef, useState } from 'react'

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

const ACCEPT = ALLOWED_IMAGE_FORMATS.map((format) => `.${format}`).join(',')

type Source = 'blob' | 'cloudinary'

const ImageUpload: React.FC<ImageUploadProps> = ({
   disabled,
   onChange,
   onRemove,
   value,
   showGallery = true,
}) => {
   const t = useTranslations('common')
   const isMounted = useIsClient()
   const fileInput = useRef<HTMLInputElement>(null)
   const [uploading, setUploading] = useState(false)
   /* Blob first: it is the deployment's own storage, so an operator who has
      added it should not have to switch per upload. */
   const [uploadSource, setUploadSource] = useState<Source>('blob')
   const [uploadError, setUploadError] = useState<string | null>(null)

   /* next-cloudinary hands the widget result over as an untyped bag; only
      validated Cloudinary HTTPS raster URLs are accepted into form state. */
   const onCloudinaryUpload = (result: unknown) => {
      const secureUrl = (
         result as { info?: { secure_url?: string } } | undefined
      )?.info?.secure_url

      if (secureUrl && isSafeMediaUrl(secureUrl)) onChange(secureUrl)
   }

   /* Which destination the button uses. Blob is the default when its token
      exists — it is the deployment's own storage — and Cloudinary stays for
      installations that already have a cloud configured. */
   const blobReady = isBlobUploadConfigured()
   const cloudinaryReady = isCloudinaryUploadConfigured()
   const sources: Source[] = [
      ...(blobReady ? (['blob'] as Source[]) : []),
      ...(cloudinaryReady ? (['cloudinary'] as Source[]) : []),
   ]
   /* A stored preference for a source that is no longer configured would
      render the picker over nothing. */
   const activeSource: Source =
      sources.includes(uploadSource) || sources.length === 0
         ? uploadSource
         : sources[0]

   if (!isMounted) {
      return null
   }

   const onFilesPicked = async (
      files: FileList | null,
      input: HTMLInputElement
   ) => {
      const file = files?.[0]
      /* Cancelling the picker fires `change` with an empty list. */
      if (!file) return

      setUploadError(null)
      setUploading(true)

      try {
         const result = await uploadImageToBlob(file)
         if (result.ok) {
            if (isSafeMediaUrl(result.url)) onChange(result.url)
            else setUploadError(uploadErrorMessage('UPLOAD_FAILED'))
         } else {
            setUploadError(uploadErrorMessage(result.message))
         }
      } finally {
         setUploading(false)
         /* Reset so picking the same file twice still fires `change`. */
         input.value = ''
      }
   }

   const renderSourcePicker = () => (
      /* Both destinations are real, so the operator chooses rather than the
         code guessing. A single configured source renders no picker at all. */
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
         <span>{t('uploadChooseSource')}</span>
         <select
            className="h-8 rounded-md border bg-background px-2"
            value={activeSource}
            onChange={(event) => {
               setUploadSource(event.target.value as Source)
            }}
         >
            {sources.map((source) => (
               <option key={source} value={source}>
                  {source === 'blob'
                     ? t('uploadSourceBlob')
                     : t('uploadSourceCloudinary')}
               </option>
            ))}
         </select>
      </label>
   )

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

         {sources.length === 0 ? (
            <Button
               type="button"
               disabled
               variant="outline"
               className="flex gap-2"
               title="BLOB_READ_WRITE_TOKEN | NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"
            >
               <ImagePlus className="h-4" />
               <p>{t('uploadUnavailable')}</p>
            </Button>
         ) : (
            <div className="flex flex-wrap items-center gap-3">
               {sources.length > 1 ? renderSourcePicker() : null}

               {activeSource === 'blob' ? (
                  <>
                     {/* The bytes go browser → Vercel Blob; only the token
                        request touches this app. `capture`-free file input
                        rather than a widget: the browser can resume nothing,
                        but it also loads no third-party script. */}
                     <input
                        ref={fileInput}
                        type="file"
                        accept={ACCEPT}
                        className="hidden"
                        onChange={(event) => {
                           void onFilesPicked(
                              event.target.files,
                              event.target
                           )
                        }}
                     />
                     <Button
                        type="button"
                        disabled={disabled || uploading}
                        variant="outline"
                        className="flex gap-2"
                        onClick={() => fileInput.current?.click()}
                     >
                        <ImagePlus className="h-4" />
                        <p>{uploading ? t('uploading') : t('uploadImage')}</p>
                     </Button>
                  </>
               ) : (
                  <CldUploadWidget
                     onSuccess={onCloudinaryUpload}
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
               )}

               {uploadError ? (
                  <span role="alert" className="text-xs text-destructive">
                     {uploadError}
                  </span>
               ) : null}
            </div>
         )}
      </div>
   )
}

export default ImageUpload
