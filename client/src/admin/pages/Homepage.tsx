// Homepage control (worker C).
// adminGetHomepage / adminSaveHomepage (settings keys). Controls the
// featured story, the breaking story and the order of homepage sections.
// Story pickers list published originals + flagged RSS rows via
// adminListArticles so an editor picks real stories, never typed ids.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface HomepageSection {
  key: string;
  title: string;
  enabled: boolean;
}

export interface HomepageConfig {
  featuredArticleId?: number | null;
  breakingArticleId?: number | null;
  sections?: HomepageSection[];
  heroCount?: number;
}

interface HomepageApi {
  adminGetHomepage: (args: {
    token: string;
  }) => Promise<HomepageConfig>;
  adminSaveHomepage: (args: {
    token: string;
    featuredArticleId?: number | null;
    breakingArticleId?: number | null;
    sections?: HomepageSection[];
    heroCount?: number;
  }) => Promise<{ ok?: boolean }>;
  adminListArticles: (args: {
    token: string;
    kind?: "all" | "rss" | "original";
    status?: string;
    page?: number;
  }) => Promise<{
    articles: {
      id: number;
      kind?: string;
      title: string;
      status?: string;
      featured?: boolean;
      breaking?: boolean;
    }[];
  }>;
}

const admin = api as unknown as HomepageApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const DEFAULT_SECTIONS: HomepageSection[] = [
  { key: "top", title: "Top Stories", enabled: true },
  { key: "national", title: "National", enabled: true },
  { key: "politics", title: "Politics", enabled: true },
  { key: "world", title: "World", enabled: true },
  { key: "business", title: "Business", enabled: true },
  { key: "sports", title: "Sports", enabled: true },
  { key: "entertainment", title: "Entertainment", enabled: true },
  { key: "technology", title: "Technology", enabled: true },
  { key: "opinion", title: "Opinion", enabled: true },
  { key: "most-read", title: "Most Read", enabled: true },
];

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Homepage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [featuredId, setFeaturedId] = useState("");
  const [breakingId, setBreakingId] = useState("");
  const [sections, setSections] = useState<HomepageSection[]>(DEFAULT_SECTIONS);
  const [heroCount, setHeroCount] = useState("5");
  const [candidates, setCandidates] = useState<
    { id: number; title: string; kind?: string }[]
  >([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, list] = await Promise.all([
        admin.adminGetHomepage({ token: getToken() }),
        admin
          .adminListArticles({ token: getToken(), kind: "all", status: "published" })
          .catch(() => ({ articles: [] })),
      ]);
      setFeaturedId(
        cfg.featuredArticleId === null || cfg.featuredArticleId === undefined
          ? ""
          : String(cfg.featuredArticleId),
      );
      setBreakingId(
        cfg.breakingArticleId === null || cfg.breakingArticleId === undefined
          ? ""
          : String(cfg.breakingArticleId),
      );
      setSections(
        cfg.sections && cfg.sections.length > 0 ? cfg.sections : DEFAULT_SECTIONS,
      );
      setHeroCount(String(cfg.heroCount ?? 5));
      setCandidates(list.articles ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load homepage settings.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function moveSection(index: number, dir: -1 | 1) {
    setSections((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const a = next[index];
      const b = next[target];
      if (a === undefined || b === undefined) return prev;
      next[index] = b;
      next[target] = a;
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await admin.adminSaveHomepage({
        token: getToken(),
        featuredArticleId: featuredId === "" ? null : Number(featuredId),
        breakingArticleId: breakingId === "" ? null : Number(breakingId),
        sections,
        heroCount: Number(heroCount) || 5,
      });
      setNotice("Homepage settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save homepage.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Homepage
      </h1>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        Choose the featured and breaking stories and the order of homepage
        sections. Story pickers only list published stories.
      </p>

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

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
          <h2 className="text-sm font-bold">Hero stories</h2>
          <label className={labelCls}>
            Featured story
            <select
              value={featuredId}
              onChange={(e) => setFeaturedId(e.target.value)}
              className={`${inputCls} mt-1`}
            >
              <option value="">None (use latest)</option>
              {candidates.map((c) => (
                <option key={`f-${c.id}`} value={c.id}>
                  #{c.id} — {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Breaking story
            <select
              value={breakingId}
              onChange={(e) => setBreakingId(e.target.value)}
              className={`${inputCls} mt-1`}
            >
              <option value="">None</option>
              {candidates.map((c) => (
                <option key={`b-${c.id}`} value={c.id}>
                  #{c.id} — {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Hero stories to show
            <input
              value={heroCount}
              onChange={(e) => setHeroCount(e.target.value)}
              inputMode="numeric"
              className={`${inputCls} mt-1`}
            />
          </label>
        </div>

        <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
          <h2 className="text-sm font-bold">Section order</h2>
          <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            Top of the list shows first on the homepage. Unchecked sections
            are hidden.
          </p>
          <ul className="space-y-1">
            {sections.map((s, i) => (
              <li
                key={s.key}
                className="flex items-center gap-2 rounded bg-[#f3f1ea] px-2 py-1.5 text-sm dark:bg-[#22201c]"
              >
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((p, j) =>
                        j === i ? { ...p, enabled: e.target.checked } : p,
                      ),
                    )
                  }
                  aria-label={`Show ${s.title}`}
                />
                <span className="flex-1 font-semibold">{s.title}</span>
                <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => moveSection(i, -1)}
                  disabled={i === 0}
                  className="text-xs font-semibold text-[#095220] underline disabled:opacity-40 dark:text-[#2f9e5f]"
                >
                  ↑ Up
                </button>
                <button
                  type="button"
                  onClick={() => moveSection(i, 1)}
                  disabled={i === sections.length - 1}
                  className="text-xs font-semibold text-[#095220] underline disabled:opacity-40 dark:text-[#2f9e5f]"
                >
                  ↓ Down
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="rounded bg-[#095220] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#0a6b2a]"
      >
        {saving ? "Saving…" : "Save Homepage"}
      </button>
    </div>
  );
}
