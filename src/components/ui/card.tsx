import { cn } from "@/lib/cn";

export function Card({ className, children, id }: { className?: string; children: React.ReactNode; id?: string }) {
  return (
    <div id={id} className={cn("rounded-card border border-line bg-white shadow-card", className)}>
      {children}
    </div>
  );
}
