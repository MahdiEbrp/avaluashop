import { PrismaPg } from '@prisma/adapter-pg'
import { addMilliseconds, differenceInMilliseconds, subYears } from 'date-fns'

import { PrismaClient } from '../src/generated/prisma/client'
import { normalizeDatabaseUrl } from '../src/lib/database-url'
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
   adapter: new PrismaPg({
      connectionString: normalizeDatabaseUrl(process.env.DATABASE_URL),
   }),
})

/**
 * Whether this run may plant the demo administrator.
 *
 * Three independent conditions, all of which must hold:
 *   1. `NODE_ENV` is not `production`;
 *   2. `SEED_DEMO_ADMIN` is not explicitly `false`;
 *   3. the deployment has not been installed — a completed wizard means a real
 *      operator already chose an account, and a reseed must never add another
 *      one behind their back. Condition 3 also protects an operator who runs
 *      the seed on a production database with `NODE_ENV` unset.
 *
 * Reading the installation state is the only interaction the seed has with it;
 * the seed never writes `InstallationState`.
 */
async function demoOwnerAllowed(): Promise<boolean> {
   if (process.env.NODE_ENV === 'production') return false
   if (process.env.SEED_DEMO_ADMIN === 'false') return false

   try {
      const state = await prisma.installationState.findUnique({
         where: { id: 'default' },
         select: { completedAt: true },
      })

      if (state?.completedAt) return false
   } catch {
      /* Table missing on a very old database: the demo owner is still only a
         development convenience, so the remaining checks decide. */
   }

   return true
}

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

   /* Never in production: a seeded administrator would be an account nobody
      chose, with an e-mail anyone reading this file knows. Development gets one
      explicitly (the e2e suite signs in with its OTP), and the seed never
      touches `InstallationState` — installing is the wizard's job, and a seed
      that could mark a deployment installed would be a way to skip the SMTP
      proof. */
   const owners = (await demoOwnerAllowed()) ? ['admin@avaluashop.com'] : []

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

   /* Idempotent on purpose: a reseed must not fail, and re-running it must not
      reset the password an operator set in the wizard. `createMany` with
      `skipDuplicates` is a single statement, so there is no window in which the
      row exists twice. */
   if (owners.length > 0) {
      await prisma.owner.createMany({
         data: owners.map((email) => ({ email })),
         skipDuplicates: true,
      })

      console.log('Created Owners (development only)...')
   } else {
      console.log('Skipped Owners: production seed never creates an admin')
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
