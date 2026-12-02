import { ICONS } from "./icons";

export type IconName = keyof typeof ICONS;

/** Stroke icon from the design set. Sizes and stroke widths match the Figma frames. */
export function Ic({
  n,
  s = 20,
  c = "currentColor",
  w = 1.8,
  f = "none",
  className = "ic",
  label,
}: {
  n: IconName;
  s?: number;
  c?: string;
  w?: number;
  f?: string;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      className={className}
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill={f}
      stroke={c}
      strokeWidth={w}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: ICONS[n] }}
    />
  );
}
