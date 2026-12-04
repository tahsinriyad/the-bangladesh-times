// Traffic (worker B2, Sector B — traffic).
// Daily / weekly / monthly articles-read counts from the portal's own
// internal read counts (adminAnalytics, falling back to adminDashboard's
// trafficByDay), plus top-sections and top-sources tables and an honest
// GA4 slot. The by-day series counts DISTINCT articles whose last read
// fell on that day (read_history keeps one row per article), so it is
// labelled "articles read", never "visitor views" or "visits" — total
// views are only the articles.views sums. Traffic here is internal
// counts only, never third-party analytics, and nothing is faked when
// the backend has not returned a value yet.
//
// BACKEND STATUS (2026-12-05): worker A's server/src/admin-actions.ts
// does not exist yet, so adminAnalytics / adminDashboard are
// spec-derived stubs (names and fields from ADMIN-PLAN.md). The page
// calls adminAnalytics first and falls back to adminDashboard when it
// is missing; when worker A's zod schemas land, reconcile the response
// shapes here. No passwords or tokens are logged.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { Card, ErrorBox, Spinner, StatCard } from "../components/ui";
import { TrafficChart, type TrafficPoint } from "../components/TrafficChart";

/* ------------------------------ API shapes ------------------------------ */
/* Spec-derived stubs — see the header note. */

interface DayViews {
  date: string;
  views: number;
}

interface SectionViews {
  section: string;
  views: number;
}

interface SourceViews {
  source: string;
  views: number;
}

interface AnalyticsResponse {
  byDay?: DayViews[];
  trafficByDay?: DayViews[];
  topSections?: SectionViews[];
  sections?: SectionViews[];
  topSources?: SourceViews[];
  sources?: SourceViews[];
  ga4Configured?: boolean;
  ga4MeasurementId?: string | null;
  totalViews?: number;
}

interface DashboardResponse {
  trafficByDay?: DayViews[];
  popular?: {
    id: string;
    title: string;
    views: number;
    section?: string;
  }[];
  ga4Configured?: boolean;
}

interface TrafficApi {
  adminAnalytics: (args: { token: string }) => Promise<AnalyticsResponse>;
  adminDashboard: (args: { token: string }) => Promise<DashboardResponse>;
}

const admin = api as unknown as TrafficApi;

function getToken(): string {
  try {
    return localStorage.getItem("tbt-admin-token") ?? "";
  } catch {
    return "";
  }
}

type Granularity = "daily" | "weekly" | "monthly";
type ChartVariant = "line" | "bars";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function parseDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function isoDay(d: Date): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

function mondayOf(d: Date): Date {
  const day = d.getDay(); // 0 = Sunday
  const diff = (day + 6) % 7; // days since Monday
  const m = new Date(d);
  m.setDate(d.getDate() - diff);
  return m;
}

