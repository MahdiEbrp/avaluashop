/**
 * Linear-time contact validators with bounded input length (zero backtracking / ReDoS risk).
 */

const SIMPLE_ASCII_TOKEN = /^[a-zA-Z0-9._+-]+$/
const DOMAIN_LABEL = /^[a-zA-Z0-9-]+$/
const ALPHA_TLD = /^[a-zA-Z]{2,24}$/
const IRANIAN_MOBILE_OR_LANDLINE = /^0\d{9,10}$/

export function isEmailValid(value: string): boolean {
   if (!value || value.length < 5 || value.length > 200) return false

   const atIndex = value.indexOf('@')
   if (atIndex <= 0 || atIndex !== value.lastIndexOf('@')) return false

   const local = value.slice(0, atIndex)
   const domain = value.slice(atIndex + 1)
   if (local.length > 64 || !SIMPLE_ASCII_TOKEN.test(local)) return false
   if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return false
   }

   const labels = domain.split('.')
   const tld = labels.at(-1)
   if (labels.length < 2 || !tld || !ALPHA_TLD.test(tld)) return false

   return labels.every(
      (label) =>
         label.length > 0 &&
         label.length <= 63 &&
         !label.startsWith('-') &&
         !label.endsWith('-') &&
         DOMAIN_LABEL.test(label)
   )
}

export function isIranianPhoneNumberValid(phoneNumber: string): boolean {
   if (!phoneNumber || phoneNumber.length > 16) return false
   return IRANIAN_MOBILE_OR_LANDLINE.test(phoneNumber)
}
