/**
 * Fault-isolation helper for the admin dashboard: each data source settles
 * independently so one broken query can never blank the whole page. A failed
 * section renders its own inline error instead of throwing to the boundary.
 */
export type Settled<T> = { ok: true; data: T } | { ok: false }

export const settle = async <T>(promise: Promise<T>): Promise<Settled<T>> => {
   try {
      const data = await promise
      return { ok: true, data }
   } catch {
      return { ok: false }
   }
}
