import type { ReactNode } from "react";
import { cn } from "cn";

/** Vertical rhythm shared by every page. */
export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col gap-5", className)}>{children}</div>;
}

/** Vertical rhythm shared by sections inside a page. */
export function PageSection({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col gap-4", className)}>{children}</div>;
}

/** Search, sort and date filters sit below the page header. */
export function ListToolbar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end", className)}>
      {children}
    </div>
  );
}
