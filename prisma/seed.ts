import { PrismaPg } from '@prisma/adapter-pg'
import { addMilliseconds, differenceInMilliseconds, subYears } from 'date-fns'

import { PrismaClient } from '../src/generated/prisma/client'
import { assertToman } from '../src/lib/money'
import seedMessages from '../src/message/seed.json'

/* A seeded LCG: the demo dataset has to be reproducible, and Math.random()
   makes every reseed produce different numbers. */
let seed = 42

function nextRandom(): number {
   seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
   return seed / 2_147_483_648
}

/** Demo order amounts: whole Toman, from 20,000 to 100,000. */
function getRandomToman(min: number, max: number): number {
   return assertToman(getRandomIntInRange(min, max))
}

function getRandomIntInRange(min: number, max: number) {
   return Math.floor(nextRandom() * (max - min) + min)
}

function getRandomBoolean() {
   return getRandomIntInRange(0, 2) !== 0
}

const prisma = new PrismaClient({
   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
})

async function main() {
   const createdProducts = [],
      createdProviders = []

   const {
      providers,
      categories,
      products,
      blogPosts,
      banners,
      brandDescription,
      productDescription,
      authorName,
   } = seedMessages

   const owners = ['admin@avaluashop.com']

   try {
      for (const banner of banners) {
         const { image, label } = banner

         await prisma.banner.create({
            data: {
               image,
               label,
            },
         })
      }

      console.log('Created Banners...')
   } catch {
      // reseeding over an existing database is expected to collide here
      console.error('Could not create banners...')
   }

   try {
      for (const owner of owners) {
         await prisma.owner.create({
            data: {
               email: owner,
            },
         })
      }

      console.log('Created Owners...')
   } catch {
      // reseeding over an existing database is expected to collide here
      console.error('Could not create owners...')
   }

   try {
      for (const category of categories) {
         await prisma.category.create({
            data: {
               title: category,
            },
         })
      }

      console.log('Created Categories...')
   } catch {
      // reseeding over an existing database is expected to collide here
      console.error('Could not create Categories...')
   }

   try {
      for (const product of products) {
         /* Annotated because `createdProducts.push(createdProduct)` and the
            `createdProducts` length inside this same initializer make the type
            self-referential, which `noImplicitAny` cannot infer. */
         const createdProduct: Awaited<
            ReturnType<typeof prisma.product.create>
         > = await prisma.product.create({
            data: {
               isAvailable: createdProducts.length === 0 || getRandomBoolean(),
               title: product.title,
               price: product.price,
               stock: getRandomIntInRange(3, 20),
               discount: getRandomIntInRange(10_000, 90_000),
               brand: {
                  connectOrCreate: {
                     where: {
                        title: product.brand,
                     },
                     create: {
                        title: product.brand,
                        description: brandDescription,
                        logo: 'https://cdn.logojoy.com/wp-content/uploads/20221122125557/morridge-coffee-vintage-logo-600x392.png',
                     },
                  },
               },
               description: productDescription,
               images: product.images,
               keywords: product.keywords,
               categories: {
                  connect: {
                     title: product.categories[0],
                  },
               },
            },
            include: {
               categories: true,
            },
         })

         createdProducts.push(createdProduct)
      }

      console.log('Created Products...')
   } catch {
      // reseeding over an existing database is expected to collide here
      console.error('Could not create products...')
   }

   try {
      await prisma.author.create({
         data: {
            name: authorName,
            email: 'admin@avaluashop.com',
            blogs: {
               create: blogPosts,
            },
         },
      })

      console.log('Created Authors...')
   } catch {
      // reseeding over an existing database is expected to collide here
      console.error('Could not create authors...')
   }

   const user = await prisma.user.create({
      data: {
         email: 'admin@avaluashop.com',
         name: authorName,
         cart: {
            create: {},
         },
         wishlist: {
            connect: {
               id: createdProducts[
                  getRandomIntInRange(0, createdProducts.length - 1)
               ].id,
            },
         },
      },
   })

   console.log('Created Users...')

   for (const provider of providers) {
      const createdProvider = await prisma.paymentProvider.create({
         data: {
            title: provider,
         },
      })

      createdProviders.push(createdProvider)
   }

   console.log('Created Providers...')

   const now = new Date()
   const rangeStart = subYears(now, 3)

   for (let i = 0; i < 10; i++) {
      await prisma.order.create({
         data: {
            createdAt: addMilliseconds(
               rangeStart,
               nextRandom() * differenceInMilliseconds(now, rangeStart)
            ),
            /* Monetary columns are integer Toman; seeding fractions would now
               fail the insert instead of rounding silently. */
            payable: getRandomToman(20_000, 100_000),
            discount: getRandomToman(20_000, 100_000),
            shipping: getRandomToman(20_000, 100_000),
            status: 'Processing',
            user: { connect: { id: user.id } },
            isPaid: true,
            payments: {
               create: {
                  status: 'Processing',
                  isSuccessful: true,
                  payable: getRandomToman(20_000, 100_000),
                  refId: String(getRandomIntInRange(1000, 200_000)),
                  user: {
                     connect: { id: user.id },
                  },
                  provider: {
                     connect: {
                        id: createdProviders[
                           getRandomIntInRange(0, createdProviders.length - 1)
                        ].id,
                     },
                  },
               },
            },
            orderItems: {
               create: {
                  productId:
                     createdProducts[
                        getRandomIntInRange(0, createdProducts.length - 1)
                     ]?.id,
                  count: 1,
                  price: createdProducts[
                     getRandomIntInRange(0, createdProducts.length - 1)
                  ].price,
                  discount: 0,
               },
            },
         },
      })
   }

   console.log('Created Orders...')
}

/* `tsx` compiles this file to CommonJS, so top-level await is not available.
   The rejection handler is what makes `prisma db seed` exit non-zero: the error
   is rethrown after the pool is closed. */
main()
   .then(() => prisma.$disconnect())
   .catch(async (error: unknown) => {
      console.error(error)
      await prisma.$disconnect()
      throw error
   })
