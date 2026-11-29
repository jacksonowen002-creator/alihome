import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary: "bg-teal-500 text-white hover:bg-teal-600 shadow-sm",
  secondary: "bg-white text-ink border border-line hover:bg-mist",
  ghost: "bg-transparent text-ink-soft hover:bg-white/70",
  white: "bg-white text-teal-700 hover:bg-teal-50",
  navy: "bg-navy-900 text-white hover:bg-navy-800",
  danger: "bg-white text-danger-700 border border-danger-500/30 hover:bg-danger-50",
} as const;

const sizes = {
  sm: "h-9 px-3.5 text-[13px]",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({ variant = "primary", size = "md", className, type = "button", ...props }: Props) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
