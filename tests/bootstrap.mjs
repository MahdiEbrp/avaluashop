/**
 * Shared fixtures for the two black-box suites.
 *
 * The project has no seed script and no demo data — deliberately. These
 * helpers instead build the minimum real state a suite needs, through the
 * same surface a browser would use, against whatever database the harness is
 * pointed at (CI provisions a throwaway PostgreSQL service for exactly this):
 *
 *   - `ensureInstalled` completes the install wizard on an *uninstalled*
 *     database — which is how the first administrator comes to exist — and
 *     otherwise adopts the existing installation (an installed database is
 *     never re-opened, and its primary administrator is used for OTP sign-in).
 *   - `adminCookieFor` signs an administrator in through the real admin OTP
 *     handshake.
 *   - `createCatalogProduct` creates one brand, one category and one
 *     purchasable product through the admin API.
 *   - `createCheckoutOrder` drives a real checkout (address → cart → order)
 *     and then performs the two writes settlement normally owns. They are
 *     impossible over HTTP without a gateway, so they are done here, plainly
 *     marked as fixtures: marking the order paid/processing, the way Tabapay's
 *     verified callback would, and inserting the Payment row the read-only
 *     settlement assertion needs.
 *
 * If the database is not disposable, do not run the suites against it: they
 * create and delete rows by design.
 */
import { check, currentOtp, dbQuery, req } from './harness.mjs'

const stamp = () =>
   `${Date.now()}${Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, '0')}`

/**
 * Guarantees a signed-in administrator story exists. Returns the owner e-mail
 * to authenticate with and how `legacy` (installed pre-wizard) should read, or
 * `null` when the database cannot provide one.
 */
export async function ensureInstalled() {
   const status = await req('/api/install/status')
   const snapshot = status.json ?? {}

   if (snapshot.status === 'installed') {
      /* Administrators live in `User` since the Owner merge: they are the rows
         that are not storefront customers, in the order they were created. */
      const [owner] = await dbQuery(
         'SELECT email FROM "User" WHERE "isCustomer" = false ORDER BY "createdAt" ASC LIMIT 1'
      )
      check(
         'bootstrap: the installed database holds an administrator',
         Boolean(owner?.email),
         owner?.email ?? 'no administrator row — cannot sign in'
      )
      return owner?.email
         ? { ownerEmail: owner.email, legacy: snapshot.legacy === true }
         : null
   }

   if (
      status.status !== 200 ||
      snapshot.status !== 'uninstalled' ||
      snapshot.installable !== true
   ) {
      check(
         'bootstrap: the install surface answers honestly on a fresh database',
         false,
         `${status.status} · ${snapshot.status ?? '?'} · installable=${snapshot.installable ?? '?'}`
      )
      return null
   }

   const id = stamp()
   const password = `E2e-Install-${id}-Passphrase`
   const ownerEmail = `e2e-owner-${id}@example.com`
   const complete = await req('/api/install/complete', {
      method: 'POST',
      body: {
         admin: {
            name: 'E2E Administrator',
            email: ownerEmail,
            password,
            confirmPassword: password,
         },
      },
   })
   check(
      'bootstrap: the install wizard completes on the fresh database',
      complete.status === 201 && complete.json?.status === 'success',
      `${complete.status} ${complete.text.slice(0, 120)}`
   )

   return complete.status === 201
      ? { ownerEmail, legacy: false }
      : null
}

/** The real admin OTP handshake, end to end. */
export async function adminCookieFor(ownerEmail) {
   const tryRes = await req('/api/admin/auth/otp/email/try', {
      method: 'POST',
      body: { email: ownerEmail },
   })
   check(
      'bootstrap: admin OTP is issued for the administrator',
      tryRes.status === 200,
      `${tryRes.status}`
   )

   const issued = await currentOtp('User', ownerEmail)
   const verify = await req('/api/admin/auth/otp/email/verify', {
      method: 'POST',
      body: { email: ownerEmail, OTP: issued },
   })
   const session = verify.setCookie
      .find((c) => c.startsWith('admin-token='))
      ?.split(';')[0]
   check(
      'bootstrap: admin session established',
      verify.status === 200 && Boolean(session),
      `${verify.status}`
   )

   return session ? `${session}; admin-logged-in=true` : null
}

