// SEO page (worker C).
// adminGetSeo / adminSaveSeo (original stories only) + adminSitemapStatus.
// RSS stories have no SEO editing here — their canonical pages belong to
// their publishers.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface SeoRow {
  articleId: number;
  title: string;
  slug?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  status?: string | null;
}

export interface SitemapStatus {
  url?: string | null;
  lastGeneratedAt?: string | null;
  urlCount?: number;
  ok?: boolean;
  error?: string | null;
  publishedOriginals?: number;
  originalsIncluded?: boolean;
  // H19: the live check — what the served sitemap files actually contain.
  checkedAt?: string | null;
  httpStatus?: number | null;
  liveUrlCount?: number | null;
  expectedUrlCount?: number | null;
  matchesExpected?: boolean;
  hiddenExcluded?: number | null;
  junkExcluded?: number | null;
  rssArticles?: number | null;
  files?: {
    name: string;
    url: string;
    httpStatus: number | null;
    urlCount: number | null;
    expectedUrlCount: number;
    ok: boolean;
    error: string | null;
  }[];
}

interface SiteSeo {
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImage?: string | null;
}

interface SeoApi {
  adminGetSiteSeo: (args: {
    token: string;
  }) => Promise<SiteSeo>;
  adminSaveSiteSeo: (args: {
    token: string;
    seoTitle?: string;
    seoDescription?: string;
    ogImage?: string;
  }) => Promise<{ ok?: boolean }>;
  adminGetSeo: (args: {
    token: string;
    articleId?: number;
  }) => Promise<{ rows?: SeoRow[]; seo?: SeoRow }>;
  adminSaveSeo: (args: {
    token: string;
    articleId: number;
    slug?: string;
    seoTitle?: string;
    seoDescription?: string;
  }) => Promise<{ ok?: boolean }>;
  adminSitemapStatus: (args: {
    token: string;
  }) => Promise<SitemapStatus>;
  adminListArticles: (args: {
    token: string;
    kind: "original";
    status?: string;
    search?: string;
  }) => Promise<{
    articles: { id: number; title: string; status?: string }[];
  }>;
}

