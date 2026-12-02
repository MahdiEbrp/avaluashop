import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'

export interface BlogPost {
   title: string
   image: string
   slug: string
   /* Prisma `User.name` is nullable; the card already renders `author?.name`. */
   author?: { name: string | null } | null
}

export function BlogPostCard({ post }: Readonly<{ post: BlogPost }>) {
   const t = useTranslations('blogCard')
   const { title, image, slug, author } = post

   return (
      <Link href={`/blog/${slug}`}>
         <Card className="h-full">
            <CardHeader className="p-0">
               <div className="relative h-60 w-full">
                  <Image
                     className="rounded-t-lg object-cover"
                     src={image}
                     alt={t('imageAlt')}
                     fill
                     sizes="(min-width: 1000px) 30vw, 50vw"
                  />
               </div>
            </CardHeader>
            <CardContent className="grid gap-4 p-4">
               <h5 className="">{title}</h5>
            </CardContent>
            <CardFooter>
               <p className="block text-sm text-foreground dark:text-muted-foreground">
                  <span>{author?.name}</span>
               </p>
            </CardFooter>
         </Card>
      </Link>
   )
}
