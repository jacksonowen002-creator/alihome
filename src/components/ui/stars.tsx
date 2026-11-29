import { Star } from "lucide-react";

export function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink">
      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
      {value.toFixed(1)}
    </span>
  );
}
