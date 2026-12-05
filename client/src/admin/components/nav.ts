// Admin navigation — every page in client/src/admin/pages/, grouped
// for the sidebar. AdminApp renders every key registered here; a key
// with no page file yet renders an honest placeholder naming the owner.

import type { AdminStringKey } from "./lang";

export type AdminPageKey =
  | "dashboard"
  | "news-list"
  | "news-editor"
  | "workflow"
  | "assignments"
  | "scheduled"
  | "revisions"
  | "categories"
  | "tags"
  | "pages"
  | "menus"
  | "homepage"
  | "media"
  | "media-folders"
  | "bilingual"
  | "seo"
  | "analytics"
  | "comments"
  | "verified-emails"
  | "contacts"
  | "contact-replies"
  | "newsletter"
  | "subscribers"
  | "ads"
  | "ad-placements"
  | "push"
  | "users"
  | "roles"
  | "security"
  | "sessions"
  | "login-history"
  | "activity-logs"
  | "audit-logs"
  | "settings"
  | "backup"
  | "health"
  | "maintenance"
  | "traffic"
  | "notifications"
  | "help"
  | "quick-actions";

export interface NavItem {
  key: AdminPageKey;
  labelKey: AdminStringKey;
  /** Which worker owns the page (shown on placeholders). */
  owner: "B" | "C" | "D";
}

export interface NavSection {
  titleKey: AdminStringKey;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    titleKey: "overview",
    items: [{ key: "dashboard", labelKey: "dashboard", owner: "B" }],
  },
  {
    titleKey: "news",
    items: [
      { key: "news-list", labelKey: "newsList", owner: "C" },
      { key: "news-editor", labelKey: "newArticle", owner: "C" },
      { key: "workflow", labelKey: "workflow", owner: "C" },
      { key: "assignments", labelKey: "assignments", owner: "C" },
      { key: "scheduled", labelKey: "scheduled", owner: "C" },
      { key: "revisions", labelKey: "revisions", owner: "C" },
      { key: "categories", labelKey: "categories", owner: "C" },
      { key: "tags", labelKey: "tags", owner: "C" },
    ],
  },
  {
    titleKey: "content",
    items: [
      { key: "pages", labelKey: "pages", owner: "C" },
      { key: "menus", labelKey: "menus", owner: "C" },
      { key: "homepage", labelKey: "homepage", owner: "C" },
      { key: "media", labelKey: "media", owner: "C" },
      { key: "media-folders", labelKey: "mediaFolders", owner: "C" },
      { key: "bilingual", labelKey: "bilingual", owner: "C" },
      { key: "seo", labelKey: "seo", owner: "C" },
      { key: "analytics", labelKey: "analytics", owner: "C" },
      { key: "traffic", labelKey: "traffic", owner: "B" },
    ],
  },
  {
    titleKey: "readers",
    items: [
      { key: "comments", labelKey: "comments", owner: "D" },
      { key: "verified-emails", labelKey: "verifiedEmails", owner: "D" },
      { key: "contacts", labelKey: "contacts", owner: "D" },
      { key: "contact-replies", labelKey: "contactReplies", owner: "D" },
      { key: "newsletter", labelKey: "newsletter", owner: "D" },
      { key: "subscribers", labelKey: "subscribers", owner: "D" },
    ],
  },
  {
    titleKey: "adsPush",
    items: [
      { key: "ads", labelKey: "ads", owner: "D" },
      { key: "ad-placements", labelKey: "adPlacements", owner: "D" },
      { key: "push", labelKey: "push", owner: "D" },
    ],
  },
  {
    titleKey: "people",
    items: [
      { key: "users", labelKey: "users", owner: "D" },
      { key: "roles", labelKey: "roles", owner: "D" },
      { key: "security", labelKey: "security", owner: "D" },
      { key: "sessions", labelKey: "sessions", owner: "D" },
      { key: "login-history", labelKey: "loginHistory", owner: "D" },
      { key: "activity-logs", labelKey: "activityLogs", owner: "D" },
      { key: "audit-logs", labelKey: "auditLogs", owner: "D" },
    ],
  },
  {
    titleKey: "system",
    items: [
      { key: "settings", labelKey: "settings", owner: "D" },
      { key: "backup", labelKey: "backup", owner: "D" },
      { key: "health", labelKey: "health", owner: "D" },
      { key: "maintenance", labelKey: "maintenance", owner: "D" },
    ],
  },
  {
    // Sector B expansion pages (B2–B5).
    titleKey: "quickActions",
    items: [
      { key: "quick-actions", labelKey: "quickActions", owner: "B" },
      { key: "notifications", labelKey: "notifications", owner: "B" },
      { key: "help", labelKey: "help", owner: "B" },
    ],
  },
];

/**
 * Every page key registered in the nav — i.e. every page AdminApp can
 * render. Derived from NAV_SECTIONS so it cannot drift out of sync
 * when a new page is registered. (Kept as a named set because other
 * sectors check it to confirm the shell covers their pages.)
 */
export const BUILT_PAGES: ReadonlySet<AdminPageKey> = new Set(
  NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.key)),
);

export function navItemFor(key: AdminPageKey): NavItem | undefined {
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.key === key) return item;
    }
  }
  return undefined;
}
