import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import type { ProductionColumn } from "../../bindings/ledger/internal/domain/models";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Checkbox } from "../components/ui/checkbox";
import { IconButton } from "../components/icon-button";
import { Button } from "../components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";

type Props = {
  columns: ProductionColumn[];
  busy: boolean;
  onAdd: (name: string) => Promise<boolean>;
  onSave: (column: ProductionColumn) => Promise<boolean>;
  onMove: (index: number, offset: -1 | 1) => void;
  onDelete: (column: ProductionColumn) => void;
};

type Capabilities = Pick<
  ProductionColumn,
  "isEntry" | "countsAsCancelled" | "marksFilamentsPrinted" | "completesOrder"
>;

const capabilityKeys = [
  "isEntry",
  "countsAsCancelled",
  "marksFilamentsPrinted",
  "completesOrder",
] as const;

function capabilitiesOf(column: ProductionColumn): Capabilities {
  return {
    isEntry: column.isEntry,
    countsAsCancelled: column.countsAsCancelled,
    marksFilamentsPrinted: column.marksFilamentsPrinted,
    completesOrder: column.completesOrder,
  };
}

function stageKey(column: ProductionColumn): string {
  return `${column.id}:${column.name}:${column.isEntry}:${column.countsAsCancelled}:${column.marksFilamentsPrinted}:${column.completesOrder}`;
}

