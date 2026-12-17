import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CircleQuestionMark } from "lucide-react";
import { Button } from "./ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./ui/hover-card";

function HelpTooltip({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <HoverCard
      open={open}
      onOpenChange={setOpen}
      openDelay={200}
      closeDelay={100}
    >
      <HoverCardTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("common.help")}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
          onPointerDown={(event) => {
            if (event.pointerType !== "touch") return;
            // Radix ignores touch pointers on hover; a tap still opens the help.
            event.preventDefault();
            setOpen(true);
          }}
          className="size-5 rounded-full p-0 text-muted-foreground hover:text-foreground active:translate-y-0"
        >
          <CircleQuestionMark aria-hidden="true" className="size-4" />
        </Button>
      </HoverCardTrigger>
      <HoverCardContent className="w-fit max-w-sm p-3 text-left leading-relaxed whitespace-pre-line">
        {children}
      </HoverCardContent>
    </HoverCard>
  );
}

export { HelpTooltip };
