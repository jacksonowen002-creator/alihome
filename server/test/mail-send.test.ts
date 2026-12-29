import { createServer, type AddressInfo, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { Config } from "../src/config.js";
import { SmtpMail } from "../src/modules/auth/mail.js";

const config = (port: number) => ({ SMTP_HOST: "127.0.0.1", SMTP_PORT: port, SMTP_USER: "u", SMTP_PASS: "p", MAIL_FROM: "Alihome <support@alihome.ng>", SITE_URL: "https://alihome.ng" }) as Config;

/** A mail service whose tries end the way the test says. */
class Scripted extends SmtpMail {
  messages: { messageId?: string; to?: unknown; subject?: string }[] = [];
  constructor(private outcomes: (Error | null)[]) {
    super(config(587));
  }
  protected override transport() {
    return {
      sendMail: async (m: never) => {
        this.messages.push(m);
        const o = this.outcomes.shift();
        if (o) throw o;
      },
    } as never;
  }
}
const failure = (code: string) => Object.assign(new Error(code), { code });

/** The real client against a server that takes the call and answers with `say` (nothing = silence). */
class Impatient extends SmtpMail {
  protected override patience: [number, number] = [150, 150];
}

describe("sending email", () => {
  const open: { close(): void }[] = [];
  afterEach(() => open.splice(0).forEach((x) => x.close()));

  it("tries once more on a silent mail server, as the same message", async () => {
    const m = new Scripted([failure("ETIMEDOUT"), null]);
    await m.sendOtp("ada@example.com", "482913");
    expect(m.messages).toHaveLength(2);
    expect(m.messages[0]!.messageId).toMatch(/^<[0-9a-f-]{36}@alihome\.ng>$/);
    expect(m.messages[1]!.messageId).toBe(m.messages[0]!.messageId);
  });

  it("sends once when it works, and gives up after the second silence", async () => {
    const fine = new Scripted([null]);
    await fine.sendNotice("ada@example.com", "Hello", "Hi Ada");
    expect(fine.messages).toHaveLength(1);
    const down = new Scripted([failure("ETIMEDOUT"), failure("ESOCKET"), null]);
    await expect(down.sendOtp("ada@example.com", "482913")).rejects.toMatchObject({ code: "ESOCKET" });
    expect(down.messages).toHaveLength(2);
  });

  it("does not repeat what the mail server refused", async () => {
    for (const code of ["EAUTH", "EENVELOPE", "EMESSAGE"]) {
      const m = new Scripted([failure(code), null]);
      await expect(m.sendOtp("ada@example.com", "482913")).rejects.toMatchObject({ code });
      expect(m.messages).toHaveLength(1);
    }
  });

  it("notices a real server that takes the call and says nothing", async () => {
    let calls = 0;
    const sockets = new Set<Socket>();
    const server = createServer((s) => (calls++, sockets.add(s), s.on("error", () => undefined)));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    open.push({ close: () => (sockets.forEach((s) => s.destroy()), server.close()) });
    await expect(new Impatient(config((server.address() as AddressInfo).port)).sendOtp("ada@example.com", "482913")).rejects.toMatchObject({ code: "ETIMEDOUT" });
    expect(calls).toBe(2);
  });
});
