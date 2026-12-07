import { BlogPostCard } from '@/components/native/BlogCard'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'

export const dynamic = 'force-dynamic'

export default async function Index() {
   const [t, blogs] = await Promise.all([
      getTranslations('blog'),
      prisma.blog.findMany({
         include: { author: { select: { name: true } } },
      }),
   ])

   return (
      <div className="flex flex-col border-border">
         <h3 className="mb-6 text-2xl font-bold tracking-normal md:text-4xl">
            {t('heading')}
         </h3>
         <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {blogs.map((post) => (
               <BlogPostCard key={post.slug} post={post} />
            ))}
         </div>
      </div>
   )
}
