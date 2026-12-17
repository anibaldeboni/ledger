import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CloudSync, PhoneOutgoing, Plug, Save } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
import { PageHeader } from "../components/page-header";
import { StatusText } from "../components/status-text";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";

export function SpoolmanSection({
  list,
  onImported,
}: {
  list: Async<string>;
  onImported: () => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<{ key: string; count?: number } | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  const value = url ?? list.data ?? "";

  async function persist() {
    await run(async () => {
      clearErr();
      setStatus(null);
      try {
        await LedgerService.SetSpoolmanURL(value.trim());
        setUrl(value.trim());
        list.reload();
        setStatus({ key: "settings.spoolman.urlSaved" });
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function test() {
    await run(async () => {
      clearErr();
      setStatus(null);
      try {
        await LedgerService.TestSpoolman(value.trim());
        setStatus({ key: "settings.spoolman.connectionOk" });
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function importSpools() {
    await run(async () => {
      clearErr();
      setStatus(null);
      try {
        const count = await LedgerService.ImportSpoolman(value.trim());
        onImported();
        setStatus({ key: "settings.spoolman.imported", count });
      } catch (e) {
        setErr(e);
      }
    });
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <Plug aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.spoolman.title")}
          </span>
        }
        description={t("settings.spoolman.description")}
      />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>{t("settings.spoolman.connection")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {err ? <ErrorBanner>{err}</ErrorBanner> : null}
          {status ? (
            <StatusText>{t(status.key, { count: status.count })}</StatusText>
          ) : null}
          <FieldGroup>
            <Field>
              <div className="flex items-center gap-1.5">
                <FieldLabel htmlFor="settings-spoolman-url">
                  {t("settings.spoolman.url")}
                </FieldLabel>
                <HelpTooltip>{t("settings.spoolman.hint")}</HelpTooltip>
              </div>
              <Input
                id="settings-spoolman-url"
                name="spoolman-url"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(event) => setUrl(event.target.value)}
                placeholder={t("settings.spoolman.urlPlaceholder")}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="lg"
                disabled={busy}
                onClick={() => void persist()}
              >
                <Save data-icon="inline-start" aria-hidden="true" />
                {t("settings.spoolman.save")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy || !value.trim()}
                onClick={() => void test()}
              >
                <PhoneOutgoing data-icon="inline-start" aria-hidden="true" />
                {t("settings.spoolman.testConnection")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy || !value.trim()}
                onClick={() => void importSpools()}
              >
                <CloudSync data-icon="inline-start" aria-hidden="true" />
                {t("settings.spoolman.import")}
              </Button>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
    </>
  );
}
