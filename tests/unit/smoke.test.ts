import requestConfig from '@/i18n/request'
import { cn, isVariableValid, validateBoolean } from '@/lib/utils'
import messages from '@/message/fa.json'
import { format } from 'date-fns-jalali'

describe('utils smoke', () => {
   it('merges classes', () => {
      expect(cn('p-2', 'p-4')).toBe('p-4')
   })

   it('formats Jalali dates via date-fns-jalali', () => {
      expect(format(new Date('2024-01-15T00:00:00Z'), 'PPP')).toContain('دی')
   })

   it('validates variables', () => {
      expect(isVariableValid(0)).toBe(true)
      expect(isVariableValid(null)).toBe(false)
      expect(validateBoolean(true, true)).toBe(true)
   })

   it('configures next-intl request config with fa locale and messages', async () => {
      const resolved = await requestConfig({
         locale: 'fa',
      } as Parameters<typeof requestConfig>[0])
      expect(resolved).toEqual({
         locale: 'fa',
         messages,
      })
   })
})
