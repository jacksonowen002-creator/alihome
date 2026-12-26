import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../../config.js";
import { maskPhone } from "../../lib/phone.js";

export interface SmsSender {
  sendOtp(phone: string, code: string): Promise<void>;
}

/** Development only (refused in production by config): writes the code to the server log. */
export class ConsoleSms implements SmsSender {
  /** The last code per phone, so automated tests can sign in. */
  readonly sent = new Map<string, string>();
  constructor(private log: FastifyBaseLogger) {}
  async sendOtp(phone: string, code: string) {
    this.sent.set(phone, code);
    this.log.warn({ phone: maskPhone(phone) }, `DEV OTP for ${phone}: ${code}`);
  }
}

/** Termii (Nigerian SMS gateway). The sender ID must be registered with Termii first. */
export class TermiiSms implements SmsSender {
  constructor(private config: Config) {}
  async sendOtp(phone: string, code: string) {
    const res = await fetch(`${this.config.TERMII_BASE_URL}/api/sms/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        api_key: this.config.TERMII_API_KEY,
        to: phone.replace("+", ""),
        from: this.config.TERMII_SENDER_ID,
        sms: `Your Alihome code is ${code}. It expires in 10 minutes. Never share it with anyone, including Alihome staff.`,
        type: "plain",
        channel: "dnd",
      }),
    });
    if (!res.ok) throw new Error(`Termii responded ${res.status}`);
  }
}

/** No SMS account: nothing is ever sent. Asking for a code by phone is refused before it gets here. */
export class NoSms implements SmsSender {
  async sendOtp(): Promise<void> {
    throw new Error("SMS is switched off (SMS_PROVIDER=off)");
  }
}

export function createSms(config: Config, log: FastifyBaseLogger): SmsSender {
  if (config.SMS_PROVIDER === "off") return new NoSms();
  return config.SMS_PROVIDER === "termii" ? new TermiiSms(config) : new ConsoleSms(log);
}
