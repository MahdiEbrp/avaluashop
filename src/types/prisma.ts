import type { Prisma } from '@/generated/prisma/client'

interface UserSensitiveOmit {
   otpHash: true
   otpExpiresAt: true
   otpAttempts: true
   emailUnsubscribeToken: true
}

export type ProductWithIncludes = Prisma.ProductGetPayload<{
   include: {
      brand: true
      categories: true
      variants: {
         select: {
            price: true
            discount: true
            stock: true
            isAvailable: true
         }
      }
   }
}>

export type UserWithIncludes = Prisma.UserGetPayload<{
   omit: UserSensitiveOmit
   include: {
      addresses: true
      orders: {
         include: {
            orderItems: {
               include: {
                  product: true
               }
            }
         }
      }
   }
}>

export type OrderWithIncludes = Prisma.OrderGetPayload<{
   include: {
      address: true
      discountCode: true
      user: {
         omit: UserSensitiveOmit
         include: {
            addresses: true
            payments: true
            orders: true
         }
      }
      payments: {
         include: {
            provider: {
               omit: {
                  credentialsEncrypted: true
               }
            }
         }
      }
      orderItems: {
         include: {
            product: {
               include: {
                  brand: true
                  categories: true
               }
            }
         }
      }
      refund: true
   }
}>

export type BannerWithIncludes = Prisma.BannerGetPayload<{
   include: {
      categories: true
   }
}>