export default function ProductionStageManager({ columns, busy, onAdd, onSave, onMove, onDelete }: Props) {
  const { t } = useTranslation();
  const [newName, setNewName] = useState("");

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (name && (await onAdd(name))) setNewName("");
  }

  return (
    <Card>
      <CardHeader>
        <h2 id="production-stage-title" className="text-base font-semibold">
          {t("production.columns.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("production.columns.hint")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={add}>
          <FieldGroup className="w-full">
            <Field>
              <FieldLabel htmlFor="production-new-stage">{t("production.columns.newName")}</FieldLabel>
              <Input
                id="production-new-stage"
                name="production-stage-name"
                className="h-11"
                autoComplete="off"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
          </FieldGroup>
          <Button type="submit" size="lg" className="min-h-11" disabled={busy || !newName.trim()}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("production.columns.add")}
          </Button>
        </form>
        <section
          aria-labelledby="production-capabilities-title"
          className="rounded-lg border border-border bg-muted/30 p-4"
        >
          <h3 id="production-capabilities-title" className="text-sm font-semibold">
            {t("production.columns.capabilities.title")}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("production.columns.capabilities.hint")}
          </p>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <dt className="text-sm font-medium">{t("production.columns.capabilities.entry.label")}</dt>
              <dd className="m-0 text-sm text-muted-foreground">
                {t("production.columns.capabilities.entry.description")}
              </dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-sm font-medium">{t("production.columns.capabilities.cancelled.label")}</dt>
              <dd className="m-0 text-sm text-muted-foreground">
                {t("production.columns.capabilities.cancelled.description")}
              </dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-sm font-medium">{t("production.columns.capabilities.printed.label")}</dt>
              <dd className="m-0 text-sm text-muted-foreground">
                {t("production.columns.capabilities.printed.description")}
              </dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-sm font-medium">{t("production.columns.capabilities.completes.label")}</dt>
              <dd className="m-0 text-sm text-muted-foreground">
                {t("production.columns.capabilities.completes.description")}
              </dd>
            </div>
          </dl>
        </section>
        <ol className="grid gap-2">
          {columns.map((column, index) => (
            <StageEditor
              key={stageKey(column)}
              column={column}
              index={index}
              count={columns.length}
              busy={busy}
              onSave={onSave}
              onMove={onMove}
              onDelete={onDelete}
            />
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function StageEditor({
  column,
  index,
  count,
  busy,
  onSave,
  onMove,
  onDelete,
}: {
  column: ProductionColumn;
  index: number;
  count: number;
  busy: boolean;
  onSave: Props["onSave"];
  onMove: Props["onMove"];
  onDelete: Props["onDelete"];
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(column.name);
  const [draft, setDraft] = useState<Capabilities>(() => capabilitiesOf(column));
  const trimmedName = name.trim();
  const capabilitiesChanged = capabilityKeys.some((key) => draft[key] !== column[key]);
  const canSave =
    Boolean(trimmedName) && (trimmedName !== column.name || capabilitiesChanged);
  const entryStage = column.isEntry;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) await onSave({ ...column, name: trimmedName, ...draft });
  }

  function toggleCapability(key: (typeof capabilityKeys)[number], checked: boolean) {
    setDraft((current) => ({ ...current, [key]: checked }));
  }

  return (
    <li className="grid gap-3 border-t border-border pt-3">
      <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={save}>
        <FieldGroup className="w-full min-w-0">
          <Field>
            <FieldLabel htmlFor={`production-stage-${column.id}`}>
              {t("production.columns.renameLabel", { name: column.name })}
            </FieldLabel>
            <Input
              id={`production-stage-${column.id}`}
              name={`production-stage-${column.id}`}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
              required
            />
          </Field>
        </FieldGroup>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-11"
            label={t("production.columns.moveEarlier", { name: column.name })}
            disabled={busy || index === 0}
            onClick={() => onMove(index, -1)}
          >
            <ArrowUp data-icon="inline-start" aria-hidden="true" />
          </IconButton>
          <IconButton
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-11"
            label={t("production.columns.moveLater", { name: column.name })}
            disabled={busy || index === count - 1}
            onClick={() => onMove(index, 1)}
          >
            <ArrowDown data-icon="inline-start" aria-hidden="true" />
          </IconButton>
          <Button type="submit" variant="outline" size="lg" className="min-h-11" disabled={busy || !canSave}>
            <Save data-icon="inline-start" aria-hidden="true" />
            {t("common.save")}
          </Button>
          <IconButton
            type="button"
            variant="destructive"
            size="icon-lg"
            className="size-11"
            label={t("production.columns.deleteLabel", { name: column.name })}
            tooltip={entryStage ? t("production.columns.entryProtected") : t("production.columns.deleteLabel", { name: column.name })}
            disabled={busy || entryStage}
            onClick={() => onDelete(column)}
          >
            <Trash2 data-icon="inline-start" aria-hidden="true" />
          </IconButton>
          {entryStage ? (
            <Badge variant="secondary" className="h-auto px-2 py-1">
              {t("production.columns.protected")}
            </Badge>
          ) : null}
        </div>
        <FieldGroup className="grid gap-3 sm:grid-cols-2">
          <Field orientation="horizontal" className="items-start gap-3">
            <Checkbox
              id={`production-cap-entry-${column.id}`}
              checked={draft.isEntry}
              disabled={busy || entryStage}
              onCheckedChange={(checked) => toggleCapability("isEntry", checked === true)}
            />
            <div className="grid gap-1">
              <FieldLabel htmlFor={`production-cap-entry-${column.id}`} className="font-normal">
                {t("production.columns.capabilities.entry.label")}
              </FieldLabel>
              {entryStage ? (
                <FieldDescription>
                  {t("production.columns.capabilities.entryLocked")}
                </FieldDescription>
              ) : null}
            </div>
          </Field>
          <Field orientation="horizontal" className="gap-3">
            <Checkbox
              id={`production-cap-cancelled-${column.id}`}
              checked={draft.countsAsCancelled}
              disabled={busy}
              onCheckedChange={(checked) => toggleCapability("countsAsCancelled", checked === true)}
            />
            <FieldLabel htmlFor={`production-cap-cancelled-${column.id}`} className="font-normal">
              {t("production.columns.capabilities.cancelled.label")}
            </FieldLabel>
          </Field>
          <Field orientation="horizontal" className="gap-3">
            <Checkbox
              id={`production-cap-printed-${column.id}`}
              checked={draft.marksFilamentsPrinted}
              disabled={busy}
              onCheckedChange={(checked) => toggleCapability("marksFilamentsPrinted", checked === true)}
            />
            <FieldLabel htmlFor={`production-cap-printed-${column.id}`} className="font-normal">
              {t("production.columns.capabilities.printed.label")}
            </FieldLabel>
          </Field>
          <Field orientation="horizontal" className="gap-3">
            <Checkbox
              id={`production-cap-completes-${column.id}`}
              checked={draft.completesOrder}
              disabled={busy}
              onCheckedChange={(checked) => toggleCapability("completesOrder", checked === true)}
            />
            <FieldLabel htmlFor={`production-cap-completes-${column.id}`} className="font-normal">
              {t("production.columns.capabilities.completes.label")}
            </FieldLabel>
          </Field>
        </FieldGroup>
      </form>
    </li>
  );
}
