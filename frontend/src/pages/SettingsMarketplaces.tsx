import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Plus, RefreshCw, Save, Store, Trash2, Upload } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type {
  Marketplace,
  MarketplaceInputField,
  MarketplaceRule,
  MarketplaceVersion,
  MarketplaceWeightRow,
  MarketplaceWeightTable,
} from "../../bindings/ledger/internal/domain/models";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { ConfirmDialog } from "../components/confirm-dialog";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { PageHeader } from "../components/page-header";
import { PercentInput } from "../components/percent-input";
import { StatePanel } from "../components/state-panel";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { Textarea } from "../components/ui/textarea";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { brl, pct } from "../lib/format";
import { SectionEmpty, TableSurface } from "./settings-shared";

type RuleDraft = MarketplaceRule;
type LoadedWeightTable = Omit<MarketplaceWeightTable, "rows"> & { rows: MarketplaceWeightRow[] };
type LoadedVersion = Omit<MarketplaceVersion, "inputs" | "rules" | "weightTables"> & {
  inputs: MarketplaceInputField[];
  rules: MarketplaceRule[];
  weightTables: LoadedWeightTable[];
};

function normalizeVersion(version: MarketplaceVersion): LoadedVersion {
  return {
    ...version,
    inputs: version.inputs ?? [],
    rules: version.rules ?? [],
    weightTables: (version.weightTables ?? []).map((table) => ({ ...table, rows: table.rows ?? [] })),
  };
}

const emptyRule = (versionId: number): RuleDraft => ({
  id: 0,
  versionId,
  groupKey: "commission_base",
  kind: "commission",
  calc: "percent",
  label: "",
  priority: 10,
  enabled: true,
  rateBp: 0,
  amountCents: 0,
  weightTableId: 0,
  capBp: 0,
  capBase: "unit",
  targetGroup: "",
  perUnit: false,
  priceMinCents: 0,
  priceMaxCents: 0,
  orderMinCents: 0,
  orderMaxCents: 0,
  weightMinG: 0,
  weightMaxG: 0,
  listingType: "",
  category: "",
  exposure: "",
  shippingMode: "",
  reputation: "",
  accountType: "",
  saleStatus: "",
  minOrders90d: 0,
  campaignOnly: false,
  freightEligibleOnly: false,
  notes: "",
});

function activeVersion(marketplace: Marketplace) {
  return marketplace.versions?.find((version) => version.active) ?? marketplace.versions?.[0] ?? null;
}

