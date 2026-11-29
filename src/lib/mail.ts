import nodemailer from 'nodemailer'

export interface OutboundMail {
   name: string
   to: string
   subject: string
   html: string
}

/**
 * Sends transactional email via Nodemailer with strict TLS verification by
 * default and zero credential logging.
 */
export async function sendMail({ name, to, subject, html }: OutboundMail) {
   const user = process.env.MAIL_SMTP_USER
   const pass = process.env.MAIL_SMTP_PASS

   if (!user || !pass) {
      throw new Error('MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED')
   }

   const port = process.env.MAIL_SMTP_PORT
      ? Number.parseInt(process.env.MAIL_SMTP_PORT, 10)
      : undefined
   const secure = process.env.MAIL_SMTP_SECURE !== 'false'
   const rejectUnauthorized =
      process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED !== 'false'

   const transporter = nodemailer.createTransport({
      ...(process.env.MAIL_SMTP_SERVICE
         ? { service: process.env.MAIL_SMTP_SERVICE }
         : {}),
      ...(process.env.MAIL_SMTP_HOST ? { host: process.env.MAIL_SMTP_HOST } : {}),
      ...(port ? { port } : {}),
      secure,
      requireTLS: true,
      auth: { user, pass },
      tls: {
         rejectUnauthorized,
         ...(process.env.MAIL_SMTP_TLS_CIPHER
            ? { ciphers: process.env.MAIL_SMTP_TLS_CIPHER }
            : {}),
      },
   })

   return await transporter.sendMail({
      from: { name, address: user },
      to,
      subject,
      text: subject,
      html,
   })
}
