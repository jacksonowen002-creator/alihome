import type { FastifyBaseLogger } from "fastify";
import nodemailer from "nodemailer";
import type { Config } from "../../config.js";

export interface MailSender {
  sendOtp(email: string, code: string): Promise<void>;
  /** A plain notice (application approved or rejected). Optional: senders without it skip notices. */
  sendNotice?(email: string, subject: string, text: string): Promise<void>;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** e.g. ad•••@gmail.com, for logs. */
export const maskEmail = (email: string) => {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 2)}•••@${domain}`;
};

/** Staging and development only (refused in production by config): writes the code to the server log. */
export class ConsoleMail implements MailSender {
  /** The last code per email, so automated tests can sign in. */
  readonly sent = new Map<string, string>();
  constructor(private log: FastifyBaseLogger) {}
  async sendOtp(email: string, code: string) {
    this.sent.set(email, code);
    this.log.warn({ email: maskEmail(email) }, `DEV EMAIL OTP for ${email}: ${code}`);
  }
  async sendNotice(email: string, subject: string) {
    this.log.info({ email: maskEmail(email) }, `DEV EMAIL NOTICE: ${subject}`);
  }
}

/** Any SMTP service (Brevo, Zoho, Google Workspace, the business mailbox). Port 465 uses TLS from the start, others STARTTLS. */
export class SmtpMail implements MailSender {
  private transport;
  constructor(private config: Config) {
    this.transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      requireTLS: config.SMTP_PORT !== 465,
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  async sendOtp(email: string, code: string) {
    await this.transport.sendMail({
      from: this.config.MAIL_FROM,
      to: email,
      subject: `${code} is your Alihome code`,
      text: `Your Alihome sign-in code is ${code}.\n\nIt expires in 10 minutes. Never share it with anyone, including Alihome staff.\n\nIf you didn't ask for it, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:480px">
<p>Your Alihome sign-in code is</p>
<p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:12px 0">${code}</p>
<p>It expires in 10 minutes. Never share it with anyone, including Alihome staff.</p>
<p style="color:#666;font-size:13px">If you didn't ask for it, you can ignore this email.</p>
</div>`,
    });
  }
  async sendNotice(email: string, subject: string, text: string) {
    await this.transport.sendMail({
      from: this.config.MAIL_FROM,
      to: email,
      subject,
      text,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:520px">${text
        .split("\n\n")
        .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
        .join("")}</div>`,
    });
  }
}

export function createMail(config: Config, log: FastifyBaseLogger): MailSender {
  return config.MAIL_PROVIDER === "smtp" ? new SmtpMail(config) : new ConsoleMail(log);
}
