import type { ComponentProps } from "react";
import { cn } from "cn";

/** Bordered card surface shared by every data table. */
export function TableSurface({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-xl bg-card ring-1 ring-foreground/10", className)}
      {...props}
    />
  );
}
