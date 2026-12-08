import { Empty, EmptyDescription, EmptyHeader } from "./ui/empty";

export function StatePanel({
  message,
  busy = false,
  status = false,
}: {
  message: string;
  busy?: boolean;
  status?: boolean;
}) {
  return (
    <Empty
      className="rounded-xl border border-dashed border-border bg-card p-8"
      role={busy || status ? "status" : undefined}
      aria-busy={busy || undefined}
    >
      <EmptyHeader>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
