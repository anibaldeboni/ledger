import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight,
  Archive,
  Check,
  ChevronDown,
  Plus,
  Trash2,
  ShieldPlus,
  RotateCcwClock,
  Printer3d,
  StickyNote,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import type {
  ProductionColumn,
  ProductionOrder,
  ProductionTicket,
  QuoteSummary,
} from "../../bindings/ledger/internal/domain/models";
import { brl } from "../lib/format";
import { getProductionOrderTotal } from "../lib/production-board";
import { Badge } from "../components/ui/badge";
import { IconButton } from "../components/icon-button";
import { Button } from "../components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../components/ui/tooltip";
import { Checkbox } from "../components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { NativeSelect } from "../components/ui/native-select";
import { Progress } from "../components/ui/progress";
import { TableCell, TableHead, TableRow } from "../components/ui/table";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";

type Props = {
  order: ProductionOrder;
  columns: ProductionColumn[];
  quotes: QuoteSummary[];
  locale: string;
  busy: boolean;
  addingTicket: boolean;
  onToggleAddTicket: (orderId: number) => void;
  onAddTicket: (orderId: number, quoteId: number) => Promise<boolean>;
  onMoveTicket: (
    orderId: number,
    ticketId: number,
    columnId: number,
  ) => Promise<boolean>;
  onToggleFilament: (
    ticketId: number,
    filamentId: number,
    printed: boolean,
  ) => Promise<boolean>;
  onDeleteOrder: (order: ProductionOrder) => void;
  onCompleteOrder: (order: ProductionOrder) => void;
  onArchiveOrder: (order: ProductionOrder) => void;
};

