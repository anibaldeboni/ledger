import type { LucideIcon } from "lucide-react";
import { EllipsisVertical } from "lucide-react";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

/** A single row action rendered inside the table's overflow menu. */
export type RowAction = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
};

/** Overflow menu for table rows; the trigger keeps an item-specific label. */
export function RowActions({ label, actions }: { label: string; actions: RowAction[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-lg" aria-label={label}>
          <EllipsisVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          {actions.map(({ label: actionLabel, icon: Icon, onSelect, destructive }) => (
            <DropdownMenuItem
              key={actionLabel}
              variant={destructive ? "destructive" : "default"}
              onSelect={onSelect}
            >
              <Icon aria-hidden="true" />
              {actionLabel}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
