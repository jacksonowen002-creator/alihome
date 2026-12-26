/**
 * The look of every email Alihome sends: logo, brand colours, one button, a footer.
 *
 * Written for mail programs, not browsers: tables for layout and styles on each element, because Gmail, Outlook and
 * phone mail apps drop most of what a web page can use. The plain-text copy is sent alongside and says the same.
 */

export type Email = { subject: string; text: string; html: string };

const NAVY = "#0B1F3A";
const TEAL = "#00A896";
/** The brand teal, a shade deeper: white on it, and it on white, are readable at body size (4.5:1). */
const TEAL_TEXT = "#008577";
const BODY = "#3A4A5E";
const MUTED = "#6B7A90";
const FONT = "'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Only a link to our own site becomes clickable: words in an email can come from a customer or a provider. */
const own = (url: string, site: string) => url === site || url.startsWith(`${site}/`) || url.startsWith(`${site}?`);

/** Escaped text, with links to our own site made clickable. */
function inline(text: string, site: string) {
  return text
    .split(/(https?:\/\/[^\s<>"']+)/)
    .map((part, i) => {
      if (i % 2 === 0) return esc(part);
      // A full stop or bracket right after an address belongs to the sentence.
      const tail = /[.,;:!?)\]]+$/.exec(part)?.[0] ?? "";
      const url = tail ? part.slice(0, -tail.length) : part;
      if (!own(url, site)) return esc(part);
      return `<a href="${esc(url)}" style="color:${TEAL_TEXT};font-weight:600;text-decoration:underline">${esc(url.replace(/^https?:\/\//, ""))}</a>${esc(tail)}`;
    })
    .join("")
    .replace(/\n/g, "<br>");
}

const p = (html: string) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${BODY}">${html}</p>`;

function button(label: string, url: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px"><tr>
<td bgcolor="${TEAL_TEXT}" style="border-radius:12px"><a href="${esc(url)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px">${esc(label)}</a></td>
</tr></table>`;
}

function layout(o: { site: string; preview: string; heading: string; body: string; note: string }) {
  const { site } = o;
  const link = (path: string, label: string) => `<a href="${esc(site + path)}" style="color:${MUTED};text-decoration:underline">${label}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(o.heading)}</title>
<style>
:root{color-scheme:light only}
@media (max-width:600px){.ah-pad{padding-left:20px!important;padding-right:20px!important}.ah-h1{font-size:21px!important;line-height:28px!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#F2F5F8">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F2F5F8;font-size:1px;line-height:1px">${esc(o.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F2F5F8" style="background:#F2F5F8">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td class="ah-pad" style="padding:0 32px 18px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:10px"><img src="${esc(site)}/brand/icon-192.png" width="36" height="36" alt="" style="display:block;border:0;border-radius:9px"></td>
<td style="font-family:${FONT};font-size:24px;line-height:36px;font-weight:800;letter-spacing:-0.5px;color:${NAVY}">ali<span style="color:${TEAL}">home</span></td>
</tr></table>
</td></tr>
<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border:1px solid #E3E9F0;border-top:5px solid ${TEAL};border-radius:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="ah-pad" style="padding:28px 32px 16px">
<h1 class="ah-h1" style="margin:0 0 18px;font-family:${FONT};font-size:23px;line-height:31px;font-weight:800;letter-spacing:-0.3px;color:${NAVY}">${esc(o.heading)}</h1>
${o.body}
</td></tr>
</table>
</td></tr>
<tr><td class="ah-pad" style="padding:20px 32px 0;font-family:${FONT};font-size:12px;line-height:19px;color:${MUTED}">
${o.note ? `<p style="margin:0 0 10px">${o.note}</p>` : ""}
<p style="margin:0 0 10px">${link("", "alihome.ng")} &nbsp;·&nbsp; ${link("/support", "Support")} &nbsp;·&nbsp; ${link("/privacy", "Privacy")} &nbsp;·&nbsp; ${link("/terms", "Terms")}</p>
<p style="margin:0">Alihome · Trusted home services in Lagos, Nigeria</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

/** The log in code. */
export function otpEmail(code: string, site: string): Email {
  const digits = esc(code);
  return {
    subject: `${code} is your Alihome code`,
    text: `Your Alihome sign-in code is ${code}.\n\nIt expires in 10 minutes. Never share it with anyone, including Alihome staff.\n\nIf you didn't ask for it, you can ignore this email.`,
    html: layout({
      site,
      preview: "It expires in 10 minutes. Never share it with anyone.",
      heading: "Your sign-in code",
      body: `${p("Use this code to sign in to Alihome:")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px"><tr>
<td align="center" bgcolor="#F0FAF8" style="background:#F0FAF8;border:1px solid #BFE9E3;border-radius:14px;padding:18px 12px;font-family:'Courier New',Courier,monospace;font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px;color:${NAVY}">${digits}</td>
</tr></table>
${p(`It expires in <b style="color:${NAVY}">10 minutes</b>. Never share it with anyone, including Alihome staff.`)}`,
      note: "If you didn't ask for this code, you can ignore this email. Nobody can sign in without it.",
    }),
  };
}

/** The line every optional email ends with. It is shown in the footer, small. */
const OPT_OUT = "You can switch these emails off in your Alihome account.";

/**
 * A notice written as plain paragraphs (an approval, a new message, a booking update, an answer from support).
 * A paragraph that is only "Label: link to our site" becomes the button.
 */
export function noticeEmail(subject: string, text: string, site: string): Email {
  const parts = text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  let note = "";
  const body = parts
    .map((part) => {
      if (part === OPT_OUT) {
        note = esc(OPT_OUT);
        return "";
      }
      const cta = /^([^\n:]{2,40}): (https?:\/\/\S+)$/.exec(part);
      if (cta && own(cta[2]!, site)) return button(cta[1]!, cta[2]!);
      return p(inline(part, site));
    })
    .join("\n");
  const first = parts.find((x) => x !== OPT_OUT && !/^Hi\b[^\n]{0,60},$/.test(x)) ?? "";
  return { subject, text, html: layout({ site, preview: first.replace(/\s+/g, " ").slice(0, 140), heading: subject, body, note }) };
}
