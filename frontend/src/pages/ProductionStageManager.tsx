import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  GripVertical,
  Lock,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import type { ProductionColumn } from "../../bindings/ledger/internal/domain/models";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { IconButton } from "../components/icon-button";
import { Input } from "../components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { Separator } from "../components/ui/separator";
import { StatePanel } from "../components/state-panel";
import { Switch } from "../components/ui/switch";
import {
  capabilityBadgeKeys,
  moveProductionColumnToIndex,
  productionColumnCapabilities,
  reorderProductionColumns,
} from "../lib/production-board";

type Props = {
  columns: ProductionColumn[];
  busy: boolean;
  onAdd: (name: string) => Promise<boolean>;
  onSave: (column: ProductionColumn) => Promise<boolean>;
  onReorder: (ids: number[]) => Promise<boolean>;
  onDelete: (column: ProductionColumn) => void;
};

export default function ProductionStageManager({
  columns,
  busy,
  onAdd,
  onSave,
  onReorder,
  onDelete,
}: Props) {
  const { t } = useTranslation();
  const [order, setOrder] = useState<ProductionColumn[]>(columns);
  const [selectedId, setSelectedId] = useState<number | null>(
    columns[0]?.id ?? null,
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOrder(columns);
  }, [columns]);

  useEffect(() => {
    setSelectedId((current) =>
      current !== null && columns.some((column) => column.id === current)
        ? current
        : (columns[0]?.id ?? null),
    );
  }, [columns]);

  const selected = order.find((column) => column.id === selectedId) ?? null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const stageName = (id: number | string) =>
    order.find((column) => column.id === id)?.name ?? "";

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      t("production.columns.announcements.pickUp", {
        name: stageName(active.id),
      }),
    onDragOver: ({ active, over }) =>
      over
        ? t("production.columns.announcements.over", {
            name: stageName(active.id),
            target: stageName(over.id),
          })
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? t("production.columns.announcements.drop", {
            name: stageName(active.id),
            target: stageName(over.id),
          })
        : undefined,
    onDragCancel: ({ active }) =>
      t("production.columns.announcements.cancel", {
        name: stageName(active.id),
      }),
  };

  function persistOrder(next: ProductionColumn[]) {
    const previous = order;
    setOrder(next);
    void onReorder(next.map((column) => column.id)).then((succeeded) => {
      if (!succeeded) setOrder(previous);
    });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = order.findIndex((column) => column.id === active.id);
    const to = order.findIndex((column) => column.id === over.id);
    const next = moveProductionColumnToIndex(order, from, to);
    if (next === order) return;
    persistOrder(next);
  }

  function moveStage(id: number, offset: -1 | 1) {
    const index = order.findIndex((column) => column.id === id);
    const next = reorderProductionColumns(order, index, offset);
    if (next === order) return;
    persistOrder(next);
  }

  function selectStage(id: number) {
    setSelectedId(id);
    setMobileDetailOpen(true);
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (await onAdd(name)) {
      setNewName("");
      setAddOpen(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
      <section
        className={cn("min-w-0", mobileDetailOpen && "hidden lg:block")}
        aria-label={t("production.columns.title")}
      >
        <Card>
          <CardContent className="grid gap-3">
            {order.length === 0 ? (
              <StatePanel message={t("production.noStages")} />
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                accessibility={{
                  announcements,
                  screenReaderInstructions: {
                    draggable: t("production.columns.dragInstructions"),
                  },
                }}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={order.map((column) => column.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ol className="grid gap-2">
                    {order.map((column, index) => (
                      <StageRow
                        key={column.id}
                        column={column}
                        index={index}
                        count={order.length}
                        selected={column.id === selectedId}
                        busy={busy}
                        onSelect={selectStage}
                        onMove={moveStage}
                        onDelete={onDelete}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            )}

            <Popover
              open={addOpen}
              onOpenChange={(open) => {
                setAddOpen(open);
                if (!open) setNewName("");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="min-h-11 w-full justify-start"
                  disabled={busy}
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  {t("production.columns.add")}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-[min(20rem,calc(100vw-2rem))] p-4"
                onOpenAutoFocus={(event) => {
                  event.preventDefault();
                  addInputRef.current?.focus();
                }}
              >
                <form className="grid gap-3" onSubmit={add}>
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="production-new-stage">
                        {t("production.columns.newName")}
                      </FieldLabel>
                      <Input
                        ref={addInputRef}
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
                  <Button
                    type="submit"
                    size="lg"
                    className="min-h-11"
                    disabled={busy || !newName.trim()}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    {t("production.columns.add")}
                  </Button>
                </form>
              </PopoverContent>
            </Popover>
          </CardContent>
        </Card>
      </section>

      <section
        className={cn("min-w-0", !mobileDetailOpen && "hidden lg:block")}
        aria-label={t("production.columns.detailLabel")}
      >
        {selected ? (
          <StageDetail
            key={selected.id}
            column={selected}
            busy={busy}
            onSave={onSave}
            onDelete={onDelete}
            onBack={() => setMobileDetailOpen(false)}
          />
        ) : (
          <StatePanel message={t("production.columns.emptyDetail")} />
        )}
      </section>
    </div>
  );
}

function StageRow({
  column,
  index,
  count,
  selected,
  busy,
  onSelect,
  onMove,
  onDelete,
}: {
  column: ProductionColumn;
  index: number;
  count: number;
  selected: boolean;
  busy: boolean;
  onSelect: (id: number) => void;
  onMove: (id: number, offset: -1 | 1) => void;
  onDelete: (column: ProductionColumn) => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: column.id, disabled: busy });
  const capabilities = productionColumnCapabilities(column);

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "relative flex items-stretch gap-1 rounded-lg border border-border bg-card",
        selected && "border-primary/50 bg-primary/5",
        isDragging && "z-10 opacity-70 shadow-lg",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={t("production.columns.dragHandle", { name: column.name })}
        disabled={busy}
        className="inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
        {...attributes}
        {...listeners}
      >
        <GripVertical aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => onSelect(column.id)}
        aria-current={selected ? "true" : undefined}
        className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-2 pr-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {column.name}
        </span>
        {capabilities.map((capability) => (
          <Badge key={capability} variant="outline">
            {t(capabilityBadgeKeys[capability])}
          </Badge>
        ))}
        {column.isEntry ? (
          <Lock
            role="img"
            aria-label={t("production.columns.protected")}
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        ) : null}
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label={t("production.columns.actions", { name: column.name })}
            variant="ghost"
            size="icon-lg"
            className="size-11 shrink-0"
            disabled={busy}
          >
            <MoreHorizontal aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem
            className="min-h-11"
            disabled={busy || index === 0}
            onSelect={() => onMove(column.id, -1)}
          >
            <ArrowUp aria-hidden="true" />
            {t("production.columns.moveEarlier", { name: column.name })}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            disabled={busy || index === count - 1}
            onSelect={() => onMove(column.id, 1)}
          >
            <ArrowDown aria-hidden="true" />
            {t("production.columns.moveLater", { name: column.name })}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="min-h-11"
            variant="destructive"
            disabled={busy || column.isEntry}
            onSelect={() => onDelete(column)}
          >
            <Trash2 aria-hidden="true" />
            {t("production.columns.deleteLabel", { name: column.name })}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function StageDetail({
  column,
  busy,
  onSave,
  onDelete,
  onBack,
}: {
  column: ProductionColumn;
  busy: boolean;
  onSave: (column: ProductionColumn) => Promise<boolean>;
  onDelete: (column: ProductionColumn) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(column.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const commitInFlight = useRef(false);
  const nameId = `production-stage-name-${column.id}`;
  const behaviorId = `production-stage-behavior-${column.id}`;

  useEffect(() => {
    setName(column.name);
    setNameError(null);
  }, [column.id, column.name]);

  async function commitName() {
    if (commitInFlight.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t("production.columns.nameRequired"));
      setName(column.name);
      return;
    }
    setNameError(null);
    if (trimmed === column.name) return;
    commitInFlight.current = true;
    try {
      const succeeded = await onSave({ ...column, name: trimmed });
      if (!succeeded) setName(column.name);
    } finally {
      commitInFlight.current = false;
    }
  }

  function toggleCapability(key: "countsAsCancelled" | "marksFilamentsPrinted" | "completesOrder", checked: boolean) {
    void onSave({ ...column, [key]: checked });
  }

  return (
    <Card className="min-w-0">
      <CardContent className="grid gap-5">
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 lg:hidden"
            onClick={onBack}
          >
            <ChevronLeft data-icon="inline-start" aria-hidden="true" />
            {t("production.columns.backToList")}
          </Button>
          <p
            className="ml-auto text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            {busy ? t("common.saving") : t("production.columns.saved")}
          </p>
        </div>

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={nameId}>
              {t("production.columns.name")}
            </FieldLabel>
            <Input
              id={nameId}
              name={`production-stage-name-${column.id}`}
              className="h-11"
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(null);
              }}
              onBlur={() => void commitName()}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void commitName();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  setName(column.name);
                  setNameError(null);
                  event.currentTarget.blur();
                }
              }}
              disabled={busy}
            />
            {nameError ? <FieldError>{nameError}</FieldError> : null}
          </Field>
        </FieldGroup>

        <section className="grid gap-4" aria-labelledby={behaviorId}>
          <h3 id={behaviorId} className="text-sm font-semibold">
            {t("production.columns.behaviorTitle")}
          </h3>
          <FieldGroup className="gap-4">
            <Field orientation="horizontal" className="items-start gap-3">
              <Switch
                id={`production-cap-entry-${column.id}`}
                checked={column.isEntry}
                disabled={busy || column.isEntry}
                onCheckedChange={(checked) => {
                  if (checked) void onSave({ ...column, isEntry: true });
                }}
              />
              <FieldContent>
                <FieldLabel
                  htmlFor={`production-cap-entry-${column.id}`}
                  className="font-normal"
                >
                  {t("production.columns.capabilities.entry.label")}
                </FieldLabel>
                <FieldDescription>
                  {t("production.columns.capabilities.entry.description")}
                </FieldDescription>
                {column.isEntry ? (
                  <FieldDescription>
                    {t("production.columns.capabilities.entryLocked")}
                  </FieldDescription>
                ) : null}
              </FieldContent>
            </Field>

            <Field orientation="horizontal" className="items-start gap-3">
              <Switch
                id={`production-cap-cancelled-${column.id}`}
                checked={column.countsAsCancelled}
                disabled={busy}
                onCheckedChange={(checked) =>
                  toggleCapability("countsAsCancelled", checked === true)
                }
              />
              <FieldContent>
                <FieldLabel
                  htmlFor={`production-cap-cancelled-${column.id}`}
                  className="font-normal"
                >
                  {t("production.columns.capabilities.cancelled.label")}
                </FieldLabel>
                <FieldDescription>
                  {t("production.columns.capabilities.cancelled.description")}
                </FieldDescription>
              </FieldContent>
            </Field>

            <Field orientation="horizontal" className="items-start gap-3">
              <Switch
                id={`production-cap-printed-${column.id}`}
                checked={column.marksFilamentsPrinted}
                disabled={busy}
                onCheckedChange={(checked) =>
                  toggleCapability("marksFilamentsPrinted", checked === true)
                }
              />
              <FieldContent>
                <FieldLabel
                  htmlFor={`production-cap-printed-${column.id}`}
                  className="font-normal"
                >
                  {t("production.columns.capabilities.printed.label")}
                </FieldLabel>
                <FieldDescription>
                  {t("production.columns.capabilities.printed.description")}
                </FieldDescription>
              </FieldContent>
            </Field>

            <Field orientation="horizontal" className="items-start gap-3">
              <Switch
                id={`production-cap-completes-${column.id}`}
                checked={column.completesOrder}
                disabled={busy}
                onCheckedChange={(checked) =>
                  toggleCapability("completesOrder", checked === true)
                }
              />
              <FieldContent>
                <FieldLabel
                  htmlFor={`production-cap-completes-${column.id}`}
                  className="font-normal"
                >
                  {t("production.columns.capabilities.completes.label")}
                </FieldLabel>
                <FieldDescription>
                  {t("production.columns.capabilities.completes.description")}
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
        </section>

        <Separator />

        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            {t("production.columns.confirmDeleteDescription")}
          </p>
          {column.isEntry ? (
            <p className="text-sm text-muted-foreground">
              {t("production.columns.entryProtected")}
            </p>
          ) : null}
          <div>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              className="min-h-11"
              disabled={busy || column.isEntry}
              onClick={() => onDelete(column)}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {t("production.columns.delete")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