/** Bucket a daily series into daily / weekly (Mon-start) / monthly rows. */
function bucketize(days: DayViews[], granularity: Granularity): TrafficPoint[] {
  const sorted = [...days].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (granularity === "daily") {
    return sorted.map((d) => ({ date: d.date, views: d.views }));
  }
  const buckets = new Map<string, { label: string; views: number }>();
  for (const d of sorted) {
    const parsed = parseDay(d.date);
    if (!parsed) continue;
    if (granularity === "weekly") {
      const monday = mondayOf(parsed);
      const key = isoDay(monday);
      const cur = buckets.get(key);
      buckets.set(key, {
        label: `w/c ${key}`,
        views: (cur?.views ?? 0) + d.views,
      });
    } else {
      const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
      const monthName = MONTHS[parsed.getMonth()] ?? "";
      const cur = buckets.get(key);
      buckets.set(key, {
        label: `${monthName} ${parsed.getFullYear()}`,
        views: (cur?.views ?? 0) + d.views,
      });
    }
  }
  return [...buckets.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([, b]) => ({ date: b.label, views: b.views }));
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

const GRANULARITY_LABELS: Record<Granularity, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

export default function Traffic() {
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [variant, setVariant] = useState<ChartVariant>("line");
  const [days, setDays] = useState<DayViews[]>([]);
  const [sections, setSections] = useState<SectionViews[]>([]);
  const [sources, setSources] = useState<SourceViews[] | null>(null);
  const [ga4Configured, setGa4Configured] = useState(false);
  const [ga4MeasurementId, setGa4MeasurementId] = useState<string | null>(null);
  const [analyticsMissing, setAnalyticsMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAnalyticsMissing(false);
    const token = getToken();
    if (!token) {
      setError("You are not signed in. Sign in again to view traffic.");
      setLoading(false);
      return;
    }
    try {
      const res = await admin.adminAnalytics({ token });
      const byDay = res.byDay ?? res.trafficByDay ?? [];
      setDays(byDay);
      setSections(res.topSections ?? res.sections ?? []);
      setSources(res.topSources ?? res.sources ?? null);
      setGa4Configured(res.ga4Configured ?? false);
      setGa4MeasurementId(res.ga4MeasurementId ?? null);
    } catch (analyticsErr) {
      // adminAnalytics is not live yet (worker A's backend is in flight):
      // fall back to the dashboard's internal traffic series instead of
      // showing nothing. Top sources stay honestly unavailable.
      setAnalyticsMissing(true);
      try {
        const dash = await admin.adminDashboard({ token });
        setDays(dash.trafficByDay ?? []);
        setGa4Configured(dash.ga4Configured ?? false);
        setGa4MeasurementId(null);
        const fromPopular = new Map<string, number>();
        for (const p of dash.popular ?? []) {
          const section = p.section ?? "Uncategorised";
          fromPopular.set(section, (fromPopular.get(section) ?? 0) + p.views);
        }
        setSections(
          [...fromPopular.entries()]
            .map(([section, views]) => ({ section, views }))
            .sort((a, b) => b.views - a.views),
        );
        setSources(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Could not load traffic (${analyticsErr instanceof Error ? analyticsErr.message : "analytics unavailable"}).`,
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const points = useMemo(
    () => bucketize(days, granularity),
    [days, granularity],
  );

  const stats = useMemo(() => {
    const total = points.reduce((s, p) => s + p.views, 0);
    const peak = points.reduce<TrafficPoint | null>(
      (best, p) => (!best || p.views > best.views ? p : best),
      null,
    );
    return {
      total,
      average: points.length > 0 ? Math.round(total / points.length) : 0,
      peak,
      buckets: points.length,
    };
  }, [points]);

  const topSection = useMemo(
    () =>
      sections.reduce<SectionViews | null>(
        (best, s) => (!best || s.views > best.views ? s : best),
        null,
      ),
    [sections],
  );

  const maxSectionViews = Math.max(...sections.map((s) => s.views), 1);
  const maxSourceViews = Math.max(...(sources ?? []).map((s) => s.views), 1);

  const granularityHint =
    granularity === "daily"
      ? "One point per day."
      : granularity === "weekly"
        ? "Days grouped into Monday-start weeks."
        : "Days grouped by calendar month.";
  const coverageHint =
    days.length > 0
      ? `Showing ${days.length} day${days.length === 1 ? "" : "s"} of internal read counts.`
      : "No daily read counts returned yet.";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--text)]">Traffic</h1>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            Internal read counts from this site only — article views recorded
            on the portal itself. No third-party analytics is running.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--accent-2)] hover:text-[var(--accent-2)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh
        </button>
      </header>

      {loading ? (
        <Spinner label="Loading traffic…" />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => void load()} />
      ) : (
        <>
          {analyticsMissing ? (
            <div
              role="status"
              className="rounded-xl border border-[#09522055] bg-[#eef7f1] px-4 py-3 text-sm text-[#0a4d1f] dark:bg-[#12261a] dark:text-[#a9e5c2]"
            >
              The detailed analytics action is not live yet, so this page is
              showing the dashboard&apos;s internal traffic series. Top
              sources will appear once adminAnalytics lands.
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={`Articles read (${GRANULARITY_LABELS[granularity].toLowerCase()})`}
              value={stats.total}
              hint={`${stats.buckets} ${granularity === "daily" ? "days" : granularity === "weekly" ? "weeks" : "months"} · ${coverageHint}`}
            />
            <StatCard
              label={`Average per ${granularity === "daily" ? "day" : granularity === "weekly" ? "week" : "month"}`}
              value={stats.average}
              hint="Across the buckets shown."
            />
            <StatCard
              label="Peak"
              value={stats.peak ? formatNumber(stats.peak.views) : "—"}
              hint={stats.peak ? `On ${stats.peak.date}` : "No data yet."}
            />
            <StatCard
              label="Top section"
              value={topSection ? topSection.section : "—"}
              hint={
                topSection
                  ? `${formatNumber(topSection.views)} views`
                  : "No section data yet."
              }
            />
          </div>

          <Card
            title="Articles read"
            subtitle={`${GRANULARITY_LABELS[granularity]} articles read · ${granularityHint} ${coverageHint}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Granularity"
                  className="flex overflow-hidden rounded-lg border border-[var(--border)]"
                >
                  {(Object.keys(GRANULARITY_LABELS) as Granularity[]).map(
                    (g) => (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={granularity === g}
                        onClick={() => setGranularity(g)}
                        className={`px-3 py-1.5 text-xs font-bold transition ${
                          granularity === g
                            ? "bg-[#095220] text-white"
                            : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--bg)]"
                        }`}
                      >
                        {GRANULARITY_LABELS[g]}
                      </button>
                    ),
                  )}
                </div>
                <div
                  role="group"
                  aria-label="Chart type"
                  className="flex overflow-hidden rounded-lg border border-[var(--border)]"
                >
                  {(["line", "bars"] as ChartVariant[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={variant === v}
                      onClick={() => setVariant(v)}
                      className={`px-3 py-1.5 text-xs font-bold capitalize transition ${
                        variant === v
                          ? "bg-[#095220] text-white"
                          : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--bg)]"
                      }`}
                    >
                      {v === "line" ? "Line" : "Bars"}
                    </button>
                  ))}
                </div>
              </div>
            }
          >
            <TrafficChart
              data={points}
              variant={variant}
              emptyLabel="No reads recorded yet — traffic will appear here once readers open stories."
              ariaLabel={`${GRANULARITY_LABELS[granularity]} articles read chart`}
            />
            <p className="mt-2 text-xs text-[var(--dim)]">
              Counts distinct articles whose last read fell on that day
              (read history keeps one row per article) — not total views
              or visits. Total article views are the separate
              &ldquo;Total views&rdquo; figure in Analytics.
            </p>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card
              title="Top sections"
              subtitle="Sections ranked by internal article views."
            >
              {sections.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--dim)]">
                  No section data yet.
                </p>
              ) : (
                <ol className="space-y-2.5">
                  {sections.slice(0, 10).map((s, i) => (
                    <li key={s.section} className="flex items-center gap-3">
                      <span className="w-5 shrink-0 text-right text-xs font-bold text-[var(--dim)] tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text)]">
                        {s.section}
                      </span>
                      <span className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-[var(--bg)] sm:w-32">
                        <span
                          className="block h-full rounded-full bg-[#095220]"
                          style={{
                            width: `${Math.max(2, (s.views / maxSectionViews) * 100)}%`,
                          }}
                        />
                      </span>
                      <span className="w-16 shrink-0 text-right text-sm font-bold text-[var(--text)] tabular-nums">
                        {formatNumber(s.views)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card
              title="Top sources"
              subtitle="News publishers ranked by internal article views — not visitor referrers."
            >
              {sources === null ? (
                <p className="py-4 text-center text-sm text-[var(--dim)]">
                  Not available yet — the detailed analytics action has not
                  returned source data. Referrer / visitor-origin data is not
                  collected by this site.
                </p>
              ) : sources.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--dim)]">
                  No source data yet.
                </p>
              ) : (
                <ol className="space-y-2.5">
                  {sources.slice(0, 10).map((s, i) => (
                    <li key={s.source} className="flex items-center gap-3">
                      <span className="w-5 shrink-0 text-right text-xs font-bold text-[var(--dim)] tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text)]">
                        {s.source}
                      </span>
                      <span className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-[var(--bg)] sm:w-32">
                        <span
                          className="block h-full rounded-full bg-[#095220]"
                          style={{
                            width: `${Math.max(2, (s.views / maxSourceViews) * 100)}%`,
                          }}
                        />
                      </span>
                      <span className="w-16 shrink-0 text-right text-sm font-bold text-[var(--text)] tabular-nums">
                        {formatNumber(s.views)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>

          <Card
            title="Google Analytics (GA4)"
            subtitle="Third-party analytics slot — separate from the internal counts above."
          >
            {ga4Configured ? (
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-block h-3 w-3 shrink-0 rounded-full bg-[#095220]"
                />
                <div>
                  <p className="text-sm font-bold text-[var(--text)]">
                    Configured
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--dim)]">
                    {ga4MeasurementId
                      ? `Measurement ID ${ga4MeasurementId} — GA4 reports live in the Google Analytics dashboard, not here.`
                      : "A GA4 measurement ID is set in Settings — GA4 reports live in the Google Analytics dashboard, not here."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-block h-3 w-3 shrink-0 rounded-full bg-[#dd080c]"
                />
                <div>
                  <p className="text-sm font-bold text-[var(--text)]">
                    Not configured
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--dim)]">
                    No GA4 measurement ID is set yet, so no Google Analytics
                    data is collected and this slot is empty on purpose. Add
                    the measurement ID in Settings to enable it; until then
                    the internal read counts above are the only traffic data.
                  </p>
                </div>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
