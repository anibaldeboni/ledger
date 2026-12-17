import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Save, ShoppingCart } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
import { PageHeader } from "../components/page-header";
import { StatusText } from "../components/status-text";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";

export function OrderSettingsSection({ prefix }: { prefix: Async<string> }) {
  const { t } = useTranslation();
  const [value, setValue] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  useEffect(() => {
    if (prefix.data !== null) setValue(prefix.data);
  }, [prefix.data]);

  const current = value ?? prefix.data ?? "";
  const normalized = current.trim().toUpperCase();
  const valid = /^[A-Z0-9]{0,10}$/.test(normalized);
  const example = normalized.length > 0 ? `${normalized}-0001` : "0001";

  async function save() {
    await run(async () => {
      clearErr();
      setSaved(false);
      if (!valid) return;
      try {
        const stored = await LedgerService.SaveOrderCodePrefix(current);
        setValue(stored);
        prefix.reload();
        setSaved(true);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setErr(
          message.includes("prefixo do código do pedido")
            ? t("settings.orders.prefixInvalid")
            : e,
        );
      }
    });
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <ShoppingCart aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.orders.title")}
          </span>
        }
        description={t("settings.orders.description")}
      />

      <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>{t("settings.orders.codeTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {prefix.error ? <ErrorBanner>{prefix.error}</ErrorBanner> : null}
            {err ? <ErrorBanner>{err}</ErrorBanner> : null}
            {saved ? <StatusText>{t("settings.orders.saved")}</StatusText> : null}
            <FieldGroup>
              <Field data-invalid={!valid || undefined}>
                <div className="flex items-center gap-1.5">
                  <FieldLabel htmlFor="settings-order-code-prefix">
                    {t("settings.orders.prefixLabel")}
                  </FieldLabel>
                  <HelpTooltip>{t("settings.orders.prefixHint", { example })}</HelpTooltip>
                </div>
                <Input
                  id="settings-order-code-prefix"
                  name="order-code-prefix"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={10}
                  aria-invalid={!valid || undefined}
                  value={current}
                  placeholder={t("settings.orders.prefixPlaceholder")}
                  onChange={(event) => {
                    setValue(event.target.value.toUpperCase());
                    setSaved(false);
                  }}
                />
                {!valid ? (
                  <FieldError>{t("settings.orders.prefixInvalid")}</FieldError>
                ) : null}
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="lg"
                  disabled={busy || !valid}
                  onClick={() => void save()}
                >
                  <Save data-icon="inline-start" aria-hidden="true" />
                  {t("common.save")}
                </Button>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
    </>
  );
}
