/**
 * Maps the API's error codes to translation keys under `adminAttributes`.
 *
 * The APIs answer with a machine code (`OPTION_IN_USE`, `ATTRIBUTE_KEY_EXISTS`)
 * so a caller can branch on it. A Persian sentence in the response body would
 * couple the API to one language and make the code untestable, so the mapping
 * lives here instead — one table, used by every toast in the admin.
 */
export type AttributeErrorKey =
   | 'errAttributeNotFound'
   | 'errAttributeKeyExists'
   | 'errAttributeTypeInUse'
   | 'errOptionNotFound'
   | 'errOptionExists'
   | 'errOptionInUse'
   | 'errInvalidAttribute'
   | 'errInvalidOption'
   | 'errCategoryNotFound'
   | 'errGroupNotFound'
   | 'errGroupNameExists'
   | 'errGroupInUse'
   | 'errUnauthorized'
   | 'errGeneric'

const CODE_KEYS: Record<string, AttributeErrorKey> = {
   ATTRIBUTE_NOT_FOUND: 'errAttributeNotFound',
   ATTRIBUTE_ID_REQUIRED: 'errAttributeNotFound',
   ATTRIBUTE_KEY_EXISTS: 'errAttributeKeyExists',
   ATTRIBUTE_TYPE_IN_USE: 'errAttributeTypeInUse',
   OPTION_NOT_FOUND: 'errOptionNotFound',
   OPTION_ALREADY_EXISTS: 'errOptionExists',
   OPTION_IN_USE: 'errOptionInUse',
   INVALID_ATTRIBUTE: 'errInvalidAttribute',
   INVALID_OPTION: 'errInvalidOption',
   INVALID_QUERY: 'errInvalidAttribute',
   CATEGORY_NOT_FOUND: 'errCategoryNotFound',
   ATTRIBUTE_GROUP_NOT_FOUND: 'errGroupNotFound',
   ATTRIBUTE_GROUP_NAME_EXISTS: 'errGroupNameExists',
   ATTRIBUTE_GROUP_NOT_EMPTY: 'errGroupInUse',
   UNAUTHORIZED: 'errUnauthorized',
}

/**
 * Resolve the code in an API response body to a translation key.
 *
 * Falls back to `errGeneric` for anything unrecognised — a 500 with no body, a
 * proxy's HTML error page, a code added to the API later. Falling back beats
 * throwing inside an error handler.
 */
export function attributeErrorKey(code: unknown): AttributeErrorKey {
   if (typeof code !== 'string') return 'errGeneric'

   return CODE_KEYS[code] ?? 'errGeneric'
}

/** Read `{ message }` from a failed response without failing on a non-JSON body. */
export async function readErrorCode(response: Response): Promise<string> {
   try {
      const body: unknown = await response.json()

      if (body !== null && typeof body === 'object' && 'message' in body) {
         const { message } = body

         return typeof message === 'string' ? message : ''
      }

      return ''
   } catch {
      /* An empty body, an HTML error page from the platform, a truncated
         stream — all of them mean «no code», which maps to the generic error. */
      return ''
   }
}
