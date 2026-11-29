import { cn } from "@/lib/cn";

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "teal" | "amber" | "danger";
}) {
  const wash = {
    default: "bg-white",
    teal: "bg-teal-50",
    amber: "bg-amber-50",
    danger: "bg-danger-50",
  }[tone];
  return (
    <div className={cn("rounded-card border border-line px-4 py-3.5 shadow-card", wash)}>
      <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-1 text-[26px] font-extrabold leading-none tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-2 text-[12px] font-medium text-ink-soft">{hint}</p> : null}
    </div>
  );
}
