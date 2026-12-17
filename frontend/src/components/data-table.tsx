import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { IconButton } from "./icon-button";
import { TableSurface } from "./table-surface";
import { NativeSelect } from "./ui/native-select";
import {
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import {
  fallbackRowsPerPage,
  pageRange,
  parseTablePageSize,
  readTablePageSize,
  rowsPerPageForHeight,
  saveTablePageSize,
  slicePage,
  tablePageSizes,
  type TablePageSize,
} from "../lib/table-pagination";

const DESKTOP_QUERY = "(min-width: 48rem)";
const DEFAULT_HEADER_HEIGHT = 40;
const DEFAULT_ROW_HEIGHT = 60;

export type DataTableColumn<T> = {
  id: string;
  header: ReactNode;
  headClassName?: string;
  cellClassName?: string | ((row: T) => string);
} & (
  | { text: (row: T) => string }
  | { cell: (row: T) => ReactNode }
);

export type DataTablePagination = {
  /** Accessible label for the pagination navigation. */
  label: string;
  range: (start: number, end: number, total: number) => string;
  page: (page: number, pages: number) => string;
  previous: string;
  next: string;
  pageSizeLabel: string;
  autoPageSizeLabel: string;
};

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  caption: string;
  pagination: DataTablePagination;
  /** Per-table localStorage key for the user's page-size preference. */
  pageSizeStorageKey: string;
  /** Tailwind min-width applied to the table for horizontal scrolling. */
  minWidthClassName?: string;
  /** Changing this key returns to page 1 and scrolls the table to the top. */
  resetPageKey?: string;
  /** Props applied to each row, such as click, keyboard handlers and labels. */
  rowProps?: (row: T) => ComponentProps<"tr">;
  /** Called with the rows rendered on the current page. */
  onVisibleRowsChange?: (rows: T[]) => void;
};

function useIsDesktop() {
  const [matches, setMatches] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(DESKTOP_QUERY).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP_QUERY);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return matches;
}

function ClipText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        const label = ref.current;
        setOpen(next && !!label && label.scrollWidth > label.clientWidth);
      }}
    >
      <TooltipTrigger asChild>
        <span ref={ref} className="block truncate">
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  pagination,
  pageSizeStorageKey,
  minWidthClassName,
  resetPageKey,
  rowProps,
  onVisibleRowsChange,
}: DataTableProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageSizeId = useId();
  const desktop = useIsDesktop();
  const [autoPageSize, setAutoPageSize] = useState(fallbackRowsPerPage);
  const [pageSizeChoice, setPageSizeChoice] = useState<TablePageSize>(() =>
    readTablePageSize(pageSizeStorageKey),
  );
  const [page, setPage] = useState(1);

  useLayoutEffect(() => {
    if (!desktop) {
      setAutoPageSize(fallbackRowsPerPage);
      return;
    }
    const container = scrollRef.current;
    if (!container) return;

    const measure = () => {
      const headerHeight =
        container.querySelector("thead")?.getBoundingClientRect().height ??
        DEFAULT_HEADER_HEIGHT;
      const rowHeight =
        container.querySelector("tbody tr")?.getBoundingClientRect().height ??
        DEFAULT_ROW_HEIGHT;
      setAutoPageSize(
        rowsPerPageForHeight(container.clientHeight, headerHeight, rowHeight),
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [desktop]);

  const pageSize = pageSizeChoice === "auto" ? autoPageSize : pageSizeChoice;
  const range = pageRange(page, pageSize, rows.length);
  const visible = slicePage(rows, range.page, pageSize);

  useEffect(() => {
    if (range.page !== page) setPage(range.page);
  }, [range.page, page]);

  const onVisibleRef = useRef(onVisibleRowsChange);
  onVisibleRef.current = onVisibleRowsChange;
  const visibleKey = visible.map(rowKey).join("|");
  useEffect(() => {
    onVisibleRef.current?.(visible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  const resetKeyRef = useRef(resetPageKey);
  useEffect(() => {
    if (resetKeyRef.current === resetPageKey) return;
    resetKeyRef.current = resetPageKey;
    setPage(1);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [resetPageKey]);

  const previousPageSize = useRef(pageSize);
  useEffect(() => {
    if (previousPageSize.current === pageSize) return;
    previousPageSize.current = pageSize;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pageSize]);

  function goToPage(next: number) {
    setPage(next);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  function changePageSize(next: TablePageSize) {
    setPageSizeChoice(next);
    saveTablePageSize(pageSizeStorageKey, next);
    setPage(1);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  return (
    <TableSurface className="flex flex-col overflow-hidden md:min-h-0 md:flex-1">
      <div
        ref={scrollRef}
        data-slot="data-table-scroll"
        className="overflow-x-auto md:min-h-0 md:flex-1 md:overflow-auto"
      >
        <table
          data-slot="table"
          className={cn(
            "w-full table-fixed caption-bottom text-sm",
            minWidthClassName,
          )}
        >
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader className="bg-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-muted">
            <TableRow className="hover:bg-transparent">
              {columns.map((column) => (
                <TableHead
                  key={column.id}
                  className={cn("h-10", column.headClassName)}
                >
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => (
              <TableRow key={rowKey(row)} {...rowProps?.(row)}>
                {columns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={cn(
                      "h-15 px-2 py-0",
                      typeof column.cellClassName === "function"
                        ? column.cellClassName(row)
                        : column.cellClassName,
                    )}
                  >
                    {"text" in column ? (
                      <ClipText text={column.text(row)} />
                    ) : (
                      column.cell(row)
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </table>
      </div>
      <div className="flex shrink-0 flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p
          className="text-sm tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          {pagination.range(range.start, range.end, rows.length)}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor={pageSizeId}
              className="text-sm text-muted-foreground"
            >
              {pagination.pageSizeLabel}
            </label>
            <NativeSelect
              id={pageSizeId}
              className="w-32 text-sm!"
              value={pageSizeChoice}
              onChange={(event) =>
                changePageSize(parseTablePageSize(event.target.value))
              }
            >
              <option value="auto">{pagination.autoPageSizeLabel}</option>
              {tablePageSizes.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </NativeSelect>
          </div>
          {range.pages > 1 && (
            <nav
              aria-label={pagination.label}
              className="flex items-center gap-1"
            >
              <IconButton
                type="button"
                variant="outline"
                size="icon-lg"
                label={pagination.previous}
                disabled={range.page === 1}
                onClick={() => goToPage(range.page - 1)}
              >
                <ChevronLeft aria-hidden="true" />
              </IconButton>
              <span className="min-w-24 text-center text-sm tabular-nums text-muted-foreground">
                {pagination.page(range.page, range.pages)}
              </span>
              <IconButton
                type="button"
                variant="outline"
                size="icon-lg"
                label={pagination.next}
                disabled={range.page === range.pages}
                onClick={() => goToPage(range.page + 1)}
              >
                <ChevronRight aria-hidden="true" />
              </IconButton>
            </nav>
          )}
        </div>
      </div>
    </TableSurface>
  );
}
