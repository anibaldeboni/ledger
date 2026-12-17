import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Browser } from "@wailsio/runtime";
import { TriangleAlert } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Info as UpdateInfo } from "../../bindings/ledger/internal/updatecheck/models";
import { Alert, AlertTitle } from "./ui/alert";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export function UpdateAlert() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    let active = true;
    void LedgerService.CheckForUpdate()
      .then((info) => {
        if (active && info?.available) setUpdate(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!update) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={t("update.tooltip", { version: update.version })}
          onClick={() => void Browser.OpenURL(update.url)}
          className="group w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Alert className="pointer-events-none border-amber-500/50 bg-amber-500/10 text-amber-800 transition-colors group-hover:bg-amber-500/15 dark:border-amber-400/40 dark:text-amber-300 dark:group-hover:bg-amber-400/10">
            <div className="flex min-w-0 items-center gap-2">
              <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
              <AlertTitle className="min-w-0 truncate">{t("update.alert")}</AlertTitle>
            </div>
          </Alert>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {t("update.tooltip", { version: update.version })}
      </TooltipContent>
    </Tooltip>
  );
}
