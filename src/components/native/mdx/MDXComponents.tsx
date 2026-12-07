import ConsCard from '@/components/native/mdx/ConsCard'
import ProsCard from '@/components/native/mdx/ProsCard'
import Step from '@/components/native/mdx/Step'
import Image from 'next/image'

type MDXImageProps = Readonly<{
   alt: string
   src: string
}>

type CalloutProps = Readonly<{
   emoji: React.ReactNode
   children: React.ReactNode
}>

function MDXImage({ alt, src }: MDXImageProps) {
   return (
      <div className="relative my-6 aspect-video w-full">
         <Image
            alt={alt}
            className="rounded-lg object-contain"
            src={src}
            fill
            sizes="(min-width: 1000px) 30vw, 50vw"
         />
      </div>
   )
}

function Callout({ emoji, children }: CalloutProps) {
   return (
      <div className="my-8 flex rounded-lg bg-muted p-4">
         <div className="mr-4 flex w-4 items-center">{emoji}</div>
         <div className="w-full">{children}</div>
      </div>
   )
}

function Header({ title }: Readonly<{ title: string }>) {
   return (
      <h2 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-normal">
         {title}
      </h2>
   )
}

const MDXComponents = {
   MDXImage,
   Callout,
   ConsCard,
   ProsCard,
   Step,
   Header,
}

export default MDXComponents
