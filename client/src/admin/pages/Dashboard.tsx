// Dashboard: overview counts, internal traffic chart by day, popular
// news, recent activities (audit logs) and quick actions.
//
// Data shape is DashboardData from ../adminApi, which matches the
// server's adminDashboard fallback (server/src/admin-actions.ts):
// counts are nested (rssArticles + originals by status), the traffic
// series is READS per day (field `reads`, mapped to the chart's
// `views` here), popular rows carry a numeric id + source, and recent
// activity rows carry userId/entity/createdAt. The chart itself is
// B2's TrafficChart (../components/TrafficChart).

import { useCallback, useEffect, useState } from "react";
import { adminApi, type DashboardData } from "../adminApi";
import type { TFn } from "../components/lang";
import type { AdminPageKey } from "../components/nav";
import { TrafficChart } from "../components/TrafficChart";
import {
  Card,
  ErrorBox,
  GhostButton,
  Spinner,
  StatCard,
} from "../components/ui";

export interface DashboardProps {
  t: TFn;
  token: string;
  onNavigate: (page: AdminPageKey) => void;
}

const QUICK_ACTIONS: {
  page: AdminPageKey;
  labelKey:
    | "newArticle"
    | "newsList"
    | "comments"
    | "newsletter"
    | "media"
    | "users"
    | "traffic";
}[] = [
  { page: "news-editor", labelKey: "newArticle" },
  { page: "news-list", labelKey: "newsList" },
  { page: "comments", labelKey: "comments" },
  { page: "newsletter", labelKey: "newsletter" },
  { page: "media", labelKey: "media" },
  { page: "users", labelKey: "users" },
  { page: "traffic", labelKey: "traffic" },
];

export default function Dashboard({ t, token, onNavigate }: DashboardProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void adminApi
      .adminDashboard({ token })
      .then(setData)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t("loadFailed"));
      })
      .finally(() => setLoading(false));
  }, [token, t]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return <Spinner label={t("loading")} />;
  }
  if (error && !data) {
    return (
      <ErrorBox message={error} onRetry={load} retryLabel={t("retry")} />
    );
  }
  if (!data) {
    return <ErrorBox message={t("loadFailed")} onRetry={load} retryLabel={t("retry")} />;
  }

  const c = data.counts;
  const totalArticles = c.rssArticles + c.originals.total;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[var(--text)]">
          {t("dashboard")}
        </h1>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            data.ga4Configured
              ? "bg-[#09522014] text-[var(--accent-2)]"
              : "bg-[var(--accent-soft)] text-[var(--dim)]"
          }`}
          title={t("internalTrafficNote")}
        >
          {data.ga4Configured ? t("ga4Configured") : t("ga4NotConfigured")}
        </span>
      </div>

      {/* Overview counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard label={t("totalArticles")} value={totalArticles} />
        <StatCard
          label={t("originalArticles")}
          value={c.originals.total}
          hint={`${c.originals.published} ${t("publishedCountHint")}`}
        />
        <StatCard label={t("rssArticles")} value={c.rssArticles} />
        <StatCard label={t("totalUsers")} value={c.users} />
        <StatCard label={t("subscribers")} value={c.subscribers} />
        <StatCard label={t("totalComments")} value={c.comments} />
        <StatCard label={t("newContacts")} value={c.contactsNew} />
        <StatCard label={t("mediaItems")} value={c.mediaItems} />
        <StatCard label={t("totalViews")} value={data.totalViews} />
      </div>

      {/* Traffic chart (internal reads per day, last 7 days) */}
      <Card title={t("trafficByDay")} subtitle={t("internalTrafficNote")}>
        <TrafficChart
          data={data.trafficByDay.map((d) => ({
            date: d.date,
            views: d.reads,
          }))}
          emptyLabel={t("noTraffic")}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Popular news */}
        <Card title={t("popularNews")}>
          {data.popular.length === 0 ? (
            <p className="py-2 text-sm text-[var(--dim)]">{t("noPopular")}</p>
          ) : (
            <ol className="divide-y divide-[var(--border)]">
              {data.popular.map((a, i) => (
                <li key={a.id} className="flex items-start gap-3 py-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#095220] text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--text)]">
                      {a.title}
                    </span>
                    <span className="text-xs text-[var(--dim)]">
                      {[a.source, formatDhaka(Date.parse(a.publishedAt))]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-[var(--accent-2)] tabular-nums">
                    {a.views.toLocaleString("en-US")} {t("views")}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {/* Recent activities */}
        <Card title={t("recentActivity")}>
          {data.recentActivity.length === 0 ? (
            <p className="py-2 text-sm text-[var(--dim)]">{t("noActivity")}</p>
          ) : (
            <ol className="divide-y divide-[var(--border)]">
              {data.recentActivity.map((a) => (
                <li key={a.id} className="py-2">
                  <p className="text-sm font-semibold text-[var(--text)]">
                    {a.action}
                  </p>
                  <p className="text-xs text-[var(--dim)]">
                    {[
                      a.userId !== null ? `#${a.userId}` : "",
                      [a.entity, a.entityId].filter(Boolean).join(" "),
                      formatDhaka(Date.parse(a.createdAt)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {/* Quick actions */}
      <Card title={t("quickActions")}>
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.map((q) => (
            <GhostButton key={q.page} onClick={() => onNavigate(q.page)}>
              {t(q.labelKey)}
            </GhostButton>
          ))}
        </div>
      </Card>
    </div>
  );
}

function formatDhaka(ms: number): string {
  if (!Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleString("en-GB", {
      timeZone: "Asia/Dhaka",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
