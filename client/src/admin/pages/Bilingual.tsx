// Bilingual page — language linking manager (worker C4).
// Original stories grouped by their Bangla/English pair (linked_id):
// linked pairs, stories missing a translation, link/unlink two stories,
// and separate SEO (seo_title / seo_description) per language.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy — same pattern
// as NewsList/NewsEditor. When worker A lands, remove the cast and use
// `api.adminListArticles(...)` directly.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";

export interface OriginalStory {
  id: number;
  title: string;
  slug?: string | null;
  summary?: string | null;
  section?: string | null;
  language: string;
  status?: string | null;
  linkedId?: number | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  author?: string | null;
}

interface BilingualApi {
  adminListArticles: (args: {
    token: string;
    kind: "original";
    status?: string;
    search?: string;
    page?: number;
  }) => Promise<{
    articles: OriginalStory[];
    total?: number;
    page?: number;
  }>;
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    [key: string]: unknown;
  }) => Promise<{ article?: OriginalStory; ok?: boolean }>;
}

const admin = api as unknown as BilingualApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

type Lang = "en" | "bn";

function langOf(story: OriginalStory): Lang {
  return story.language === "bn" ? "bn" : "en";
}

function langBadge(lang: Lang): string {
  return lang === "bn"
    ? "bg-[#095220] text-white"
    : "bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100";
}

function langLabel(lang: Lang): string {
  return lang === "bn" ? "বাংলা" : "English";
}

interface PairGroup {
  /** Stable key: "pair-<lower id>" for a linked pair, "single-<id>". */
  key: string;
  en?: OriginalStory;
  bn?: OriginalStory;
}

function groupStories(stories: OriginalStory[]): PairGroup[] {
  const byId = new Map<number, OriginalStory>();
  for (const s of stories) byId.set(s.id, s);
  const seen = new Set<number>();
  const groups: PairGroup[] = [];
  for (const s of stories) {
    if (seen.has(s.id)) continue;
    const other =
      s.linkedId != null ? byId.get(s.linkedId) : undefined;
    // Only treat it as a pair when the link is mutual or at least the
    // target exists; a dangling linked_id is shown as unlinked below.
    if (other && other.id !== s.id) {
      seen.add(s.id);
      seen.add(other.id);
      const en = langOf(s) === "en" ? s : other;
      const bn = langOf(s) === "bn" ? s : other;
      groups.push({ key: `pair-${Math.min(s.id, other.id)}`, en, bn });
    } else {
      seen.add(s.id);
      const group: PairGroup = { key: `single-${s.id}` };
      if (langOf(s) === "en") group.en = s;
      else group.bn = s;
      groups.push(group);
    }
  }
  return groups;
}

type Filter = "all" | "linked" | "missing-bn" | "missing-en";

