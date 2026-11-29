export function naira(value: number, opts?: { compact?: boolean }) {
  if (opts?.compact) {
    if (Math.abs(value) >= 1_000_000) {
      const millions = value / 1_000_000;
      const digits = millions >= 10 ? 1 : 2;
      return `₦${millions.toFixed(digits).replace(/\.0$/, "")}M`;
    }
    if (Math.abs(value) >= 1_000) {
      return `₦${Math.round(value / 1000)}k`;
    }
  }
  return `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(value)}`;
}

export function count(value: number) {
  return new Intl.NumberFormat("en-NG").format(value);
}
