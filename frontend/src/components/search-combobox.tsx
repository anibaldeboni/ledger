import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "./ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "./ui/popover";
import { filterSearchOptions } from "../lib/search";

export type SearchComboboxOption = {
  id: number;
  label: string;
  description?: string;
};

export function SearchCombobox({
  id,
  label,
  disabled = false,
  invalid = false,
  selectedId,
  selectedLabel,
  options,
  placeholder,
  emptyLabel,
  onSelect,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  invalid?: boolean;
  selectedId: number;
  selectedLabel?: string;
  options: SearchComboboxOption[];
  placeholder: string;
  emptyLabel: string;
  onSelect: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  // null means the input shows the selected label and the list is unfiltered.
  const [query, setQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimer = useRef<number | null>(null);
  const listId = `${id}-results`;

  useEffect(() => {
    return () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);

  const results = filterSearchOptions(options, query ?? "", (option) => option.label);
  const optionLabel =
    options.find((option) => option.id === selectedId)?.label ?? "";
  const inputValue = query ?? selectedLabel ?? optionLabel;

  function close() {
    setOpen(false);
    setQuery(null);
    setActiveIndex(-1);
  }

  function choose(option: SearchComboboxOption) {
    onSelect(option.id);
    close();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        results.length === 0 ? -1 : (current + 1) % results.length,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        results.length === 0
          ? -1
          : (current - 1 + results.length) % results.length,
      );
    } else if (event.key === "Enter" && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === "Escape") {
      close();
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <PopoverAnchor className="relative min-w-0 flex-1">
        <Input
          id={id}
          name={id}
          type="text"
          autoComplete="off"
          className="pr-9"
          disabled={disabled}
          aria-label={label}
          aria-invalid={invalid || undefined}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 && results[activeIndex]
              ? `${id}-option-${results[activeIndex].id}`
              : undefined
          }
          value={inputValue}
          placeholder={placeholder}
          onFocus={(event) => {
            setOpen(true);
            setQuery(null);
            event.currentTarget.select();
          }}
          onClick={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => {
              close();
            }, 150);
          }}
          onKeyDown={onInputKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
        />
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </PopoverAnchor>
      {open ? (
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-80 max-w-[calc(100vw-2rem)] p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-72 overflow-y-auto"
          >
            {results.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                {emptyLabel}
              </p>
            ) : (
              results.map((option, index) => (
                <button
                  key={option.id}
                  id={`${id}-option-${option.id}`}
                  type="button"
                  role="option"
                  aria-selected={option.id === selectedId || index === activeIndex}
                  className={`flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none ${
                    index === activeIndex ? "bg-accent" : ""
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                >
                  <span className="font-medium">{option.label}</span>
                  {option.description ? (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {option.description}
                    </span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
