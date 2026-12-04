// Analytics (worker C).
// adminAnalytics: internal views, top stories, top sources, traffic by
// day — all from the site's own counters. The GA4 slot shows
// "not configured" until a Measurement ID is saved in Settings
// (ga4Configured from the server); nothing is faked from GA4.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface AnalyticsTopRow {
  id?: number;
  title?: string;
  name?: string;
  source?: string;
  views: number;
}

export interface AnalyticsDayRow {
  date: string;
  views: number;
}

export interface AnalyticsData {
  totalViews?: number;
  viewsToday?: number;
  topStories?: AnalyticsTopRow[];
  topSources?: AnalyticsTopRow[];
  trafficByDay?: AnalyticsDayRow[];
  ga4Configured?: boolean;
  ga4MeasurementId?: string | null;
}

interface AnalyticsApi {
  adminAnalytics: (args: {
    token: string;
    days?: number;
  }) => Promise<AnalyticsData>;
}

const admin = api as unknown as AnalyticsApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

export default function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminAnalytics({ token: getToken(), days });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load analytics.",
      );
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxDayViews = Math.max(
    1,
    ...(data?.trafficByDay ?? []).map((d) => d.views),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          Analytics
        </h1>
        <label className="flex items-center gap-2 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Range
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>
      </div>

      {error && (
        <p className="rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </p>
      )}

      {loading || !data ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
          {loading ? "Loading…" : "No analytics data."}
        </p>
      ) : (
        <>
          {/* Summary */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <p className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Total views (internal count)
              </p>
              <p className="text-3xl font-bold text-[#095220] dark:text-[#2f9e5f]">
                {(data.totalViews ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <p className="text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                Articles read today (distinct articles)
              </p>
              <p className="text-3xl font-bold text-[#095220] dark:text-[#2f9e5f]">
                {(data.viewsToday ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Distinct articles whose last read was today — not total
                views.
              </p>
            </div>
          </div>

          {/* GA4 slot — honest not-configured state */}
          <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold">Google Analytics (GA4)</h2>
            {data.ga4Configured ? (
              <p className="mt-1 text-sm">
                GA4 is configured
                {data.ga4MeasurementId
                  ? ` (Measurement ID ${data.ga4MeasurementId})`
                  : ""}
                . GA4 figures are viewed in the Google Analytics dashboard —
                this panel only shows the site&apos;s own internal counts.
              </p>
            ) : (
              <p className="mt-1 text-sm text-[#6b675e] dark:text-[#a09a8e]">
                GA4 not configured — save a Measurement ID in Settings to
                enable Google Analytics. Until then, only internal view
                counts below are available.
              </p>
            )}
          </div>

          {/* Articles read by day — distinct articles, not views */}
          <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold">Articles read by day</h2>
            <p className="mt-1 text-xs text-[#6b675e] dark:text-[#a09a8e]">
              Distinct articles whose last read fell on that day (read
              history keeps one row per article) — not total views or
              visits.
            </p>
            {(data.trafficByDay ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-[#6b675e] dark:text-[#a09a8e]">
                No daily traffic recorded in this range.
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {(data.trafficByDay ?? []).map((d) => (
                  <li key={d.date} className="flex items-center gap-2 text-xs">
                    <span className="w-24 shrink-0 font-mono">{d.date}</span>
                    <span
                      className="h-4 rounded bg-[#095220]"
                      style={{
                        width: `${Math.max(1, (d.views / maxDayViews) * 100)}%`,
                      }}
                    />
                    <span className="font-semibold">
                      {d.views.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Top stories */}
            <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <h2 className="text-sm font-bold">Top stories</h2>
              {(data.topStories ?? []).length === 0 ? (
                <p className="mt-2 text-sm text-[#6b675e] dark:text-[#a09a8e]">
                  No story views recorded yet.
                </p>
              ) : (
                <ol className="mt-2 space-y-2 text-sm">
                  {(data.topStories ?? []).map((row, i) => (
                    <li key={row.id ?? i} className="flex justify-between gap-2">
                      <span className="min-w-0">
                        <span className="font-bold text-[#095220] dark:text-[#2f9e5f]">
                          {i + 1}.{" "}
                        </span>
                        <span className="truncate">
                          {row.title ?? row.name ?? `Story #${row.id ?? "?"}`}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold">
                        {row.views.toLocaleString()} views
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Top sources */}
            <div className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <h2 className="text-sm font-bold">Top sources</h2>
              {(data.topSources ?? []).length === 0 ? (
                <p className="mt-2 text-sm text-[#6b675e] dark:text-[#a09a8e]">
                  No source views recorded yet.
                </p>
              ) : (
                <ol className="mt-2 space-y-2 text-sm">
                  {(data.topSources ?? []).map((row, i) => (
                    <li key={row.name ?? i} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate">
                        <span className="font-bold text-[#095220] dark:text-[#2f9e5f]">
                          {i + 1}.{" "}
                        </span>
                        {row.name ?? row.source ?? "Unknown"}
                      </span>
                      <span className="shrink-0 font-semibold">
                        {row.views.toLocaleString()} views
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>

          <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            All figures are internal counts from the site&apos;s own article
            views and read history — not Google Analytics.
          </p>
        </>
      )}
    </div>
  );
}
