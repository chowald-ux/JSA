import nodemailer from 'nodemailer';
import { env } from '@/lib/env';

/**
 * SMTP delivery. Disabled cleanly when SMTP_HOST is unset, so the app runs
 * fine with no mail server and simply reports email as unconfigured.
 */

let cached: nodemailer.Transporter | null = null;

function transport(): nodemailer.Transporter | null {
  const cfg = env.smtp;
  if (!cfg) return null;
  if (cached) return cached;
  cached = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user && cfg.pass ? { user: cfg.user, pass: cfg.pass } : undefined,
  });
  return cached;
}

export function emailConfigured(): boolean {
  const cfg = env.smtp;
  return Boolean(cfg && cfg.to);
}

export async function sendEmail(subject: string, text: string, html?: string): Promise<void> {
  const cfg = env.smtp;
  const t = transport();
  if (!t || !cfg?.to) throw new Error('Email is not configured (set SMTP_HOST and ALERT_EMAIL_TO).');
  await t.sendMail({ from: cfg.from, to: cfg.to, subject, text, html });
}
