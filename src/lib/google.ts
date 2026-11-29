import { randomBytes } from 'node:crypto'

const redirect_uri = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_REDIRECT_URL ?? ''
const client_id = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID ?? ''

export function generateOAuthState(): string {
   return randomBytes(32).toString('base64url')
}

export function getGoogleURL(state: string = generateOAuthState()) {
   const rootUrl = 'https://accounts.google.com/o/oauth2/v2/auth'

   const qs = new URLSearchParams({
      redirect_uri,
      client_id,
      access_type: 'offline',
      response_type: 'code',
      prompt: 'consent',
      state,
      scope: [
         'https://www.googleapis.com/auth/userinfo.profile',
         'https://www.googleapis.com/auth/userinfo.email',
      ].join(' '),
   })

   return `${rootUrl}?${qs.toString()}`
}

export async function getGoogleTokens({ code }: { code: string }) {
   const url = 'https://oauth2.googleapis.com/token'
   const body = new URLSearchParams({
      code,
      client_id: process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ID ?? '',
      client_secret: process.env.GOOGLE_OAUTH_SECRET ?? '',
      redirect_uri: process.env.NEXT_PUBLIC_GOOGLE_OAUTH_REDIRECT_URL ?? '',
      grant_type: 'authorization_code',
   })

   return await fetch(url, {
      method: 'POST',
      headers: {
         'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
   })
      .then(async (res) => (await res.json()) as unknown)
      .catch((error: unknown) => {
         throw new Error(
            error instanceof Error ? error.message : 'Unknown error'
         )
      })
}

export async function getGoogleUser({
   access_token,
}: {
   id_token?: string
   access_token: string
}) {
   return await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo?alt=json',
      {
         method: 'GET',
         headers: {
            Authorization: `Bearer ${access_token}`,
         },
      }
   )
      .then(async (res) => (await res.json()) as unknown)
      .catch((error: unknown) => {
         console.error('Failed to fetch user')
         throw new Error(
            error instanceof Error ? error.message : 'Unknown error'
         )
      })
}
