"use client";

import * as React from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Shown on the closed field when nothing is chosen, e.g. "Select brand". */
  placeholder: string;
  /** Shown in the search box, e.g. "Search brands". */
  searchPlaceholder: string;
  disabled?: boolean;
  id?: string;
  className?: string;
};

/** Names that start with the text come first, then names that contain it. */
export function filterOptions(options: string[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return options;
  const starts: string[] = [];
  const contains: string[] = [];
  for (const option of options) {
    const name = option.toLowerCase();
    if (name.startsWith(needle)) starts.push(option);
    else if (name.includes(needle)) contains.push(option);
  }
  return [...starts, ...contains];
}

/**
 * A select you can type into: long lists (car brands, models) filter as you
 * type, so nobody has to scroll past eighty names to find theirs.
 */
export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled,
  id,
  className,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const listId = React.useId();
  const matches = React.useMemo(
    () => filterOptions(options, query),
    [options, query],
  );

  React.useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const openList = () => {
    if (disabled) return;
    setQuery("");
    setActive(Math.max(options.indexOf(value), 0));
    setOpen(true);
  };

  const choose = (option: string) => {
    onChange(option);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-border bg-white pl-3 pr-3.5 text-left text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className={cn("truncate", !value && "text-gray-500")}>
          {value || placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
      </button>
      {open ? (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-lg border border-border bg-white shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
            <input
              ref={searchRef}
              value={query}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              autoComplete="off"
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-gray-500"
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((index) => Math.min(index + 1, matches.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((index) => Math.max(index - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (matches[active]) choose(matches[active]);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setOpen(false);
                }
              }}
            />
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            className="max-h-60 overflow-y-auto py-1"
          >
            {matches.length === 0 ? (
              <li className="px-3 py-2 text-sm text-gray-500">No matches</li>
            ) : (
              matches.map((option, index) => (
                <li
                  key={option}
                  role="option"
                  aria-selected={option === value}
                  data-index={index}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm",
                    index === active && "bg-brand/10",
                  )}
                >
                  <span className="truncate">{option}</span>
                  {option === value ? (
                    <Check
                      className="h-4 w-4 shrink-0 text-brand"
                      aria-hidden
                    />
                  ) : null}
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
