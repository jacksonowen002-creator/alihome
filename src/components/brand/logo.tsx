import Link from "next/link";

/**
 * Alihome lockup. The mark is drawn on a 32 grid; `scale` matches the frames:
 * 1.1 in the web nav, 1.05 in sidebars, 1.3 in the footer and auth panel.
 */
export function Logo({
  scale = 1.1,
  word = "#0B1F3A",
  accent = "#00A896",
  href = "/",
  label = "Alihome home",
  mark = false,
}: {
  scale?: number;
  word?: string;
  accent?: string;
  href?: string | null;
  label?: string;
  /** Only the app mark, no wordmark (auth screens). */
  mark?: boolean;
}) {
  const size = Math.round(32 * scale * 10) / 10;
  // Same gradient everywhere, so a shared id per size is safe.
  const id = `alihome-mark-${String(size).replace(".", "-")}`;
  const body = (
    <>
      <svg className="ic" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop stopColor="#16C6B0" />
            <stop offset="1" stopColor="#00877A" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="10" fill={`url(#${id})`} />
        <path d="M7.6 15.1 14.7 9.3a2 2 0 0 1 2.6 0l7.1 5.8V23a2.4 2.4 0 0 1-2.4 2.4H10A2.4 2.4 0 0 1 7.6 23z" fill="#FFFFFF" />
        <path d="m12.4 18.6 2.6 2.6 4.8-4.9" stroke="#00A896" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M24.6 3.8c.3 1.9 1.1 2.7 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.3 2.7-1.1 3-3z" fill="#FFB703" />
      </svg>
      {mark ? null : <span className="wm" style={{ fontSize: Math.round(22 * scale * 10) / 10, color: word }}>
        ali<b style={{ color: accent }}>home</b>
      </span>}
    </>
  );
  const style = { gap: Math.round(8 * scale * 10) / 10 };
  if (href === null) return <div className="logo" style={style}>{body}</div>;
  return (
    <Link href={href} className="logo" style={style} aria-label={label}>
      {body}
    </Link>
  );
}
