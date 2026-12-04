// Top-bar global search (worker B4).
// Searches news, users, comments and pages as the admin types, using
// `adminGlobalSearch` from ../adminApi (which fans out to
// adminListArticles / adminListUsers / adminListComments /
// adminListPages). Results are grouped by kind; ArrowUp / ArrowDown
// move through them, Enter opens the highlighted hit, Escape closes
// the dropdown. Selecting a hit calls `onNavigate` with the admin
// page and the item id — AdminApp owns the actual page switch (it
// passes the id on to the target page, e.g. to open or highlight the
// item there).
//
// Search is debounced (250 ms) and needs at least 2 characters.
// No password or token is logged here.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  adminGlobalSearch,
  getAdminToken,
  type GlobalSearchHit,
} from "../adminApi";
import { ADMIN_STRINGS, type AdminLang } from "./lang";

export interface GlobalSearchTarget {
  page: "news-list" | "users" | "comments" | "pages";
  id: string;
}

const KIND_PAGE: Record<GlobalSearchHit["kind"], GlobalSearchTarget["page"]> = {
  news: "news-list",
  user: "users",
  comment: "comments",
  page: "pages",
};

const KIND_ORDER: GlobalSearchHit["kind"][] = [
  "news",
  "user",
  "comment",
  "page",
];

const KIND_LABEL_KEY = {
  news: "newsList",
  user: "users",
  comment: "comments",
  page: "pages",
} as const;

const KIND_BADGE: Record<GlobalSearchHit["kind"], string> = {
  news: "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]",
  user: "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416] dark:text-[#fda4a7]",
  comment:
    "bg-[var(--space-surface-alt)] text-[var(--dim)] dark:bg-[#1a2630] dark:text-[#a8b8c4]",
  page: "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]",
};

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

export default function GlobalSearch({
  token: tokenProp,
  lang = "bn",
  onNavigate,
  className = "",
}: {
  token?: string;
  lang?: AdminLang;
  onNavigate: (target: GlobalSearchTarget) => void;
  className?: string;
}) {
  const token = tokenProp ?? getAdminToken() ?? "";
  const t = ADMIN_STRINGS[lang];
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  const trimmed = query.trim();
  const searching = trimmed.length >= MIN_QUERY;

  useEffect(() => {
    if (!searching || !token) {
      setHits([]);
      setLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }
    setLoading(true);
    const id = ++requestId.current;
    const timer = window.setTimeout(() => {
      void adminGlobalSearch(token, trimmed)
        .then((results) => {
          if (requestId.current !== id) return; // a newer query won
          setHits(results);
          setError(null);
          setActiveIndex(results.length > 0 ? 0 : -1);
        })
        .catch((e) => {
          if (requestId.current !== id) return;
          setHits([]);
          setError(e instanceof Error ? e.message : "Search failed.");
          setActiveIndex(-1);
        })
        .finally(() => {
          if (requestId.current === id) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed, searching, token]);

  // Close when the admin clicks anywhere outside the search box.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open ]);

  const grouped = useMemo(() => {
    return KIND_ORDER.map((kind) => ({
      kind,
      items: hits.filter((h) => h.kind === kind),
    })).filter((g) => g.items.length > 0);
  }, [hits]);

  // Flat list in display order, for keyboard navigation across groups.
  const flat = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);
  const showDropdown = open && searching;
  const showEmpty = showDropdown && !loading && !error && hits.length === 0;

  function select(hit: GlobalSearchHit) {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
    inputRef.current?.blur();
    onNavigate({ page: KIND_PAGE[hit.kind], id: hit.id });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length === 0) return;
      setOpen(true);
      setActiveIndex((prev) => {
        if (e.key === "ArrowDown") {
          return prev < flat.length - 1 ? prev + 1 : 0;
        }
        return prev > 0 ? prev - 1 : flat.length - 1;
      });
      return;
    }
    if (e.key === "Enter") {
      const hit = flat[activeIndex];
      if (hit) {
        e.preventDefault();
        select(hit);
      }
    }
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <label htmlFor="admin-global-search" className="sr-only">
        {t.searchPlaceholder}
      </label>
      <input
        ref={inputRef}
        id="admin-global-search"
        type="search"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls="admin-global-search-list"
        aria-activedescendant={
          activeIndex >= 0 && flat[activeIndex]
            ? `admin-search-hit-${flat[activeIndex].kind}-${flat[activeIndex].id}`
            : undefined
        }
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={t.searchPlaceholder}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none transition placeholder:text-[var(--dim)] focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
      />

      {showDropdown ? (
        <div
          id="admin-global-search-list"
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
        >
          {loading ? (
            <p role="status" className="px-4 py-3 text-sm text-[var(--dim)]">
              {t.searching}
            </p>
          ) : error ? (
            <p role="alert" className="px-4 py-3 text-sm text-[#dd080c]">
              {error}
            </p>
          ) : showEmpty ? (
            <p className="px-4 py-3 text-sm text-[var(--dim)]">
              {t.noResults}
            </p>
          ) : (
            grouped.map((group) => (
              <div key={group.kind}>
                <p className="px-4 pt-2 pb-1 text-xs font-bold tracking-wide text-[var(--dim)] uppercase">
                  {t[KIND_LABEL_KEY[group.kind]]}
                </p>
                {group.items.map((hit) => {
                  const index = flat.indexOf(hit);
                  const active = index === activeIndex;
                  return (
                    <button
                      key={`${hit.kind}-${hit.id}`}
                      type="button"
                      role="option"
                      id={`admin-search-hit-${hit.kind}-${hit.id}`}
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => select(hit)}
                      className={`flex w-full items-start gap-2 px-4 py-2 text-left text-sm ${
                        active ? "bg-[#09522014]" : ""
                      }`}
                    >
                      <span
                        className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${KIND_BADGE[hit.kind]}`}
                      >
                        {t[KIND_LABEL_KEY[hit.kind]]}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-[var(--text)]">
                          {hit.title}
                        </span>
                        {hit.subtitle ? (
                          <span className="block truncate text-xs text-[var(--dim)]">
                            {hit.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
