import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { cn } from "cn";

/** Inline result of a completed action. */
export function StatusText({
  children,
  code = "success",
  className,
}: {
  children: ReactNode;
  code?: "success" | "info";
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-1.5 text-sm",
        code === "success" ? "text-success" : "text-muted-foreground",
        className,
      )}
    >
      {code === "success" ? <CircleCheck aria-hidden="true" className="size-4" /> : null}
      {children}
    </p>
  );
}