/** One purchasable product, built the way an operator would enter it. */
export async function createCatalogProduct(adminCookie) {
   const id = stamp()

   const brand = await req('/api/admin/brands', {
      method: 'POST',
      cookie: adminCookie,
      body: { title: `E2E Product Brand ${id}`, logo: '/e2e.png' },
   })
   check(
      'bootstrap: a brand exists for the catalog product',
      brand.status === 201 && Boolean(brand.json?.id),
      `${brand.status}`
   )

   const category = await req('/api/admin/categories', {
      method: 'POST',
      cookie: adminCookie,
      body: {
         title: `E2E Product Category ${id}`,
         description: 'created by the e2e suite',
      },
   })
   check(
      'bootstrap: a category exists for the catalog product',
      category.status === 201 && Boolean(category.json?.id),
      `${category.status}`
   )

   if (brand.status !== 201 || category.status !== 201) return null

   const product = await req('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
         title: `E2E Product ${id}`,
         description: 'created by the e2e suite',
         images: ['/e2e.png'],
         price: 100_000,
         discount: 0,
         stock: 50,
         categoryId: category.json.id,
         brandId: brand.json.id,
         isAvailable: true,
      },
   })
   check(
      'bootstrap: a purchasable product exists',
      product.status === 201 && Boolean(product.json?.id),
      `${product.status} ${product.text.slice(0, 80)}`
   )

   return product.status === 201 ? product.json.id : null
}

/**
 * A real checkout: address over HTTP, one line in the cart, order created by
 * the orders endpoint. The two writes settlement owns (paid + Processing, and
 * the Payment row) cannot happen over HTTP without a gateway, so they are
 * applied directly here and are the only SQL in the fixture path — the same
 * way the suites insert throwaway customers.
 */
export async function createCheckoutOrder({ cookie, productId, userEmail }) {
   const address = await req('/api/addresses', {
      method: 'POST',
      cookie,
      body: {
         city: 'تهران',
         address: 'خیابان ولیعصر، بالاتر از پارک ملت، پلاک ۱',
         phone: '09123456789',
         postalCode: '1234567890',
      },
   })
   check(
      'bootstrap: a shipping address is created',
      address.status === 200 && Boolean(address.json?.id),
      `${address.status}`
   )

   const add = await req('/api/cart', {
      method: 'POST',
      cookie,
      body: { productId, count: 1 },
   })
   check(
      'bootstrap: the product is back in the cart',
      add.status === 200,
      `${add.status}`
   )

   if (address.status !== 200 || !address.json?.id) return null

   const order = await req('/api/orders', {
      method: 'POST',
      cookie,
      body: { addressId: address.json.id },
   })
   check(
      'bootstrap: checkout creates an order',
      order.status === 201 && Boolean(order.json?.id),
      `${order.status} ${order.text.slice(0, 80)}`
   )
   if (order.status !== 201 || !order.json?.id) return null

   /* The checkout deliberately does not empty the cart (payment is verified
      first). Later assertions — the guest-cart merge test — need it empty,
      so the fixture empties it here. */
   await req('/api/cart', {
      method: 'POST',
      cookie,
      body: { productId, count: 0 },
   })

   /* Stand in for Tabapay's verified callback: the order becomes settled and
      fulfilment may begin. */
   await dbQuery(
      'UPDATE "Order" SET status = \'Processing\', "isPaid" = true WHERE id = $1',
      [order.json.id]
   )

   /* Stand in for the gateway's Payment row: one settled attempt, owned by the
      fixture, so the settlement-read-only assertion has something to target. */
   const id = stamp()
   const [user] = await dbQuery('SELECT id FROM "User" WHERE email = $1', [
      userEmail,
   ])
   const [provider] = await dbQuery(
      `INSERT INTO "PaymentProvider" (id, title, code, "isActive")
       VALUES ($1, $2, $3, false)
       RETURNING id`,
      [
         `e2e-fixture-provider-${id}`,
         `E2E Fixture Gateway ${id}`,
         `e2e-fixture-${id}`,
      ]
   )
   const [payment] = await dbQuery(
      `INSERT INTO "Payment"
         (id, status, "refId", "isSuccessful", payable,
          "providerId", "userId", "orderId", "createdAt", "updatedAt")
       VALUES ($1, 'Paid', $2, true, $3, $4, $5, $6, now(), now())
       RETURNING id`,
      [
         `e2e-fixture-payment-${id}`,
         `e2e-fixture-ref-${id}`,
         order.json.payable ?? 100_000,
         provider.id,
         user.id,
         order.json.id,
      ]
   )
   check(
      'bootstrap: a settled payment exists for the order',
      Boolean(payment?.id),
      payment?.id ?? 'insert returned nothing'
   )

   return order.json.id
}
