import type { FastifyBaseLogger } from "fastify";
import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import type { Email } from "./mail-template.js";
import type { Config } from "../../config.js";
import { noticeEmail, otpEmail } from "./mail-template.js";

export interface MailSender {
  sendOtp(email: string, code: string): Promise<void>;
  /** A plain notice (application approved or rejected). Optional: senders without it skip notices. */
  sendNotice?(email: string, subject: string, text: string): Promise<void>;
}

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

/** The mail server was silent or unreachable. Anything it did answer (a wrong password, a refused address) is final. */
const NO_ANSWER = new Set(["ETIMEDOUT", "ECONNECTION", "ESOCKET", "EDNS", "ECONNRESET"]);

/** Any SMTP service (Brevo, Zoho, Google Workspace, the business mailbox). Port 465 uses TLS from the start, others STARTTLS. */
export class SmtpMail implements MailSender {
  constructor(private config: Config) {}
  /** `patience`: how long a silent mail server is waited for, in ms. A normal send takes about a second. */
  protected transport(patience: number): Pick<Transporter, "sendMail"> {
    const { config } = this;
    return nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      requireTLS: config.SMTP_PORT !== 465,
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
      connectionTimeout: Math.min(patience, 10_000),
      greetingTimeout: Math.min(patience, 10_000),
      socketTimeout: patience,
    });
  }
  /**
   * The mail server goes silent now and then, and nobody can sign in without the code: one more try on a new
   * connection. Both tries carry the same Message-ID, so if the first one did get through it is one message, not two.
   */
  private async send(to: string, email: Email) {
    const message = { from: this.config.MAIL_FROM, to, messageId: `<${randomUUID()}@${new URL(this.config.SITE_URL).hostname}>`, ...email };
    try {
      await this.transport(this.patience[0]).sendMail(message);
    } catch (err) {
      if (!NO_ANSWER.has(String((err as { code?: unknown }).code))) throw err;
      await this.transport(this.patience[1]).sendMail(message);
    }
  }
  /** First try, second try. */
  protected patience: [number, number] = [7_000, 15_000];
  async sendOtp(email: string, code: string) {
    await this.send(email, otpEmail(code, this.config.SITE_URL));
  }
  async sendNotice(email: string, subject: string, text: string) {
    await this.send(email, noticeEmail(subject, text, this.config.SITE_URL));
  }
}

export function createMail(config: Config, log: FastifyBaseLogger): MailSender {
  return config.MAIL_PROVIDER === "smtp" ? new SmtpMail(config) : new ConsoleMail(log);
}
