import { attributeErrorKey, readErrorCode } from '@/lib/admin/attribute-errors'

describe('attributeErrorKey', () => {
   it('maps a code the API actually sends', () => {
      expect(attributeErrorKey('ATTRIBUTE_KEY_EXISTS')).toBe(
         'errAttributeKeyExists'
      )
      expect(attributeErrorKey('OPTION_IN_USE')).toBe('errOptionInUse')
   })

   it('maps the group codes added for T2', () => {
      expect(attributeErrorKey('ATTRIBUTE_GROUP_NAME_EXISTS')).toBe(
         'errGroupNameExists'
      )
      expect(attributeErrorKey('ATTRIBUTE_GROUP_NOT_FOUND')).toBe(
         'errGroupNotFound'
      )
   })

   it('falls back to the generic message for an unknown code', () => {
      /* A proxy's HTML page, a 500 with no body, a code added later. */
      expect(attributeErrorKey('SOMETHING_NEW')).toBe('errGeneric')
   })

   it('falls back for a non-string code', () => {
      /* `undefined` means "the body had no code", which is not the same as
         omitting the argument; the cast keeps that intent explicit. */
      expect(attributeErrorKey(undefined as string | undefined)).toBe(
         'errGeneric'
      )
      expect(attributeErrorKey(404)).toBe('errGeneric')
      expect(attributeErrorKey(null)).toBe('errGeneric')
   })
})

const response = (body: string, init?: ResponseInit) => new Response(body, init)

describe('readErrorCode', () => {
   it('reads the message field', async () => {
      expect(
         await readErrorCode(
            response(JSON.stringify({ message: 'OPTION_IN_USE' }))
         )
      ).toBe('OPTION_IN_USE')
   })

   it('returns an empty string for a body without a message', async () => {
      expect(await readErrorCode(response(JSON.stringify({ ok: false })))).toBe(
         ''
      )
      expect(await readErrorCode(response(JSON.stringify(null)))).toBe('')
   })

   it('returns an empty string when the message is not a string', async () => {
      expect(await readErrorCode(response(JSON.stringify({ message: 42 })))).toBe(
         ''
      )
   })

   it('does not throw on a non-JSON body', async () => {
      /* The platform returns an HTML page on a gateway timeout; parsing it
         must not throw inside an error handler. */
      expect(await readErrorCode(response('<html>502</html>'))).toBe('')
      expect(await readErrorCode(response(''))).toBe('')
   })
})