const admin = api as unknown as SeoApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Seo() {
  const [rows, setRows] = useState<SeoRow[]>([]);
  const [sitemap, setSitemap] = useState<SitemapStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [slug, setSlug] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [siteSeo, setSiteSeo] = useState<SiteSeo | null>(null);
  const [siteTitle, setSiteTitle] = useState("");
  const [siteDescription, setSiteDescription] = useState("");
  const [siteOgImage, setSiteOgImage] = useState("");
  const [savingSite, setSavingSite] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [seoRes, siteRes, listRes, siteSeoRes] = await Promise.all([
        admin.adminGetSeo({ token: getToken() }).catch(() => null),
        admin.adminSitemapStatus({ token: getToken() }).catch(() => null),
        admin
          .adminListArticles({ token: getToken(), kind: "original" })
          .catch(() => ({ articles: [] })),
        admin.adminGetSiteSeo({ token: getToken() }).catch(() => null),
      ]);
      const fromSeo = seoRes?.rows ?? (seoRes?.seo ? [seoRes.seo] : []);
      if (fromSeo.length > 0) {
        setRows(fromSeo);
      } else {
        // Fall back to the originals list so every story is editable
        // for SEO even before the server returns stored SEO rows.
        setRows(
          (listRes.articles ?? []).map((a) => ({
            articleId: a.id,
            title: a.title,
            status: a.status ?? undefined,
          })),
        );
      }
      setSitemap(siteRes);
      if (siteSeoRes) {
        setSiteSeo(siteSeoRes);
        setSiteTitle(siteSeoRes.seoTitle ?? "");
        setSiteDescription(siteSeoRes.seoDescription ?? "");
        setSiteOgImage(siteSeoRes.ogImage ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load SEO data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(row: SeoRow) {
    setEditingId(row.articleId);
    setSlug(row.slug ?? "");
    setSeoTitle(row.seoTitle ?? "");
    setSeoDescription(row.seoDescription ?? "");
    setNotice(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (editingId === null) return;
    setError(null);
    try {
      await admin.adminSaveSeo({
        token: getToken(),
        articleId: editingId,
        slug: slug.trim() || undefined,
        seoTitle: seoTitle.trim() || undefined,
        seoDescription: seoDescription.trim() || undefined,
      });
      setNotice(`SEO saved for story #${editingId}.`);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save SEO.");
    }
  }

  async function saveSiteSeo(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingSite(true);
    try {
      await admin.adminSaveSiteSeo({
        token: getToken(),
        seoTitle: siteTitle.trim() || undefined,
        seoDescription: siteDescription.trim() || undefined,
        ogImage: siteOgImage.trim() || undefined,
      });
      setNotice("Site SEO defaults saved.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save site SEO.",
      );
    } finally {
      setSavingSite(false);
    }
  }

  const filtered = rows.filter((r) =>
    search.trim() === ""
      ? true
      : `${r.title} ${r.slug ?? ""} ${r.seoTitle ?? ""}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        SEO
      </h1>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        Meta titles, descriptions and slugs for original stories only. RSS
        stories link out to their publishers, so they have no on-site SEO.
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

      {/* Site-wide SEO defaults */}
      <form
        onSubmit={(e) => void saveSiteSeo(e)}
        className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]"
      >
        <h2 className="text-sm font-bold">Site SEO (front page defaults)</h2>
        <p className="mt-1 text-xs text-[#6b675e] dark:text-[#a09a8e]">
          The meta title, description and Open Graph image used for the
          front page. Leave a field empty to use the built-in default.
          These are also served publicly for the reader site.
        </p>
        <div className="mt-3 space-y-2">
          <label className={labelCls}>
            Meta title ({siteTitle.length}/120)
            <input
              value={siteTitle}
              onChange={(e) => setSiteTitle(e.target.value)}
              maxLength={120}
              className={`${inputCls} mt-1`}
              placeholder="The Bangladesh Times"
            />
          </label>
          <label className={labelCls}>
            Meta description ({siteDescription.length}/320)
            <textarea
              value={siteDescription}
              onChange={(e) => setSiteDescription(e.target.value)}
              rows={2}
              maxLength={320}
              className={`${inputCls} mt-1`}
              placeholder="Breaking news from Bangladesh and the world…"
            />
          </label>
          <label className={labelCls}>
            Open Graph image URL
            <input
              value={siteOgImage}
              onChange={(e) => setSiteOgImage(e.target.value)}
              className={`${inputCls} mt-1 font-mono`}
              placeholder="https://thebangladeshtimes.asf.run/og-image.png"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={savingSite}
          className="mt-3 rounded bg-[#095220] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {savingSite ? "Saving…" : "Save site SEO"}
        </button>
        {siteSeo && !siteSeo.seoTitle && !siteSeo.seoDescription && (
          <p className="mt-2 text-xs text-[#6b675e] dark:text-[#a09a8e]">
            No custom defaults saved yet — the built-in front-page
            title and description apply.
          </p>
        )}
      </form>

      {/* Sitemap status */}
      <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
        <h2 className="text-sm font-bold">Sitemap</h2>
        {sitemap === null ? (
          <p className="mt-1 text-sm text-[#6b675e] dark:text-[#a09a8e]">
            Sitemap status unavailable.
          </p>
        ) : (
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Live sitemap
              </dt>
              <dd className="font-semibold">
                {sitemap.error
                  ? `Error: ${sitemap.error}`
                  : sitemap.ok === false
                    ? "Not OK"
                    : "OK — fetched live"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                URLs served (live, all files)
              </dt>
              <dd className="font-semibold">
                {sitemap.liveUrlCount ?? "—"}
                {sitemap.expectedUrlCount !== undefined &&
                sitemap.expectedUrlCount !== null &&
                sitemap.liveUrlCount !== null &&
                sitemap.liveUrlCount !== sitemap.expectedUrlCount
                  ? ` — expected ${sitemap.expectedUrlCount}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Count matches database
              </dt>
              <dd className="font-semibold">
                {sitemap.liveUrlCount === null
                  ? "Not checked"
                  : sitemap.matchesExpected
                    ? "Yes"
                    : "No — see files below"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                URLs in sitemap
              </dt>
              <dd className="font-semibold">{sitemap.urlCount ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Last feed refresh
              </dt>
              <dd className="font-semibold">
                {sitemap.lastGeneratedAt
                  ? new Date(sitemap.lastGeneratedAt).toLocaleString()
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Checked at
              </dt>
              <dd className="font-semibold">
                {sitemap.checkedAt
                  ? new Date(sitemap.checkedAt).toLocaleString()
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Original articles in sitemap
              </dt>
              <dd className="font-semibold">
                {sitemap.publishedOriginals ?? "—"}
                {sitemap.originalsIncluded
                  ? " (included)"
                  : " (not included)"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Hidden / archived excluded
              </dt>
              <dd className="font-semibold">
                {sitemap.hiddenExcluded ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Junk excluded
              </dt>
              <dd className="font-semibold">
                {sitemap.junkExcluded ?? "—"}
              </dd>
            </div>
          </dl>
        )}
        {sitemap && sitemap.files && sitemap.files.length > 0 && (
          <table className="mt-3 w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#d8d5cc] text-xs uppercase tracking-wide text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
                <th className="py-2 pr-3">File</th>
                <th className="py-2 pr-3">Live URLs</th>
                <th className="py-2 pr-3">Expected</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {sitemap.files.map((f) => (
                <tr
                  key={f.name}
                  className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                >
                  <td className="py-2 pr-3 font-mono text-xs">{f.name}</td>
                  <td className="py-2 pr-3 font-semibold">
                    {f.urlCount ?? "—"}
                  </td>
                  <td className="py-2 pr-3">{f.expectedUrlCount}</td>
                  <td className="py-2 text-xs">
                    {f.ok && f.urlCount === f.expectedUrlCount ? (
                      <span className="font-bold text-[#095220] dark:text-[#2f9e5f]">
                        OK
                      </span>
                    ) : (
                      <span className="font-bold text-[#dd080c]">
                        {f.error ?? "Count mismatch"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {sitemap && sitemap.liveUrlCount !== null && sitemap.liveUrlCount !== undefined && !sitemap.matchesExpected && (
          <p className="mt-2 text-xs font-semibold text-[#b45309] dark:text-[#f0b429]">
            The live sitemap serves {sitemap.liveUrlCount} URLs but the
            database says it should contain {sitemap.expectedUrlCount}.
            The difference is usually a feed refresh still in flight or
            stories hidden/archived since the last check — reload this
            page after the next refresh to re-check.
          </p>
        )}
        {sitemap?.url && (
          <a
            href={sitemap.url}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
          >
            View sitemap ↗
          </a>
        )}
      </div>

      {/* Per-story SEO */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search original stories…"
          className="min-w-60 flex-1 rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
        />
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-[#d8d5cc] px-3 py-2 text-sm font-semibold dark:border-[#38352f]"
        >
          Refresh
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          No original stories found.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]">
          <table className="w-full min-w-160 text-left text-sm">
            <thead className="border-b border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]">
              <tr>
                <th className="px-3 py-2">Story</th>
                <th className="px-3 py-2">Slug</th>
                <th className="px-3 py-2">Meta title</th>
                <th className="px-3 py-2">Meta description</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr
                  key={row.articleId}
                  className="border-b border-[#d8d5cc] align-top last:border-0 dark:border-[#38352f]"
                >
                  <td className="max-w-70 px-3 py-2">
                    <span className="block truncate font-semibold">
                      {row.title}
                    </span>
                    <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                      #{row.articleId}
                      {row.status ? ` · ${row.status}` : ""}
                    </span>
                  </td>
                  {editingId === row.articleId ? (
                    <td colSpan={3} className="px-3 py-2">
                      <form
                        onSubmit={(e) => void save(e)}
                        className="space-y-2"
                      >
                        <label className={labelCls}>
                          Slug
                          <input
                            value={slug}
                            onChange={(e) => setSlug(e.target.value)}
                            className={`${inputCls} mt-1 font-mono`}
                          />
                        </label>
                        <label className={labelCls}>
                          Meta title
                          <input
                            value={seoTitle}
                            onChange={(e) => setSeoTitle(e.target.value)}
                            className={`${inputCls} mt-1`}
                            placeholder="Defaults to the headline"
                          />
                        </label>
                        <label className={labelCls}>
                          Meta description ({seoDescription.length}/160)
                          <textarea
                            value={seoDescription}
                            onChange={(e) => setSeoDescription(e.target.value)}
                            rows={2}
                            maxLength={160}
                            className={`${inputCls} mt-1`}
                          />
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="rounded bg-[#095220] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Save SEO
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-[#d8d5cc] px-3 py-1.5 text-xs font-semibold dark:border-[#38352f]"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2 font-mono text-xs">
                        {row.slug ?? "—"}
                      </td>
                      <td className="max-w-50 px-3 py-2 text-xs">
                        {row.seoTitle ?? "—"}
                      </td>
                      <td className="max-w-70 px-3 py-2 text-xs">
                        {row.seoDescription ?? "—"}
                      </td>
                    </>
                  )}
                  <td className="px-3 py-2 whitespace-nowrap">
                    {editingId !== row.articleId && (
                      <button
                        type="button"
                        onClick={() => startEdit(row)}
                        className="text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                      >
                        Edit SEO
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