export default function Bilingual() {
  const [stories, setStories] = useState<OriginalStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [linkEnId, setLinkEnId] = useState("");
  const [linkBnId, setLinkBnId] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [linking, setLinking] = useState(false);
  // SEO editing (per language, per story).
  const [seoEditingId, setSeoEditingId] = useState<number | null>(null);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Paginate through the originals list so pairs are not split
      // across pages; stop at the reported total or after 20 pages.
      const all: OriginalStory[] = [];
      let page = 1;
      let total = Number.POSITIVE_INFINITY;
      while (all.length < total && page <= 20) {
        const res = await admin.adminListArticles({
          token: getToken(),
          kind: "original",
          page,
        });
        const rows = res.articles ?? [];
        if (rows.length === 0) break;
        all.push(...rows);
        total = res.total ?? all.length;
        page += 1;
      }
      setStories(all);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load stories.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => groupStories(stories), [stories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => {
      if (filter === "linked" && !(g.en && g.bn)) return false;
      if (filter === "missing-bn" && !(g.en && !g.bn)) return false;
      if (filter === "missing-en" && !(g.bn && !g.en)) return false;
      if (q) {
        const hay = [g.en, g.bn]
          .filter((s): s is OriginalStory => Boolean(s))
          .map((s) => `${s.title} ${s.slug ?? ""} ${s.section ?? ""}`)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groups, filter, search]);

  const stats = useMemo(() => {
    const linked = groups.filter((g) => g.en && g.bn).length;
    const missingBn = groups.filter((g) => g.en && !g.bn).length;
    const missingEn = groups.filter((g) => g.bn && !g.en).length;
    return { linked, missingBn, missingEn, total: groups.length };
  }, [groups]);

  const unlinkedEn = useMemo(
    () =>
      groups
        .filter((g) => g.en && !g.bn)
        .map((g) => g.en as OriginalStory),
    [groups],
  );
  const unlinkedBn = useMemo(
    () =>
      groups
        .filter((g) => g.bn && !g.en)
        .map((g) => g.bn as OriginalStory),
    [groups],
  );

  async function linkPair() {
    const enId = Number(linkEnId);
    const bnId = Number(linkBnId);
    if (!enId || !bnId) {
      setError("Pick one English story and one Bangla story to link.");
      return;
    }
    if (enId === bnId) {
      setError("A story cannot be linked to itself.");
      return;
    }
    setLinking(true);
    setError(null);
    setNotice(null);
    try {
      // Link both ways so each side's linked_id points at the other.
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: enId,
        linkedId: bnId,
      });
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: bnId,
        linkedId: enId,
      });
      setNotice("Stories linked — English and Bangla are now one pair.");
      setLinkEnId("");
      setLinkBnId("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link stories.");
    } finally {
      setLinking(false);
    }
  }

  async function unlinkPair(group: PairGroup) {
    const ids = [group.en?.id, group.bn?.id].filter(
      (id): id is number => typeof id === "number",
    );
    if (ids.length === 0) return;
    if (
      !window.confirm(
        "Unlink this pair? Both stories will become unlinked singles.",
      )
    ) {
      return;
    }
    setBusyId(ids[0] ?? null);
    setError(null);
    setNotice(null);
    try {
      for (const id of ids) {
        await admin.adminUpdateOriginal({
          token: getToken(),
          id,
          linkedId: null,
        });
      }
      setNotice("Pair unlinked.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not unlink stories.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function startSeoEdit(story: OriginalStory) {
    setSeoEditingId(story.id);
    setSeoTitle(story.seoTitle ?? "");
    setSeoDescription(story.seoDescription ?? "");
    setNotice(null);
  }

  async function saveSeo(story: OriginalStory) {
    setBusyId(story.id);
    setError(null);
    try {
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: story.id,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
      });
      setNotice(
        `SEO saved for the ${langLabel(langOf(story))} version of “${story.title}”.`,
      );
      setSeoEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save SEO.");
    } finally {
      setBusyId(null);
    }
  }

  function renderStorySide(story: OriginalStory | undefined, lang: Lang) {
    if (!story) {
      return (
        <div className="rounded border border-dashed border-[#d8d5cc] p-3 text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          No {langLabel(lang)} version yet — this story has no translation.
        </div>
      );
    }
    const editing = seoEditingId === story.id;
    const busy = busyId === story.id;
    return (
      <div className="rounded border border-[#d8d5cc] p-3 dark:border-[#38352f]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded px-2 py-0.5 text-xs font-semibold ${langBadge(lang)}`}
          >
            {langLabel(lang)}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#111111] dark:text-[#e8e6e0]">
            {story.title}
          </span>
          {story.status ? (
            <span className="rounded bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-800 dark:bg-gray-700 dark:text-gray-200">
              {story.status}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-[#6b675e] dark:text-[#a09a8e]">
          {story.slug ? `/${story.slug}` : "No slug"}
          {story.section ? ` · ${story.section}` : ""}
        </p>
        <div className="mt-2 text-xs text-[#6b675e] dark:text-[#a09a8e]">
          <p>
            <span className="font-semibold text-[#111111] dark:text-[#e8e6e0]">
              SEO title:{" "}
            </span>
            {story.seoTitle ?? "—"}
          </p>
          <p className="mt-0.5">
            <span className="font-semibold text-[#111111] dark:text-[#e8e6e0]">
              SEO description:{" "}
            </span>
            {story.seoDescription ?? "—"}
          </p>
        </div>
        {editing ? (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void saveSeo(story);
            }}
          >
            <label className={labelCls}>
              SEO title ({langLabel(lang)})
              <input
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder={story.title}
                maxLength={120}
                className={inputCls}
              />
            </label>
            <label className={labelCls}>
              SEO description ({langLabel(lang)})
              <textarea
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Short description for search results…"
                maxLength={300}
                rows={2}
                className={inputCls}
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-[#095220] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
              >
                Save SEO
              </button>
              <button
                type="button"
                onClick={() => setSeoEditingId(null)}
                className="rounded border border-[#d8d5cc] px-3 py-1.5 text-xs font-semibold dark:border-[#38352f]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => startSeoEdit(story)}
            className="mt-2 text-xs font-semibold text-[#095220] underline disabled:opacity-50 dark:text-[#2f9e5f]"
          >
            Edit SEO ({langLabel(lang)})
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          Bilingual Linking
        </h1>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          Refresh
        </button>
      </div>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        English and Bangla versions of the same story are linked by
        linked_id. Each language keeps its own SEO title and description.
      </p>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Story groups", stats.total],
          ["Linked pairs", stats.linked],
          ["Missing Bangla", stats.missingBn],
          ["Missing English", stats.missingEn],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]"
          >
            <p className="text-xs font-semibold tracking-wide text-[#6b675e] uppercase dark:text-[#a09a8e]">
              {label}
            </p>
            <p className="mt-1 text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
              {value}
            </p>
          </div>
        ))}
      </div>

      {/* Link two stories */}
      <div className="rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]">
        <h2 className="text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
          Link two stories
        </h2>
        <p className="mt-0.5 text-xs text-[#6b675e] dark:text-[#a09a8e]">
          Pick one unlinked English story and one unlinked Bangla story.
          Both sides get each other&apos;s linked_id.
        </p>
        {unlinkedEn.length === 0 || unlinkedBn.length === 0 ? (
          <p className="mt-2 text-sm text-[#6b675e] dark:text-[#a09a8e]">
            {unlinkedEn.length === 0 && unlinkedBn.length === 0
              ? "Nothing to link — every story already has its pair."
              : unlinkedEn.length === 0
                ? "No unlinked English stories to link."
                : "No unlinked Bangla stories to link."}
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className={`${labelCls} min-w-52 flex-1`}>
              English story
              <select
                value={linkEnId}
                onChange={(e) => setLinkEnId(e.target.value)}
                className={inputCls}
              >
                <option value="">Choose…</option>
                {unlinkedEn.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <span className="pb-2 text-sm font-bold text-[#6b675e] dark:text-[#a09a8e]">
              ↔
            </span>
            <label className={`${labelCls} min-w-52 flex-1`}>
              Bangla story
              <select
                value={linkBnId}
                onChange={(e) => setLinkBnId(e.target.value)}
                className={inputCls}
              >
                <option value="">Choose…</option>
                {unlinkedBn.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={linking || !linkEnId || !linkBnId}
              onClick={() => void linkPair()}
              className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
            >
              {linking ? "Linking…" : "Link pair"}
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", "All groups"],
            ["linked", "Linked pairs"],
            ["missing-bn", "Missing Bangla"],
            ["missing-en", "Missing English"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`rounded border px-3 py-1.5 text-sm font-semibold ${
              filter === value
                ? "border-[#095220] bg-[#095220] text-white"
                : "border-[#d8d5cc] dark:border-[#38352f]"
            }`}
          >
            {label}
          </button>
        ))}
        <label className="flex min-w-52 flex-1 flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Search
          <span className="flex gap-2">
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(searchInput.trim());
              }}
              placeholder="Title, slug, section…"
              className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
            />
            <button
              type="button"
              onClick={() => setSearch(searchInput.trim())}
              className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
            >
              Search
            </button>
          </span>
        </label>
      </div>

      {error && (
        <p className="rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded border border-[#095220] bg-emerald-50 px-3 py-2 text-sm text-[#095220] dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          No story groups match this filter.
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((group) => {
            const linked = Boolean(group.en && group.bn);
            const busy = busyId === (group.en?.id ?? group.bn?.id);
            return (
              <div
                key={group.key}
                className="rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${
                      linked
                        ? "bg-[#095220] text-white"
                        : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100"
                    }`}
                  >
                    {linked
                      ? "Linked pair"
                      : group.en
                        ? "Missing Bangla translation"
                        : "Missing English translation"}
                  </span>
                  {linked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void unlinkPair(group)}
                      className="text-xs font-semibold text-[#dd080c] underline disabled:opacity-50"
                    >
                      Unlink pair
                    </button>
                  )}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {renderStorySide(group.en, "en")}
                  {renderStorySide(group.bn, "bn")}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
        Showing {filtered.length} of {groups.length} story groups. SEO is
        stored per story, so the English and Bangla versions can rank with
        different titles and descriptions.
      </p>
    </div>
  );
}
