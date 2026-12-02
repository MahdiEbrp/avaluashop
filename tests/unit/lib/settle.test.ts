import { settle } from '@/lib/settle'

describe('settle', () => {
   it('wraps a resolved value as ok', async () => {
      await expect(settle(Promise.resolve(42))).resolves.toEqual({
         ok: true,
         data: 42,
      })
   })

   it('captures rejection as a soft failure', async () => {
      const error = new Error('boom')
      await expect(settle(Promise.reject(error))).resolves.toEqual({
         ok: false,
      })
   })
})
