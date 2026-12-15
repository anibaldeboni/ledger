import type { ProductFilamentColor } from "../../bindings/ledger/internal/domain/models";
import { ColorSwatch } from "./color-swatch";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

const MAX_VISIBLE = 4;

export function FilamentColors({
  filaments,
}: {
  filaments: ProductFilamentColor[] | null;
}) {
  const list = filaments ?? [];
  if (list.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  const visible = list.slice(0, MAX_VISIBLE);
  const hidden = list.length - visible.length;
  const names = list.map((filament) => filament.name).join(", ");

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex items-center gap-0.5" tabIndex={0} aria-label={names}>
          {visible.map((filament) => (
            <ColorSwatch key={filament.id} square color={filament.color} />
          ))}
          {hidden > 0 ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              +{hidden}
            </span>
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipContent>{names}</TooltipContent>
    </Tooltip>
  );
}
