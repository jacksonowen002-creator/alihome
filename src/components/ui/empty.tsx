import { Card } from "./card";

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <Card className="px-6 py-12 text-center">
      <p className="text-lg font-bold text-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-soft">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}