export function MarketplacesSection({ list }: { list: Async<Marketplace[]> }) {
  const { t } = useTranslation();
  const marketplaces = list.data ?? [];
  const [selectedMarketplaceId, setSelectedMarketplaceId] = useState(0);
  const [selectedVersionId, setSelectedVersionId] = useState(0);
  const [version, setVersion] = useState<LoadedVersion | null>(null);
  const [loadingVersion, setLoadingVersion] = useState(false);
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateLabel, setDuplicateLabel] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportText, setExportText] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteMarketplace, setDeleteMarketplace] = useState(false);
  const [deleteVersion, setDeleteVersion] = useState(false);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  const marketplace = useMemo(
    () => marketplaces.find((item) => item.id === selectedMarketplaceId) ?? marketplaces[0] ?? null,
    [marketplaces, selectedMarketplaceId],
  );

  useEffect(() => {
    if (!marketplace) {
      setSelectedMarketplaceId(0);
      setSelectedVersionId(0);
      setVersion(null);
      return;
    }
    if (marketplace.id !== selectedMarketplaceId) {
      setSelectedMarketplaceId(marketplace.id);
      return;
    }
    const current = marketplace.versions?.find((item) => item.id === selectedVersionId);
    const next = current ?? activeVersion(marketplace);
    if (next && next.id !== selectedVersionId) {
      setSelectedVersionId(next.id);
    }
  }, [marketplace, selectedMarketplaceId, selectedVersionId]);

  useEffect(() => {
    if (!selectedVersionId) {
      setVersion(null);
      return;
    }
    let cancelled = false;
    setLoadingVersion(true);
    void (async () => {
      try {
        const loaded = await LedgerService.GetMarketplaceVersion(selectedVersionId);
        if (!cancelled) setVersion(normalizeVersion(loaded));
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoadingVersion(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVersionId]);

  function reloadAll() {
    clearErr();
    list.reload();
  }

  async function save() {
    if (!version) return;
    await run(async () => {
      clearErr();
      try {
        const saved = await LedgerService.SaveMarketplaceVersion(version);
        setVersion(normalizeVersion(saved));
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function activate() {
    if (!version) return;
    await run(async () => {
      clearErr();
      try {
        await LedgerService.ActivateMarketplaceVersion(version.id);
        setVersion({ ...version, active: true });
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function duplicate() {
    if (!version || !duplicateLabel.trim()) return;
    await run(async () => {
      clearErr();
      try {
        const copy = await LedgerService.DuplicateMarketplaceVersion(version.id, duplicateLabel.trim());
        setSelectedVersionId(copy.id);
        setDuplicateOpen(false);
        setDuplicateLabel("");
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function createMarketplace() {
    if (!createName.trim()) return;
    await run(async () => {
      clearErr();
      try {
        const created = await LedgerService.CreateMarketplace(createName.trim());
        setCreateOpen(false);
        setCreateName("");
        await list.reload();
        setSelectedMarketplaceId(created.id);
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function createVersion() {
    if (!marketplace) return;
    await run(async () => {
      clearErr();
      try {
        const created = await LedgerService.SaveMarketplaceVersion({
          id: 0,
          marketplaceId: marketplace.id,
          revision: 0,
          label: t("settings.marketplaces.newVersionLabel"),
          effectiveFrom: new Date().toISOString().slice(0, 10),
          active: true,
          notes: "",
          inputs: [],
          rules: [],
          weightTables: [],
        });
        await list.reload();
        setSelectedVersionId(created.id);
        setVersion(normalizeVersion(created));
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function removeMarketplace() {
    if (!marketplace) return;
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteMarketplace(marketplace.id);
        setDeleteMarketplace(false);
        setSelectedMarketplaceId(0);
        setSelectedVersionId(0);
        reloadAll();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message.includes("vinculado a um pedido")) {
          setErr(t("settings.marketplaces.inUseError"));
        } else {
          setErr(e);
        }
      }
    });
  }

  async function removeVersion() {
    if (!version) return;
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteMarketplaceVersion(version.id);
        setDeleteVersion(false);
        setSelectedVersionId(0);
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function restoreDefaults() {
    await run(async () => {
      clearErr();
      try {
        await LedgerService.RestoreMarketplaceDefaults();
        setRestoreOpen(false);
        setVersion(null);
        setSelectedVersionId(0);
        setSelectedMarketplaceId(0);
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function exportVersion() {
    if (!version) return;
    await run(async () => {
      clearErr();
      try {
        const text = await LedgerService.ExportMarketplaceVersion(version.id);
        setExportText(text);
        setExportOpen(true);
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function importVersion() {
    if (!marketplace || !importText.trim()) return;
    await run(async () => {
      clearErr();
      try {
        const imported = await LedgerService.ImportMarketplaceVersion(marketplace.id, importText);
        setImportOpen(false);
        setImportText("");
        setSelectedVersionId(imported.id);
        reloadAll();
      } catch (e) {
        setErr(e);
      }
    });
  }

  function updateRule(index: number, patch: Partial<MarketplaceRule>) {
    setVersion((current) => {
      if (!current) return current;
      return { ...current, rules: current.rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)) };
    });
  }

  function addRule() {
    if (!version) return;
    setRuleDraft({ ...emptyRule(version.id), id: -Date.now() });
  }

  function editRule(rule: MarketplaceRule) {
    setRuleDraft({ ...rule });
  }

  function saveRuleDraft() {
    if (!version || !ruleDraft) return;
    setVersion((current) => {
      if (!current) return current;
      const exists = current.rules.some((rule) => rule.id === ruleDraft.id);
      return {
        ...current,
        rules: exists
          ? current.rules.map((rule) => (rule.id === ruleDraft.id ? ruleDraft : rule))
          : [...current.rules, ruleDraft],
      };
    });
    setRuleDraft(null);
  }

  function removeRule(index: number) {
    setVersion((current) => current ? { ...current, rules: current.rules.filter((_, i) => i !== index) } : current);
  }

  function updateTable(index: number, patch: Partial<LoadedWeightTable>) {
    setVersion((current) => current ? {
      ...current,
      weightTables: current.weightTables.map((table, i) => (i === index ? { ...table, ...patch } : table)),
    } : current);
  }

  function addTable() {
    if (!version) return;
    const table: LoadedWeightTable = { id: 0, versionId: version.id, name: t("settings.marketplaces.newTable"), rows: [] };
    setVersion({ ...version, weightTables: [...version.weightTables, table] });
  }

  function removeTable(index: number) {
    setVersion((current) => current ? { ...current, weightTables: current.weightTables.filter((_, i) => i !== index) } : current);
  }

  function updateRow(tableIndex: number, rowIndex: number, patch: Partial<MarketplaceWeightRow>) {
    setVersion((current) => {
      if (!current) return current;
      const table = current.weightTables[tableIndex];
      const rows = table.rows.map((row, i) => (i === rowIndex ? { ...row, ...patch } : row));
      return {
        ...current,
        weightTables: current.weightTables.map((item, i) => (i === tableIndex ? { ...table, rows } : item)),
      };
    });
  }

  function addRow(tableIndex: number) {
    setVersion((current) => {
      if (!current) return current;
      const table = current.weightTables[tableIndex];
      const rows = [...table.rows, {
        id: 0,
        tableId: table.id,
        priority: 0,
        weightMinG: 0,
        weightMaxG: 0,
        priceMinCents: 0,
        priceMaxCents: 0,
        reputation: "",
        amountCents: 0,
      } satisfies MarketplaceWeightRow];
      return {
        ...current,
        weightTables: current.weightTables.map((item, i) => (i === tableIndex ? { ...table, rows } : item)),
      };
    });
  }

  function removeRow(tableIndex: number, rowIndex: number) {
    setVersion((current) => {
      if (!current) return current;
      const table = current.weightTables[tableIndex];
      return {
        ...current,
        weightTables: current.weightTables.map((item, i) =>
          i === tableIndex ? { ...table, rows: table.rows.filter((_, j) => j !== rowIndex) } : item,
        ),
      };
    });
  }

  if (list.error) {
    return (
      <>
        <PageHeader title={t("settings.marketplaces.title")} description={t("settings.marketplaces.description")} />
        <ErrorBanner>{list.error}</ErrorBanner>
      </>
    );
  }

  if (list.loading && !list.data) {
    return (
      <>
        <PageHeader title={t("settings.marketplaces.title")} description={t("settings.marketplaces.description")} />
        <StatePanel message={t("settings.loading")} busy />
      </>
    );
  }

  if (marketplaces.length === 0) {
    return (
      <>
        <PageHeader
          title={t("settings.marketplaces.title")}
          description={t("settings.marketplaces.description")}
          actions={
            <Button type="button" size="lg" onClick={() => setCreateOpen(true)}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.add")}
            </Button>
          }
        />
        <SectionEmpty
          icon={Store}
          title={t("settings.marketplaces.empty")}
          description={t("settings.marketplaces.emptyHint")}
        />
        {createDialog()}
      </>
    );
  }

  function createDialog() {
    return (
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("settings.marketplaces.newTitle")}</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="marketplace-name">{t("settings.marketplaces.name")}</FieldLabel>
              <Input id="marketplace-name" value={createName} onChange={(e) => setCreateName(e.target.value)} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button>
            <Button type="button" size="lg" onClick={() => void createMarketplace()} disabled={busy || !createName.trim()}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <Store aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.marketplaces.title")}
          </span>
        }
        description={t("settings.marketplaces.description")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="lg" onClick={() => setCreateOpen(true)}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.add")}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setRestoreOpen(true)}>
              <RefreshCw data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.restore")}
            </Button>
          </div>
        }
      />

      {err ? <ErrorBanner>{err}</ErrorBanner> : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.marketplaces.sourceTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="marketplace-select">{t("settings.marketplaces.marketplace")}</FieldLabel>
              <NativeSelect
                id="marketplace-select"
                value={marketplace?.id ?? 0}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedMarketplaceId(id);
                  setSelectedVersionId(0);
                }}
              >
                {marketplaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="marketplace-version">{t("settings.marketplaces.version")}</FieldLabel>
              <NativeSelect
                id="marketplace-version"
                value={selectedVersionId}
                onChange={(e) => setSelectedVersionId(Number(e.target.value))}
              >
                {(marketplace?.versions ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}{item.active ? ` · ${t("settings.marketplaces.active")}` : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </FieldGroup>
          {!version ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void createVersion()}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.newVersion")}
            </Button>
          ) : null}
          {version ? (
            <div className="flex flex-wrap items-center gap-2">
              {version.active ? <Badge>{t("settings.marketplaces.active")}</Badge> : <Badge variant="outline">{t("settings.marketplaces.inactive")}</Badge>}
              {marketplace?.builtin ? <Badge variant="secondary">{t("settings.marketplaces.builtin")}</Badge> : null}
              <Button type="button" variant="outline" size="sm" onClick={() => void createVersion()}>{t("settings.marketplaces.newVersion")}</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setDuplicateOpen(true)}>{t("settings.marketplaces.duplicate")}</Button>
              {!version.active ? <Button type="button" variant="outline" size="sm" onClick={() => void activate()}>{t("settings.marketplaces.activate")}</Button> : null}
              {!version.active ? <Button type="button" variant="outline" size="sm" onClick={() => setDeleteVersion(true)}>{t("settings.marketplaces.deleteVersion")}</Button> : null}
              <Button type="button" variant="outline" size="sm" onClick={() => void exportVersion()}>{t("settings.marketplaces.export")}</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(true)}>{t("settings.marketplaces.import")}</Button>
              {!marketplace?.builtin ? <Button type="button" variant="outline" size="sm" onClick={() => setDeleteMarketplace(true)}>{t("settings.marketplaces.deleteMarketplace")}</Button> : null}
              <Button type="button" size="sm" onClick={() => void save()} disabled={busy}>
                <Save data-icon="inline-start" aria-hidden="true" />
                {busy ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {loadingVersion ? <StatePanel message={t("settings.loading")} busy /> : null}

      {version ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("settings.marketplaces.rulesTitle")}</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addRule}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("settings.marketplaces.addRule")}
              </Button>
            </CardHeader>
            <CardContent>
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[64rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("settings.marketplaces.ruleLabel")}</TableHead>
                      <TableHead>{t("settings.marketplaces.group")}</TableHead>
                      <TableHead>{t("settings.marketplaces.kind")}</TableHead>
                      <TableHead className="text-right">{t("settings.marketplaces.value")}</TableHead>
                      <TableHead>{t("settings.marketplaces.range")}</TableHead>
                      <TableHead>{t("settings.marketplaces.enabled")}</TableHead>
                      <TableHead className="w-20" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {version.rules.map((rule, index) => (
                      <TableRow key={rule.id || index}>
                        <TableCell className="font-medium">{rule.label}</TableCell>
                        <TableCell className="font-mono text-xs">{rule.groupKey}</TableCell>
                        <TableCell className="text-xs">{rule.kind}/{rule.calc}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {rule.calc === "percent" || rule.calc === "percent_of_price" || rule.calc === "fee_percent"
                            ? pct(rule.rateBp)
                            : brl(rule.amountCents)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {rule.priceMinCents > 0 || rule.priceMaxCents > 0
                            ? `${brl(rule.priceMinCents)} – ${rule.priceMaxCents > 0 ? brl(rule.priceMaxCents) : "∞"}`
                            : rule.orderMinCents > 0
                              ? `${t("settings.marketplaces.orderFrom")} ${brl(rule.orderMinCents)}`
                              : "—"}
                        </TableCell>
                        <TableCell>
                          <Switch checked={rule.enabled} onCheckedChange={(checked) => updateRule(index, { enabled: checked })} />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button type="button" variant="ghost" size="sm" onClick={() => editRule(rule)}>{t("common.edit")}</Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => removeRule(index)}>
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableSurface>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("settings.marketplaces.weightTitle")}</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addTable}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("settings.marketplaces.addTable")}
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              {version.weightTables.map((table, tableIndex) => (
                <div key={table.id || tableIndex} className="flex flex-col gap-3 rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <Field className="min-w-56 flex-1">
                      <FieldLabel htmlFor={`table-name-${tableIndex}`}>{t("settings.marketplaces.tableName")}</FieldLabel>
                      <Input id={`table-name-${tableIndex}`} value={table.name} onChange={(e) => updateTable(tableIndex, { name: e.target.value })} />
                    </Field>
                    <Button type="button" variant="outline" size="sm" onClick={() => addRow(tableIndex)}>{t("settings.marketplaces.addRow")}</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeTable(tableIndex)}><Trash2 aria-hidden="true" /></Button>
                  </div>
                  <TableSurface className="overflow-hidden">
                    <Table className="min-w-[56rem]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("settings.marketplaces.weight")}</TableHead>
                          <TableHead>{t("settings.marketplaces.price")}</TableHead>
                          <TableHead>{t("settings.marketplaces.reputation")}</TableHead>
                          <TableHead className="text-right">{t("settings.marketplaces.amount")}</TableHead>
                          <TableHead className="w-12" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {table.rows.map((row, rowIndex) => (
                          <TableRow key={row.id || rowIndex}>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <Input className="w-20" inputMode="numeric" value={String(row.weightMinG)} onChange={(e) => updateRow(tableIndex, rowIndex, { weightMinG: Math.trunc(Number(e.target.value) || 0) })} />
                                <span>–</span>
                                <Input className="w-20" inputMode="numeric" value={String(row.weightMaxG)} onChange={(e) => updateRow(tableIndex, rowIndex, { weightMaxG: Math.trunc(Number(e.target.value) || 0) })} />
                                <span className="text-xs text-muted-foreground">g</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <CurrencyInput className="w-28" value={row.priceMinCents} onValueChange={(value) => updateRow(tableIndex, rowIndex, { priceMinCents: value })} />
                                <span>–</span>
                                <CurrencyInput className="w-28" value={row.priceMaxCents} onValueChange={(value) => updateRow(tableIndex, rowIndex, { priceMaxCents: value })} />
                              </div>
                            </TableCell>
                            <TableCell>
                              <Input className="w-32" value={row.reputation} onChange={(e) => updateRow(tableIndex, rowIndex, { reputation: e.target.value })} placeholder="*" />
                            </TableCell>
                            <TableCell className="text-right">
                              <CurrencyInput className="ml-auto w-28" value={row.amountCents} onValueChange={(value) => updateRow(tableIndex, rowIndex, { amountCents: value })} />
                            </TableCell>
                            <TableCell>
                              <Button type="button" variant="ghost" size="sm" onClick={() => removeRow(tableIndex, rowIndex)}><Trash2 aria-hidden="true" /></Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableSurface>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      ) : null}

      {createDialog()}

      <Dialog open={duplicateOpen} onOpenChange={setDuplicateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("settings.marketplaces.duplicateTitle")}</DialogTitle></DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="duplicate-label">{t("settings.marketplaces.versionLabel")}</FieldLabel>
              <Input id="duplicate-label" value={duplicateLabel} onChange={(e) => setDuplicateLabel(e.target.value)} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => setDuplicateOpen(false)}>{t("common.cancel")}</Button>
            <Button type="button" size="lg" onClick={() => void duplicate()} disabled={busy || !duplicateLabel.trim()}>{t("settings.marketplaces.duplicate")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>{t("settings.marketplaces.exportTitle")}</DialogTitle></DialogHeader>
          <Textarea className="min-h-72 font-mono text-xs" readOnly value={exportText} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => void navigator.clipboard?.writeText(exportText)}>
              <Download data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.copy")}
            </Button>
            <Button type="button" size="lg" onClick={() => setExportOpen(false)}>{t("common.close")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>{t("settings.marketplaces.importTitle")}</DialogTitle></DialogHeader>
          <Textarea className="min-h-72 font-mono text-xs" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="{ ... }" />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => setImportOpen(false)}>{t("common.cancel")}</Button>
            <Button type="button" size="lg" onClick={() => void importVersion()} disabled={busy || !importText.trim()}>
              <Upload data-icon="inline-start" aria-hidden="true" />
              {t("settings.marketplaces.import")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ruleDraft !== null} onOpenChange={(open) => { if (!open) setRuleDraft(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{ruleDraft?.id ? t("settings.marketplaces.editRule") : t("settings.marketplaces.newRule")}</DialogTitle></DialogHeader>
          {ruleDraft ? (
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field><FieldLabel>{t("settings.marketplaces.ruleLabel")}</FieldLabel><Input value={ruleDraft.label} onChange={(e) => setRuleDraft({ ...ruleDraft, label: e.target.value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.group")}</FieldLabel><Input value={ruleDraft.groupKey} onChange={(e) => setRuleDraft({ ...ruleDraft, groupKey: e.target.value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.kind")}</FieldLabel>
                <NativeSelect value={ruleDraft.kind} onChange={(e) => setRuleDraft({ ...ruleDraft, kind: e.target.value })}>
                  <option value="commission">commission</option><option value="fee">fee</option><option value="shipping">shipping</option><option value="fee_cap">fee_cap</option>
                </NativeSelect>
              </Field>
              <Field><FieldLabel>{t("settings.marketplaces.calc")}</FieldLabel>
                <NativeSelect value={ruleDraft.calc} onChange={(e) => setRuleDraft({ ...ruleDraft, calc: e.target.value })}>
                  {["percent","percent_of_price","fixed_per_unit","fixed_per_order","weight_table","input_amount","fee_cap","fee_percent"].map((calc) => <option key={calc} value={calc}>{calc}</option>)}
                </NativeSelect>
              </Field>
              <Field><FieldLabel>{t("settings.marketplaces.rate")}</FieldLabel><PercentInput value={ruleDraft.rateBp} onValueChange={(value) => setRuleDraft({ ...ruleDraft, rateBp: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.amount")}</FieldLabel><CurrencyInput value={ruleDraft.amountCents} onValueChange={(value) => setRuleDraft({ ...ruleDraft, amountCents: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.targetGroup")}</FieldLabel><Input value={ruleDraft.targetGroup} onChange={(e) => setRuleDraft({ ...ruleDraft, targetGroup: e.target.value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.cap")}</FieldLabel><PercentInput value={ruleDraft.capBp} onValueChange={(value) => setRuleDraft({ ...ruleDraft, capBp: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.capBase")}</FieldLabel>
                <NativeSelect value={ruleDraft.capBase} onChange={(e) => setRuleDraft({ ...ruleDraft, capBase: e.target.value })}><option value="unit">unit</option><option value="order">order</option></NativeSelect>
              </Field>
              <Field><FieldLabel>{t("settings.marketplaces.weightTable")}</FieldLabel>
                <NativeSelect value={ruleDraft.weightTableId} onChange={(e) => setRuleDraft({ ...ruleDraft, weightTableId: Number(e.target.value) })}>
                  <option value={0}>—</option>
                  {version?.weightTables.map((table, index) => <option key={table.id || index} value={table.id || index + 1}>{table.name}</option>)}
                </NativeSelect>
              </Field>
              <Field><FieldLabel>{t("settings.marketplaces.priceMin")}</FieldLabel><CurrencyInput value={ruleDraft.priceMinCents} onValueChange={(value) => setRuleDraft({ ...ruleDraft, priceMinCents: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.priceMax")}</FieldLabel><CurrencyInput value={ruleDraft.priceMaxCents} onValueChange={(value) => setRuleDraft({ ...ruleDraft, priceMaxCents: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.orderMin")}</FieldLabel><CurrencyInput value={ruleDraft.orderMinCents} onValueChange={(value) => setRuleDraft({ ...ruleDraft, orderMinCents: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.orderMax")}</FieldLabel><CurrencyInput value={ruleDraft.orderMaxCents} onValueChange={(value) => setRuleDraft({ ...ruleDraft, orderMaxCents: value })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.weightMin")}</FieldLabel><Input inputMode="numeric" value={String(ruleDraft.weightMinG)} onChange={(e) => setRuleDraft({ ...ruleDraft, weightMinG: Math.trunc(Number(e.target.value) || 0) })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.weightMax")}</FieldLabel><Input inputMode="numeric" value={String(ruleDraft.weightMaxG)} onChange={(e) => setRuleDraft({ ...ruleDraft, weightMaxG: Math.trunc(Number(e.target.value) || 0) })} /></Field>
              {(["listingType","category","exposure","shippingMode","reputation","accountType","saleStatus"] as const).map((key) => (
                <Field key={key}><FieldLabel>{t(`settings.marketplaces.${key}`)}</FieldLabel><Input value={String(ruleDraft[key])} onChange={(e) => setRuleDraft({ ...ruleDraft, [key]: e.target.value })} /></Field>
              ))}
              <Field><FieldLabel>{t("settings.marketplaces.minOrders")}</FieldLabel><Input inputMode="numeric" value={String(ruleDraft.minOrders90d)} onChange={(e) => setRuleDraft({ ...ruleDraft, minOrders90d: Math.trunc(Number(e.target.value) || 0) })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.campaignOnly")}</FieldLabel><Switch checked={ruleDraft.campaignOnly} onCheckedChange={(checked) => setRuleDraft({ ...ruleDraft, campaignOnly: checked })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.freightOnly")}</FieldLabel><Switch checked={ruleDraft.freightEligibleOnly} onCheckedChange={(checked) => setRuleDraft({ ...ruleDraft, freightEligibleOnly: checked })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.priority")}</FieldLabel><Input inputMode="numeric" value={String(ruleDraft.priority)} onChange={(e) => setRuleDraft({ ...ruleDraft, priority: Math.trunc(Number(e.target.value) || 0) })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.enabled")}</FieldLabel><Switch checked={ruleDraft.enabled} onCheckedChange={(checked) => setRuleDraft({ ...ruleDraft, enabled: checked })} /></Field>
              <Field><FieldLabel>{t("settings.marketplaces.perUnit")}</FieldLabel><Switch checked={ruleDraft.perUnit} onCheckedChange={(checked) => setRuleDraft({ ...ruleDraft, perUnit: checked })} /></Field>
              <Field className="sm:col-span-2"><FieldLabel>{t("settings.marketplaces.notes")}</FieldLabel><Input value={ruleDraft.notes} onChange={(e) => setRuleDraft({ ...ruleDraft, notes: e.target.value })} /></Field>
            </FieldGroup>
          ) : null}
          {err ? <FieldError>{err}</FieldError> : null}
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => setRuleDraft(null)}>{t("common.cancel")}</Button>
            <Button type="button" size="lg" onClick={saveRuleDraft}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={restoreOpen}
        title={t("settings.marketplaces.restoreTitle")}
        description={t("settings.marketplaces.restoreDescription")}
        confirmLabel={t("settings.marketplaces.restore")}
        busy={busy}
        onCancel={() => setRestoreOpen(false)}
        onConfirm={() => void restoreDefaults()}
      />
      <ConfirmDialog
        open={deleteMarketplace}
        title={t("settings.marketplaces.deleteMarketplaceTitle")}
        description={t("settings.marketplaces.deleteMarketplaceDescription")}
        confirmLabel={t("common.delete")}
        busy={busy}
        onCancel={() => setDeleteMarketplace(false)}
        onConfirm={() => void removeMarketplace()}
      />
      <ConfirmDialog
        open={deleteVersion}
        title={t("settings.marketplaces.deleteVersionTitle")}
        description={t("settings.marketplaces.deleteVersionDescription")}
        confirmLabel={t("common.delete")}
        busy={busy}
        onCancel={() => setDeleteVersion(false)}
        onConfirm={() => void removeVersion()}
      />
    </>
  );
}
