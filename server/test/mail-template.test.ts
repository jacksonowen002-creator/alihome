import { describe, expect, it } from "vitest";
import { noticeEmail, otpEmail } from "../src/modules/auth/mail-template.js";

const SITE = "https://alihome.ng";

describe("email template", () => {
  it("puts the log in code in the subject, the plain text and the page", () => {
    const m = otpEmail("482913", SITE);
    expect(m.subject).toBe("482913 is your Alihome code");
    expect(m.text).toContain("482913");
    expect(m.html).toContain(">482913<");
    expect(m.html).toContain("10 minutes");
    expect(m.html).toContain(`${SITE}/brand/icon-192.png`);
  });

  it("turns the line with a link to our site into the button and keeps the words", () => {
    const text = `Hi Ada,\n\nSharon sent you an official quotation.\n\nOpen Alihome: ${SITE}/bookings/AH-BK-1111\n\nYou can switch these emails off in your Alihome account.`;
    const m = noticeEmail("New quotation", text, SITE);
    expect(m.text).toBe(text);
    expect(m.subject).toBe("New quotation");
    expect(m.html).toMatch(new RegExp(`<a href="${SITE}/bookings/AH-BK-1111"[^>]*>Open Alihome</a>`));
    expect(m.html).not.toContain("Open Alihome:");
    expect(m.html).toContain("Hi Ada,");
    // The opt-out line is said once, in the footer.
    expect(m.html.match(/switch these emails off/g)).toHaveLength(1);
    // The preview line is the news, not the greeting.
    expect(m.html).toMatch(/display:none[^>]*>Sharon sent you an official quotation\.</);
  });

  it("makes a link inside a sentence clickable and leaves the full stop outside it", () => {
    const m = noticeEmail("You're verified on Alihome", `Hi Sharon,\n\nLog in at ${SITE}/provider/login. Use this email.`, SITE);
    expect(m.html).toContain(`<a href="${SITE}/provider/login"`);
    expect(m.html).toContain(">alihome.ng/provider/login</a>. Use this email.");
  });

  it("never makes someone else's link clickable, and shows what people wrote as text", () => {
    const text = `Hi Ada,\n\nNew message: <img src=x onerror=alert(1)> pay here https://evil.example/pay or ${SITE}.evil.example/x\n\nOpen Alihome: https://evil.example/login`;
    const m = noticeEmail(`<b>Hello</b> "you"`, text, SITE);
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(m.html).not.toContain('href="https://evil.example');
    expect(m.html).not.toContain(`href="${SITE}.evil.example`);
    expect(m.html).toContain("Open Alihome: https://evil.example/login");
    expect(m.html).toContain("&lt;b&gt;Hello&lt;/b&gt; &quot;you&quot;");
    expect(m.html).not.toContain("<b>Hello</b>");
  });

  it("keeps line breaks inside a paragraph", () => {
    const m = noticeEmail("Your Alihome application", "Hi Tunde,\n\nWe couldn't approve it yet:\n\nThe ID photo is blurred.\nPlease send a clear one.", SITE);
    expect(m.html).toContain("The ID photo is blurred.<br>Please send a clear one.");
    expect(m.html).toContain("We couldn&#39;t approve it yet:");
  });
});