export default function ProductionLane({
  order,
  columns,
  quotes,
  locale,
  busy,
  addingTicket,
  onToggleAddTicket,
  onAddTicket,
  onMoveTicket,
  onToggleFilament,
  onDeleteOrder,
  onCompleteOrder,
  onArchiveOrder,
}: Props) {
  const { t } = useTranslation();
  const [quoteId, setQuoteId] = useState("");
  const [dropTargetColumnId, setDropTargetColumnId] = useState<number | null>(
    null,
  );
  const tickets = order.tickets ?? [];
  const orderTotal = getProductionOrderTotal(order, columns);

  async function addTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedQuoteId = Number(quoteId);
    if (selectedQuoteId && (await onAddTicket(order.id, selectedQuoteId))) {
      setQuoteId("");
      onToggleAddTicket(order.id);
    }
  }

  function toggleTicketForm() {
    setQuoteId("");
    onToggleAddTicket(order.id);
  }

  function dropTicket(
    event: DragEvent<HTMLTableCellElement>,
    columnId: number,
  ) {
    event.preventDefault();
    setDropTargetColumnId(null);
    const ticketId = Number(event.dataTransfer.getData("text/plain"));
    if (
      Number.isSafeInteger(ticketId) &&
      tickets.some((ticket) => ticket.id === ticketId)
    ) {
      void onMoveTicket(order.id, ticketId, columnId);
    }
  }

  return (
    <TableRow className="border-0 hover:bg-transparent">
      <TableHead
        scope="row"
        className="sticky left-0 z-10 h-auto w-64 min-w-64 whitespace-normal border-r border-b border-border bg-card p-3 text-left align-top font-normal"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 break-words text-sm font-semibold leading-5">
            {order.title}
          </h2>
          <Badge
            variant="secondary"
            className="h-auto shrink-0 px-2 py-1 tabular-nums"
          >
            #{order.id}
          </Badge>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldPlus
            size={16}
            className="shrink-0"
            data-icon="inline-start"
            aria-hidden="true"
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className="min-w-0 break-words"
                aria-label={t("production.createdAt", {
                  date: formatTimestamp(order.createdAt, locale),
                })}
              >
                {formatTimestamp(order.createdAt, locale)}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {t("production.createdAt", {
                date: formatTimestamp(order.createdAt, locale),
              })}
            </TooltipContent>
          </Tooltip>
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <RotateCcwClock
            size={16}
            className="shrink-0"
            data-icon="inline-start"
            aria-hidden="true"
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className="min-w-0 break-words"
                aria-label={t("production.updatedAt", {
                  date: formatTimestamp(order.updatedAt, locale),
                })}
              >
                {formatTimestamp(order.updatedAt, locale)}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {t("production.updatedAt", {
                date: formatTimestamp(order.updatedAt, locale),
              })}
            </TooltipContent>
          </Tooltip>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("production.ticketCount", { count: tickets.length })}
        </p>
        <dl className="mt-3 flex items-baseline justify-between gap-3 border-t border-border pt-3 text-xs">
          <dt className="text-muted-foreground">
            {t("production.orderTotal")}
          </dt>
          <dd className="m-0 whitespace-nowrap text-sm font-semibold tabular-nums">
            {brl(orderTotal, locale)}
          </dd>
        </dl>
        {order.completedAt ? (
          <p className="mt-2 text-xs font-medium text-primary" role="status">
            {t("production.orderCompleted")}
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {!order.completedAt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={busy}
              onClick={toggleTicketForm}
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("production.addTicket")}
            </Button>
          ) : null}
          {order.completedAt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={busy}
              onClick={() => onArchiveOrder(order)}
            >
              <Archive data-icon="inline-start" aria-hidden="true" />
              {t("production.archiveOrder")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11"
              disabled={busy}
              onClick={() => onCompleteOrder(order)}
            >
              <Check data-icon="inline-start" aria-hidden="true" />
              {t("production.completeOrder")}
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="min-h-11"
            disabled={busy}
            onClick={() => onDeleteOrder(order)}
          >
            <Trash2 data-icon="inline-start" aria-hidden="true" />
            {t("production.deleteOrder")}
          </Button>
        </div>
        {addingTicket && !order.completedAt ? (
          <form
            className="mt-3 grid gap-3 border-t border-border pt-3"
            onSubmit={addTicket}
          >
            <FieldGroup className="w-full">
              <Field>
                <FieldLabel htmlFor={`production-quote-${order.id}`}>
                  {t("production.quoteToAdd")}
                </FieldLabel>
                <NativeSelect
                  id={`production-quote-${order.id}`}
                  name={`production-quote-${order.id}`}
                  value={quoteId}
                  onChange={(event) => setQuoteId(event.target.value)}
                  disabled={busy}
                  required
                >
                  <option value="">{t("production.chooseQuote")}</option>
                  {quotes.map((quote) => (
                    <option key={quote.id} value={quote.id}>
                      {quote.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </FieldGroup>
            <p className="text-xs text-muted-foreground">
              {t("production.ticketPerExecution")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                size="sm"
                className="min-h-11"
                disabled={busy || !quoteId}
              >
                {t("production.addTicket")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                disabled={busy}
                onClick={toggleTicketForm}
              >
                {t("common.cancel")}
              </Button>
            </div>
            {quotes.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("production.noQuotes")}
              </p>
            ) : null}
          </form>
        ) : null}
      </TableHead>
      {columns.map((column) => {
        const stageTickets = tickets.filter(
          (ticket) => ticket.columnId === column.id,
        );
        return (
          <TableCell
            key={column.id}
            className={`min-h-36 min-w-56 whitespace-normal border-r border-b border-border bg-muted p-3 align-top transition-colors [&:has([role=checkbox])]:pr-3 ${dropTargetColumnId === column.id ? "bg-primary/10 ring-2 ring-inset ring-primary/30" : ""}`}
            onDragEnter={() => setDropTargetColumnId(column.id)}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDragLeave={() => setDropTargetColumnId(null)}
            onDrop={(event) => dropTicket(event, column.id)}
          >
            {stageTickets.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-2 py-3 text-center text-xs text-muted-foreground">
                {t("production.dropHere")}
              </p>
            ) : null}
            <div className="grid gap-2">
              {stageTickets.map((ticket) => (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  columns={columns}
                  locale={locale}
                  busy={busy}
                  orderId={order.id}
                  onMoveTicket={onMoveTicket}
                  onToggleFilament={onToggleFilament}
                />
              ))}
            </div>
          </TableCell>
        );
      })}
    </TableRow>
  );
}

function TicketCard({
  ticket,
  columns,
  locale,
  busy,
  orderId,
  onMoveTicket,
  onToggleFilament,
}: {
  ticket: ProductionTicket;
  columns: ProductionColumn[];
  locale: string;
  busy: boolean;
  orderId: number;
  onMoveTicket: Props["onMoveTicket"];
  onToggleFilament: Props["onToggleFilament"];
}) {
  const { t } = useTranslation();
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const movableColumns = columns.filter(
    (column) => column.id !== ticket.columnId,
  );
  const filaments = ticket.filaments ?? [];
  const cancelledStage = columns.some(
    (column) => column.id === ticket.columnId && column.countsAsCancelled,
  );
  const printedCount = filaments.filter((filament) => filament.printed).length;
  const progressPercent = filaments.length
    ? (printedCount / filaments.length) * 100
    : 0;
  const filamentProgress = t("production.filamentProgress", {
    printed: printedCount,
    total: filaments.length,
  });
  const printHours = ticket.estimatedPrintHours.toLocaleString(locale, {
    maximumFractionDigits: 2,
  });
  const printTime = t("production.estimatedPrintHours", { hours: printHours });

  return (
    <Card
      className="w-full cursor-grab active:cursor-grabbing data-[dragging=true]:opacity-60 data-[dragging=true]:select-none"
      role="group"
      aria-label={t("production.ticketLabel", { quote: ticket.quoteName })}
      draggable={!busy}
      onDragStart={(event) => {
        event.currentTarget.dataset.dragging = "true";
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(ticket.id));
      }}
      onDragEnd={(event) => delete event.currentTarget.dataset.dragging}
    >
      <CardHeader>
        <CardTitle role="heading" aria-level={3} className="min-w-0">
          <MarqueeText text={ticket.quoteName} />
        </CardTitle>
        <CardAction>
          <Badge
            variant="secondary"
            aria-label={t("production.quoteId", { id: ticket.quoteId })}
          >
            #{ticket.quoteId}
          </Badge>
        </CardAction>
        <CardDescription className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className="inline-flex shrink-0 items-center gap-1 tabular-nums"
                tabIndex={0}
                aria-label={printTime}
              >
                <Printer3d size={16} aria-hidden="true" />
                {printHours} h
              </span>
            </TooltipTrigger>
            <TooltipContent>{printTime}</TooltipContent>
          </Tooltip>
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {cancelledStage && ticket.cancellationNote ? (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <StickyNote className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">
              <span className="font-medium">{t("production.cancellationReason")}:</span>{" "}
              {ticket.cancellationNote}
            </span>
          </p>
        ) : null}
        {filaments.length ? (
          <Collapsible className="group rounded-md bg-muted py-1.5 text-xs">
            <CollapsibleTrigger className="flex min-h-11 w-full cursor-pointer flex-col justify-center gap-1.5 px-3 text-left">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 text-left">{filamentProgress}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="shrink-0 transition-transform group-data-[state=open]:rotate-180"
                />
              </span>
              <Progress
                value={progressPercent}
                aria-hidden="true"
                className="h-1.5 bg-background"
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
              <ul className="mt-1 grid gap-1 px-1 pb-1">
                {filaments.map((filament, index) => (
                  <li key={`${filament.filamentId}:${index}`}>
                    <Field
                      orientation="horizontal"
                      className="min-h-11 gap-3 rounded-md px-2 py-2 hover:bg-background/40"
                    >
                      <Checkbox
                        id={`filament-${ticket.id}-${filament.filamentId}-${index}`}
                        checked={filament.printed}
                        disabled={busy}
                        onCheckedChange={(checked) => {
                          void onToggleFilament(
                            ticket.id,
                            filament.filamentId,
                            checked === true,
                          );
                        }}
                      />
                      <FieldLabel
                        htmlFor={`filament-${ticket.id}-${filament.filamentId}-${index}`}
                        className={`min-w-0 cursor-pointer font-normal ${
                          filament.printed
                            ? "text-muted-foreground line-through"
                            : ""
                        }`}
                      >
                        <MarqueeText text={filament.name} />
                      </FieldLabel>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {filament.weightG.toLocaleString(locale, {
                          maximumFractionDigits: 1,
                        })}{" "}
                        g
                      </span>
                    </Field>
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("production.noFilamentEstimate")}
          </p>
        )}
        <div className="flex justify-end">
          <DropdownMenu open={moveMenuOpen} onOpenChange={setMoveMenuOpen}>
            <DropdownMenuTrigger asChild>
              <IconButton
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-11"
                label={t("production.moveTicketLabel", {
                  quote: ticket.quoteName,
                })}
                disabled={busy || movableColumns.length === 0}
              >
                <ArrowLeftRight aria-hidden="true" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className="w-auto min-w-48 max-w-[min(20rem,calc(100vw-2rem))]"
            >
              {movableColumns.map((column) => (
                <DropdownMenuItem
                  key={column.id}
                  className="min-h-11 whitespace-normal"
                  disabled={busy}
                  onSelect={async (event) => {
                    event.preventDefault();
                    if (await onMoveTicket(orderId, ticket.id, column.id))
                      setMoveMenuOpen(false);
                  }}
                >
                  {column.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  );
}

function MarqueeText({ text }: { text: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const marquee = hovered && overflowing;

  return (
    <span
      className="relative block w-full overflow-hidden contain-inline-size"
      onPointerEnter={() => {
        const label = labelRef.current;
        setOverflowing(!!label && label.scrollWidth > label.clientWidth);
        setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <span
        ref={labelRef}
        className={`block truncate ${marquee ? "opacity-0" : ""}`}
      >
        {text}
      </span>
      {marquee ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 flex w-max animate-marquee items-center"
        >
          <span className="whitespace-nowrap pr-6">{text}</span>
          <span className="whitespace-nowrap pr-6">{text}</span>
        </span>
      ) : null}
    </span>
  );
}

function formatTimestamp(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
}
