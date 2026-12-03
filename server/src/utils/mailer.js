import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter;

/**
 * Send an email through SMTP. Without SMTP settings the message is printed to the server console instead
 * (handy in development; configure SMTP_* in production so password-reset emails really go out).
 * Returns true when a real email was sent.
 */
export async function sendMail({ to, subject, text, html }) {
  if (!env.smtp.host) {
    console.log(`\n[mail:console] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return false;
  }
  transporter ??= nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  await transporter.sendMail({ from: env.smtp.from, to, subject, text, html });
  return true;
}
