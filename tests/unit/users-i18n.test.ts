/**
 * The page is "کاربران", and it stays that way.
 *
 * `users` in this admin panel used to mean customers only — the page listed
 * customers, the nav item said "مشتریان", and the detail page said "پرونده
 * مشتری". Adding roles to the same page made that name wrong, but the wrongness
 * is subtle: `مشتریان` is still a correct word for a *segment* of the page, so a
 * translation review would not flag it. `statsCustomers` must keep saying
 * "مشتریان" for exactly that reason, while everything that names the page
 * itself says "کاربران".
 *
 * This test pins the four keys the rename touched, and the one it deliberately
 * did not.
 */
import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

interface Messages {
   adminNav: Record<string, string>
   adminProducts: Record<string, string>
   adminUsers: Record<string, string>
}

/**
 * `security/detect-non-literal-fs-filename` only accepts a literal path. This
 * one is literal in spirit — a URL built from *this* file's own location, so it
 * cannot point outside the repository — but the rule cannot see that, and the
 * disable is scoped to this single call rather than the file.
 */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved from this file's own URL, inside the repo
const readMessages = () => readFile(new URL('../../src/message/fa.json', import.meta.url), 'utf8')

const load = async (): Promise<Messages> => JSON.parse(await readMessages()) as Messages

describe('users page naming', () => {
   it('names the nav entry «کاربران», not «مشتریان»', async () => {
      const messages = await load()

      expect(messages.adminNav.users).toBe('کاربران')
   })

   it('names the way back and the detail page for a user, not a customer', async () => {
      const messages = await load()

      /* `backToUsers` lives under `adminProducts`: it is the link from a
         product page back to the seller who owns it, not from a user page. It
         still had to change — it pointed at a page now called «کاربران». */
      expect(messages.adminProducts.backToUsers).toBe('بازگشت به کاربران')
      expect(messages.adminUsers.detailTitle).toBe('پرونده کاربر')
   })

   it('keeps «مشتریان» on the customer statistics card', async () => {
      const messages = await load()

      /* This one is a count of customers, not the name of the page. Renaming it
         would make the four stat cards read «مدیران، مدیران». */
      expect(messages.adminUsers.statsCustomers).toBe('مشتریان')
      expect(messages.adminUsers.statsAdmins).toBe('مدیران')
   })

   it('no longer describes the page as a customer list', async () => {
      const messages = await load()

      for (const [key, value] of Object.entries(messages.adminUsers)) {
         if (key === 'statsCustomers' || key === 'statsBanned') continue
         expect({ key, value }).not.toEqual({
            key,
            value: expect.stringMatching(/^(مشتریان|پرونده مشتری|بازگشت به مشتریان)$/),
         })
      }
   })
})
