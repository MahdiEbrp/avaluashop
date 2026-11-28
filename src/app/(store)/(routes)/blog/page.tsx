import { BlogPostCard } from '@/components/native/BlogCard'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export default async function Index() {
   const blogs = await prisma.blog.findMany({
      include: { author: true },
   })

   return (
      <div className="flex flex-col border-border">
         <h3 className="mb-6 text-2xl font-bold tracking-tight md:text-4xl">
            مقالات وبلاگ
         </h3>
         <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {blogs.map((post) => (
               <BlogPostCard key={post.slug} post={post} />
            ))}
         </div>
      </div>
   )
}
