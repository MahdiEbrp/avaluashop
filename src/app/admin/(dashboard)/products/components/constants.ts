/**
 * Shared, non-client constants for the admin products section.
 *
 * Keep these in a plain module — NOT in the `'use client'` table component.
 * Server components may render client components, but importing a plain value
 * (like a number constant) from a `'use client'` module yields a client
 * reference proxy, not the value. In production that proxy reached Prisma as
 * `stock: { lte: [object Function] }` and threw PrismaClientValidationError
 * (digest 2664149495).
 */

/** Stock at or below this level is considered «low stock» for list filters and badges. */
export const LOW_STOCK_THRESHOLD = 5
