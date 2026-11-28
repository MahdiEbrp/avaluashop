import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../src/generated/prisma/client'

/* A seeded LCG: the demo dataset has to be reproducible, and Math.random()
   makes every reseed produce different numbers. */
let seed = 42

function nextRandom(): number {
   seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
   return seed / 2_147_483_648
}

function getRandomFloat(min: number, max: number, precision: number): number {
   if (min >= max || precision < 0) {
      throw new Error(
         'Invalid input: min should be less than max and precision should be non-negative.'
      )
   }

   const range = max - min
   const randomValue = nextRandom() * range + min

   return Number.parseFloat(randomValue.toFixed(precision))
}

function getRandomIntInRange(min: number, max: number) {
   return Math.floor(nextRandom() * (max - min) + min)
}

function getRandomDate(start: Date, end: Date): Date {
   return new Date(
      start.getTime() + nextRandom() * (end.getTime() - start.getTime())
   )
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

   const providers = ['پارسیان', 'پاسارگاد', 'دی']

   const owners = ['admin@avaluashop.com']

   const categories = [
      'اکسسوری زنانه',
      'زیورآلات',
      'کیف زنانه',
      'عینک آفتابی زنانه',
      'شال و روسری',
      'اکسسوری مو',
      'ساعت زنانه',
   ]

   const products = [
      {
         title: 'گردنبند ظریف مروارید آوالونا',
         brand: 'آوالونا',
         categories: ['زیورآلات'],
         keywords: ['گردنبند', 'مروارید', 'زیورآلات'],
         price: 690_000,
         images: ['https://lemanoosh.com/app/uploads/bkid-pipe-01.jpg'],
      },
      {
         title: 'کیف دوشی چرمی کلاسیک وانا',
         brand: 'وانا استایل',
         categories: ['کیف زنانه'],
         keywords: ['کیف', 'چرم', 'دوشی'],
         price: 980_000,
         images: [
            'https://lemanoosh.com/app/uploads/BO_2019_A1_Natural_Brushed_05-768x1156.jpg',
         ],
      },
      {
         title: 'عینک آفتابی فریم گربه‌ای لونا',
         brand: 'لونا اپتیک',
         categories: ['عینک آفتابی زنانه'],
         keywords: ['عینک', 'آفتابی', 'زنانه'],
         price: 750_000,
         images: [
            'https://lemanoosh.com/app/uploads/gerhardt-kellermann-zeitmagazin-10.jpg',
         ],
      },
      {
         title: 'شال حریر طرح‌دار بهاره مونوکل',
         brand: 'مونوکل',
         categories: ['شال و روسری'],
         keywords: ['شال', 'روسری', 'حریر'],
         price: 420_000,
         images: [
            'https://lemanoosh.com/app/uploads/plp-women-footwear-sneakers-04-07-768x1246.jpg',
         ],
      },
      {
         title: 'ساعت مچی زنانه بند استیل زون',
         brand: 'زون واچ',
         categories: ['ساعت زنانه'],
         keywords: ['ساعت', 'زنانه', 'استیل'],
         price: 1_290_000,
         images: ['https://lemanoosh.com/app/uploads/0055-768x1023.jpg'],
      },
      {
         title: 'گیره مو صدفی دست‌ساز کارل',
         brand: 'کارل دیزاین',
         categories: ['اکسسوری مو'],
         keywords: ['گیره مو', 'صدفی', 'اکسسوری'],
         price: 290_000,
         images: [
            'https://lemanoosh.com/app/uploads/carl-hauser-0121-768x993.jpg',
         ],
      },
      {
         title: 'دستبند زنجیری مینیمال کارل',
         brand: 'کارل دیزاین',
         categories: ['زیورآلات'],
         keywords: ['دستبند', 'زنجیری', 'مینیمال'],
         price: 520_000,
         images: [
            'https://lemanoosh.com/app/uploads/carl-hauser-020-768x973.jpg',
         ],
      },
      {
         title: 'ست تل و کش مو مخمل برایت',
         brand: 'برایت',
         categories: ['اکسسوری زنانه'],
         keywords: ['تل مو', 'کش مو', 'مخمل'],
         price: 340_000,
         images: [
            'https://lemanoosh.com/app/uploads/Orange_white-_Helmet_01.jpg',
         ],
      },
   ]

   const blogPosts = [
      {
         slug: 'how-can-ai',
         title: 'راهنمای ست کردن زیورآلات ظریف با استایل روزمره و رسمی',
         description:
            'چگونه با انتخاب گردنبند، دستبند و گوشواره‌های هماهنگ، جلوه‌ای شیک و ماندگار بسازیم.',
         image: 'https://media.product.which.co.uk/prod/images/original/3cc919e52b08-apple-wwcd23-vision-pro-lifestyle-working-230605.jpg',
         categories: ['زیورآلات', 'راهنمای استایل'],
         content:
            "در دنیای مد امروز، اکسسوری‌های ظریف نقش کلیدی در تکمیل استایل روزمره و رسمی ایفا می‌کنند. انتخاب هوشمندانه یک گردنبند مروارید یا زنجیر مینیمال در کنار ساعت مچی ظریف، بدون شلوغ کردن ظاهر، جلوه‌ای متمایز و چشم‌نواز ایجاد می‌کند. <MDXImage alt='زیورآلات زنانه آوالونا' src='https://cdn.dribbble.com/users/1358460/screenshots/14313986/media/cf14d4ef432f3a05078df0ac1d1e7387.jpg' /> برای استایل‌های کژوال و روزانه، ترکیب دو زنجیر با طول‌های متفاوت و یک دستبند ظریف بهترین انتخاب است. در مهمانی‌ها و موقعیت‌های رسمی نیز می‌توانید بر یک قطعه شاخص تمرکز کنید تا تعادل رنگی میان لباس، کیف و زیورآلات به‌خوبی حفظ شود.",
      },
      {
         slug: 'how-ai-generated',
         title: 'نکات طلایی برای انتخاب کیف و عینک آفتابی متناسب با فرم چهره و اندام',
         description:
            'بررسی اصول هماهنگی رنگ، ابعاد کیف دستی و فریم عینک آفتابی برای استایل چهارفصل.',
         image: 'https://pbs.twimg.com/media/Fx5CjjBWcAEEte0.jpg',
         categories: ['کیف زنانه', 'عینک آفتابی'],
         content:
            "کیف دستی و عینک آفتابی دو رکن جدایی‌ناپذیر در استایل بیرون از خانه هستند. هنگام انتخاب فریم عینک آفتابی، توجه به فرم صورت اهمیت زیادی دارد؛ فریم‌های گربه‌ای و زاویه‌دار برای چهره‌های گرد تعادل فوق‌العاده‌ای ایجاد می‌کنند و فریم‌های بیضی برای چهره‌های زاویه‌دار بسیار مناسب هستند. <MDXImage alt='استایل کیف و عینک زنانه' src='https://cdn.dribbble.com/users/1358460/screenshots/14313986/media/cf14d4ef432f3a05078df0ac1d1e7387.jpg' /> در انتخاب کیف دوشی یا دستی نیز تناسب اندازه کیف با کاربری روزانه و هماهنگی یراق‌آلات فلزی آن با ساعت یا زیورآلات، راز یک استایل یکدست و حرفه‌ای است.",
      },
      {
         slug: 'sci-fi-environmental',
         title: 'روش‌های نگهداری از شال، روسری و اکسسوری‌های دست‌ساز برای افزایش ماندگاری',
         description:
            'توصیه‌های کاربردی برای شست‌وشو، نگهداری و حفظ درخشش اکسسوری‌ها و پارچه‌های لطیف.',
         image: 'https://intl.nothing.tech/cdn/shop/files/PC2_2160x.jpg?v=1680179311',
         categories: ['مراقبت و نگهداری', 'شال و روسری'],
         content:
            "نگهداری اصولی از اکسسوری‌های ظریف و شال‌های حریر و ابریشمی باعث می‌شود زیبایی و کیفیت اولیه آن‌ها برای سال‌ها حفظ شود. توصیه می‌شود زیورآلات را دور از رطوبت مستقیم و عطر نگهداری کنید و پس از هر بار استفاده با دستمال نرم و خشک تمیز نمایید. <MDXImage alt='مراقبت از اکسسوری زنانه' src='https://cdn.dribbble.com/users/1358460/screenshots/14313986/media/cf14d4ef432f3a05078df0ac1d1e7387.jpg' /> همچنین برای شست‌وشوی شال و روسری‌های لطیف، استفاده از آب سرد و شوینده ملایم بدون چلاندن پارچه بهترین روش برای جلوگیری از آسیب به بافت و رنگ آن است.",
      },
   ]

   const banners = [
      {
         image: 'https://marketplace.canva.com/EAFgoIbXL34/1/0/1600w/canva-beige-minimalist-mother%27s-day-sale-promotional-banner-YpclZeIn87Q.jpg',
         label: 'کلکسیون بهاره اکسسوری زنانه آوالونا',
      },
      {
         image: 'https://globaltv.es/wp-content/uploads/2022/10/bang-olufsen-salon.webp',
         label: 'زیورآلات دست‌ساز و مینیمال با طراحی ماندگار',
      },
      {
         image: 'https://marketplace.canva.com/EAFhXw50O8Q/1/0/1600w/canva-beige-minimalist-fashion-collection-photo-collage-banner-VTuOcmKhSd4.jpg',
         label: 'جدیدترین کیف‌ها و شال‌های فصل با ارسال سریع',
      },
      {
         image: 'https://marketplace.canva.com/EAFOMzwkPtk/1/0/1600w/canva-chic-website-homepage-fashion-collage-banner-QtOtaBX5FCE.jpg',
         label: 'تخفیف‌های ویژه آخر فصل در آوالونا شاپ',
      },
   ]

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
         const createdProduct = await prisma.product.create({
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
                        description:
                           'برند منتخب اکسسوری و زیورآلات زنانه در آوالونا شاپ.',
                        logo: 'https://cdn.logojoy.com/wp-content/uploads/20221122125557/morridge-coffee-vintage-logo-600x392.png',
                     },
                  },
               },
               description:
                  'اکسسوری زنانه با طراحی ظریف، کیفیت ساخت بالا و مناسب استفاده روزمره و مجلسی.',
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
            name: 'امیرحسین محمدی',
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
         name: 'امیرحسین محمدی',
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

   for (let i = 0; i < 10; i++) {
      await prisma.order.create({
         data: {
            createdAt: getRandomDate(new Date(2023, 2, 27), new Date()),
            payable: getRandomFloat(20, 100, 2),
            discount: getRandomFloat(20, 100, 2),
            shipping: getRandomFloat(20, 100, 2),
            status: 'Processing',
            user: { connect: { id: user.id } },
            isPaid: true,
            payments: {
               create: {
                  status: 'Processing',
                  isSuccessful: true,
                  payable: getRandomFloat(20, 100, 2),
                  refId: getRandomFloat(1, 200, 2).toString(),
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
