// Admin interface strings — full Bangla + English table (worker B3).
//
// Worker B already owns the base table in `./components/lang.ts`
// (nav labels, login / setup / TOTP / forgot-password, dashboard).
// This file EXTENDS it — it does not duplicate those keys — with every
// remaining string the whole admin panel needs: common buttons and
// statuses, the Notification Centre, and the page strings for every
// section (news editor, revisions, categories, tags, pages, menus,
// homepage, media, SEO, analytics, users, roles, sessions, login
// history, comments, contacts, newsletter, ads, push, settings,
// backup, health, audit / activity logs).
//
// Bangla is the default language, per ADMIN-PLAN.md. Both languages
// must define every key: `ExtraAdminStrings` is a Record over the
// union, so the compiler enforces completeness.
//
// Usage:
//   import { t, tf } from "../i18n-admin";
//   t("notifMarkAllRead", lang)            // "সব পড়া হয়েছে চিহ্নিত করুন"
//   tf("notifBriefingSent", lang, { count: 12 })

import {
  ADMIN_LANG_KEY,
  ADMIN_STRINGS,
  readAdminLang,
  saveAdminLang,
  translate,
} from "./components/lang";
import type {
  AdminLang,
  AdminStringKey,
  AdminStrings,
} from "./components/lang";

export type { AdminLang, AdminStringKey, AdminStrings };
export { ADMIN_LANG_KEY, readAdminLang, saveAdminLang, translate };
export { ADMIN_STRINGS };

/** Keys added here (everything NOT already in `./components/lang`). */
export type ExtraAdminStringKey =
  // Common buttons / labels
  | "save"
  | "cancel"
  | "delete"
  | "edit"
  | "create"
  | "add"
  | "search"
  | "filter"
  | "actions"
  | "confirm"
  | "yes"
  | "no"
  | "back"
  | "next"
  | "previous"
  | "pageLabel"
  | "refresh"
  | "close"
  | "open"
  | "view"
  | "download"
  | "upload"
  | "remove"
  | "update"
  | "all"
  | "statusLabel"
  | "dateLabel"
  | "nameLabel"
  | "titleLabel"
  | "descriptionLabel"
  | "authorLabel"
  | "sectionLabel"
  | "contentLanguage"
  | "createdLabel"
  | "updatedLabel"
  | "confirmDelete"
  | "saved"
  | "saveFailed"
  | "deleteFailed"
  | "deleted"
  | "required"
  | "optional"
  | "emptyState"
  // Statuses
  | "statusDraft"
  | "statusPending"
  | "statusApproved"
  | "statusPublished"
  | "statusScheduled"
  | "statusArchived"
  | "statusTrashed"
  | "statusVisible"
  | "statusHidden"
  | "statusDeleted"
  | "statusNew"
  | "statusReplied"
  | "statusActive"
  | "statusInactive"
  | "statusSuspended"
  | "statusSent"
  | "statusFailed"
  | "statusOk"
  | "statusNotConfigured"
  // Notification Centre
  | "notifSubtitle"
  | "notifMarkAllRead"
  | "notifUnreadOnly"
  | "notifShowAll"
  | "notifEmpty"
  | "notifNoUnread"
  | "notifApproval"
  | "notifCommentNew"
  | "notifContactNew"
  | "notifFeedFailed"
  | "notifBriefingSent"
  | "notifBriefingNotSent"
  | "notifBriefingNone"
  | "notifGoTo"
  | "notifLoadPartial"
  | "notifUnreadCount"
  | "notifAllCaughtUp"
  | "notifJustNow"
  | "notifMinutesAgo"
  | "notifHoursAgo"
  | "notifDaysAgo"
  | "notifFeedErrorDetail"
  | "notifNeverSucceeded"
  | "notifOnStory"
  | "notifFrom"
  // News editor
  | "editorTitle"
  | "editorNewTitle"
  | "editorEditTitle"
  | "editorHeadline"
  | "editorSummary"
  | "editorBody"
  | "editorSection"
  | "editorLanguage"
  | "editorLinkedArticle"
  | "editorPublish"
  | "editorSaveDraft"
  | "editorSubmitReview"
  | "editorSchedule"
  | "editorScheduleAt"
  | "editorFeatured"
  | "editorBreaking"
  | "editorSaveSuccess"
  | "editorSaveFailed"
  | "editorRequired"
  | "editorDeleteConfirm"
  | "editorRestore"
  | "editorViewLive"
  // Revisions
  | "revTitle"
  | "revSubtitle"
  | "revNoRevisions"
  | "revVersion"
  | "revChangedBy"
  | "revRestore"
  | "revRestored"
  | "revCurrent"
  // Categories
  | "catTitle"
  | "catSubtitle"
  | "catName"
  | "catSlug"
  | "catAdd"
  | "catEdit"
  | "catDelete"
  | "catDeleteConfirm"
  | "catNoCategories"
  | "catSaved"
  | "catSaveFailed"
  // Tags
  | "tagTitle"
  | "tagSubtitle"
  | "tagName"
  | "tagAdd"
  | "tagDelete"
  | "tagDeleteConfirm"
  | "tagNoTags"
  | "tagSaved"
  // Pages
  | "pageTitle"
  | "pageSubtitle"
  | "pageSlug"
  | "pageContent"
  | "pageAdd"
  | "pageEdit"
  | "pageDelete"
  | "pageDeleteConfirm"
  | "pageNoPages"
  | "pageSaved"
  | "pagePublished"
  | "pageDraft"
  // Menus
  | "menuTitle"
  | "menuSubtitle"
  | "menuName"
  | "menuItems"
  | "menuAdd"
  | "menuSave"
  | "menuSaved"
  | "menuNoMenus"
  | "menuItemLabel"
  | "menuItemUrl"
  | "menuAddItem"
  | "menuRemoveItem"
  // Homepage
  | "homeTitle"
  | "homeSubtitle"
  | "homeTopStories"
  | "homeFeatured"
  | "homeSave"
  | "homeSaved"
  | "homeSections"
  // Media
  | "mediaTitle"
  | "mediaSubtitle"
  | "mediaUpload"
  | "mediaUrl"
  | "mediaAddUrl"
  | "mediaDelete"
  | "mediaDeleteConfirm"
  | "mediaNoItems"
  | "mediaUploadFailed"
  | "mediaFileTooLarge"
  | "mediaR2NotConfigured"
  | "mediaUploaded"
  | "mediaCopyUrl"
  | "mediaSize"
  | "mediaType"
  // SEO
  | "seoTitle"
  | "seoSubtitle"
  | "seoMetaTitle"
  | "seoMetaDescription"
  | "seoKeywords"
  | "seoSave"
  | "seoSaved"
  | "seoSitemap"
  | "seoSitemapOk"
  | "seoSitemapIssue"
  // Analytics
  | "analyticsTitle"
  | "analyticsSubtitle"
  | "analyticsViews"
  | "analyticsTopStories"
  | "analyticsSources"
  | "analyticsNoData"
  | "analyticsGa4Note"
  // Users
  | "userTitle"
  | "userSubtitle"
  | "userAdd"
  | "userEdit"
  | "userSuspend"
  | "userUnsuspend"
  | "userSuspendConfirm"
  | "userRole"
  | "userEmail"
  | "userNoUsers"
  | "userSaved"
  | "userCreated"
  | "userSuspended"
  | "userActive"
  // Roles
  | "roleTitle"
  | "roleSubtitle"
  | "roleName"
  | "rolePermissions"
  | "roleSave"
  | "roleSaved"
  | "roleNoRoles"
  | "roleSuperAdmin"
  | "roleAdmin"
  | "roleEditor"
  | "roleReporter"
  | "roleModerator"
  // Sessions
  | "sessionTitle"
  | "sessionSubtitle"
  | "sessionCurrent"
  | "sessionRevoke"
  | "sessionRevoked"
  | "sessionDevice"
  | "sessionLastSeen"
  | "sessionNoSessions"
  | "sessionRevokeConfirm"
  // Login history
  | "loginHistTitle"
  | "loginHistSubtitle"
  | "loginHistNoEntries"
  | "loginHistSuccess"
  | "loginHistFailed"
  | "loginHistIp"
  | "loginHistDevice"
  // Comments
  | "commentTitle"
  | "commentSubtitle"
  | "commentApprove"
  | "commentHide"
  | "commentDelete"
  | "commentDeleteConfirm"
  | "commentApproved"
  | "commentHidden"
  | "commentDeleted"
  | "commentNoComments"
  | "commentOnStory"
  | "commentBy"
  // Contacts
  | "contactTitle"
  | "contactSubtitle"
  | "contactReply"
  | "contactSendReply"
  | "contactReplySent"
  | "contactReplyStoredOnly"
  | "contactNoMessages"
  | "contactSubject"
  | "contactMessage"
  | "contactFrom"
  | "contactReplied"
  // Newsletter
  | "letterTitle"
  | "letterSubtitle"
  | "letterSubscribers"
  | "letterAddSubscriber"
  | "letterRemoveSubscriber"
  | "letterRemoveConfirm"
  | "letterSendNow"
  | "letterSendConfirm"
  | "letterSent"
  | "letterNotSent"
  | "letterNoSubscribers"
  | "letterNoSubscribersYet"
  | "letterAdd"
  | "letterEmail"
  | "letterTopics"
  // Ads
  | "adTitle"
  | "adSubtitle"
  | "adAdd"
  | "adEdit"
  | "adDelete"
  | "adDeleteConfirm"
  | "adNoAds"
  | "adSaved"
  | "adPosition"
  | "adActive"
  | "adPaused"
  | "adStats"
  | "adImpressions"
  | "adClicks"
  // Push
  | "pushTitle"
  | "pushSubtitle"
  | "pushCompose"
  | "pushSend"
  | "pushSent"
  | "pushNotConfigured"
  | "pushNoPushes"
  | "pushMessage"
  | "pushSave"
  | "pushSaved"
  | "pushSendConfirm"
  | "pushNeedsVapid"
  // Settings
  | "settingsGeneral"
  | "settingsSiteName"
  | "settingsLogo"
  | "settingsFavicon"
  | "settingsSocial"
  | "settingsContact"
  | "settingsGa4"
  | "settingsMaintenance"
  | "settingsMaintenanceOn"
  | "settingsMaintenanceOff"
  | "settingsSave"
  | "settingsSaved"
  | "settingsContactEmail"
  | "settingsContactPhone"
  | "settingsAddress"
  // Backup
  | "backupTitle"
  | "backupSubtitle"
  | "backupDownload"
  | "backupRestore"
  | "backupRestoreConfirm"
  | "backupDownloaded"
  | "backupRestored"
  | "backupFailed"
  | "backupChooseFile"
  | "backupIncludesNote"
  // Health
  | "healthTitle"
  | "healthSubtitle"
  | "healthDb"
  | "healthFeeds"
  | "healthEmail"
  | "healthStorage"
  | "healthOk"
  | "healthIssue"
  | "healthChecking"
  | "healthLastChecked"
  // Audit logs
  | "auditTitle"
  | "auditSubtitle"
  | "auditNoLogs"
  | "auditAction"
  | "auditActor"
  | "auditDetails"
  // Activity logs
  | "activityTitle"
  | "activitySubtitle"
  | "activityNoLogs"
  | "activityFilterAttacks"
  | "activityAttack"
  | "activityNormal";

/** Every key the full admin table understands (base + extra). */
export type AdminStringKeyFull = AdminStringKey | ExtraAdminStringKey;

export type ExtraAdminStrings = Record<ExtraAdminStringKey, string>;
export type AdminStringsFull = Record<AdminStringKeyFull, string>;

const EXTRA_BN: ExtraAdminStrings = {
  // Common buttons / labels
  save: "সংরক্ষণ করুন",
  cancel: "বাতিল",
  delete: "মুছুন",
  edit: "সম্পাদনা",
  create: "তৈরি করুন",
  add: "যোগ করুন",
  search: "খুঁজুন",
  filter: "ফিল্টার",
  actions: "কাজ",
  confirm: "নিশ্চিত করুন",
  yes: "হ্যাঁ",
  no: "না",
  back: "ফিরুন",
  next: "পরের",
  previous: "আগের",
  pageLabel: "পৃষ্ঠা {page} / {total}",
  refresh: "রিফ্রেশ করুন",
  close: "বন্ধ করুন",
  open: "খুলুন",
  view: "দেখুন",
  download: "ডাউনলোড",
  upload: "আপলোড",
  remove: "সরান",
  update: "আপডেট করুন",
  all: "সবগুলো",
  statusLabel: "অবস্থা",
  dateLabel: "তারিখ",
  nameLabel: "নাম",
  titleLabel: "শিরোনাম",
  descriptionLabel: "বিবরণ",
  authorLabel: "লেখক",
  sectionLabel: "বিভাগ",
  contentLanguage: "কনটেন্টের ভাষা",
  createdLabel: "তৈরি",
  updatedLabel: "আপডেট",
  confirmDelete: "আপনি কি নিশ্চিত? এই কাজটি আর ফেরানো যাবে না।",
  saved: "সংরক্ষণ হয়েছে।",
  saveFailed: "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
  deleteFailed: "মোছা যায়নি। আবার চেষ্টা করুন।",
  deleted: "মোছা হয়েছে।",
  required: "এই ঘরটি আবশ্যক।",
  optional: "ঐচ্ছিক",
  emptyState: "এখানে এখনো কিছু নেই।",
  // Statuses
  statusDraft: "খসড়া",
  statusPending: "অপেক্ষমাণ",
  statusApproved: "অনুমোদিত",
  statusPublished: "প্রকাশিত",
  statusScheduled: "সময়সূচিকৃত",
  statusArchived: "আর্কাইভ",
  statusTrashed: "ট্র্যাশে",
  statusVisible: "দৃশ্যমান",
  statusHidden: "লুকানো",
  statusDeleted: "মোছা",
  statusNew: "নতুন",
  statusReplied: "উত্তর দেওয়া",
  statusActive: "সক্রিয়",
  statusInactive: "নিষ্ক্রিয়",
  statusSuspended: "স্থগিত",
  statusSent: "পাঠানো হয়েছে",
  statusFailed: "ব্যর্থ",
  statusOk: "ঠিক আছে",
  statusNotConfigured: "চালু হয়নি",
  // Notification Centre
  notifSubtitle:
    "অনুমোদন, মন্তব্য, যোগাযোগ বার্তা, ফিড ও ব্রিফিং — সব গুরুত্বপূর্ণ খবর এক জায়গায়।",
  notifMarkAllRead: "সব পড়া হয়েছে চিহ্নিত করুন",
  notifUnreadOnly: "শুধু অপঠিত",
  notifShowAll: "সবগুলো দেখান",
  notifEmpty: "কোনো নোটিফিকেশন নেই। নতুন কিছু এলে এখানে দেখা যাবে।",
  notifNoUnread: "কোনো অপঠিত নোটিফিকেশন নেই।",
  notifApproval: "অনুমোদনের অপেক্ষায়",
  notifCommentNew: "পর্যালোচনার জন্য নতুন মন্তব্য",
  notifContactNew: "নতুন যোগাযোগ বার্তা",
  notifFeedFailed: "ফিড রিফ্রেশ ব্যর্থ হয়েছে",
  notifBriefingSent: "{count} জন সাবস্ক্রাইবারকে ব্রিফিং পাঠানো হয়েছে",
  notifBriefingNotSent: "ব্রিফিং পাঠানো হয়নি",
  notifBriefingNone: "এখনো কোনো ব্রিফিং পাঠানোর রেকর্ড নেই।",
  notifGoTo: "খুলুন",
  notifLoadPartial: "কিছু নোটিফিকেশন লোড করা যায়নি।",
  notifUnreadCount: "{count}টি অপঠিত",
  notifAllCaughtUp: "সবকিছু দেখা শেষ।",
  notifJustNow: "এইমাত্র",
  notifMinutesAgo: "{n} মিনিট আগে",
  notifHoursAgo: "{n} ঘণ্টা আগে",
  notifDaysAgo: "{n} দিন আগে",
  notifFeedErrorDetail: "শেষ ত্রুটি: {error}",
  notifNeverSucceeded: "এখনো একবারও সফল হয়নি",
  notifOnStory: "সংবাদ: {title}",
  notifFrom: "{name} ({email})",
  // News editor
  editorTitle: "সংবাদ সম্পাদনা",
  editorNewTitle: "নতুন সংবাদ লিখুন",
  editorEditTitle: "সংবাদ সম্পাদনা করুন",
  editorHeadline: "শিরোনাম",
  editorSummary: "সারসংক্ষেপ",
  editorBody: "মূল লেখা",
  editorSection: "বিভাগ",
  editorLanguage: "ভাষা",
  editorLinkedArticle: "যুক্ত সংবাদ",
  editorPublish: "প্রকাশ করুন",
  editorSaveDraft: "খসড়া সংরক্ষণ করুন",
  editorSubmitReview: "পর্যালোচনার জন্য পাঠান",
  editorSchedule: "সময়সূচি করুন",
  editorScheduleAt: "প্রকাশের সময়",
  editorFeatured: "ফিচার্ড",
  editorBreaking: "ব্রেকিং",
  editorSaveSuccess: "সংবাদ সংরক্ষণ হয়েছে।",
  editorSaveFailed: "সংবাদ সংরক্ষণ করা যায়নি।",
  editorRequired: "শিরোনাম ও মূল লেখা আবশ্যক।",
  editorDeleteConfirm: "এই সংবাদটি ট্র্যাশে পাঠাতে চান?",
  editorRestore: "ফিরিয়ে আনুন",
  editorViewLive: "সাইটে দেখুন",
  // Revisions
  revTitle: "রিভিশন",
  revSubtitle: "সংবাদের আগের সংস্করণগুলো দেখুন ও ফিরিয়ে আনুন।",
  revNoRevisions: "এই সংবাদের কোনো রিভিশন নেই।",
  revVersion: "সংস্করণ {n}",
  revChangedBy: "{name} পরিবর্তন করেছেন",
  revRestore: "এই সংস্করণে ফিরুন",
  revRestored: "আগের সংস্করণ ফিরিয়ে আনা হয়েছে।",
  revCurrent: "বর্তমান সংস্করণ",
  // Categories
  catTitle: "ক্যাটাগরি",
  catSubtitle: "সংবাদের বিভাগগুলো পরিচালনা করুন।",
  catName: "ক্যাটাগরির নাম",
  catSlug: "স্লাগ",
  catAdd: "ক্যাটাগরি যোগ করুন",
  catEdit: "ক্যাটাগরি সম্পাদনা করুন",
  catDelete: "ক্যাটাগরি মুছুন",
  catDeleteConfirm: "এই ক্যাটাগরিটি মুছতে চান?",
  catNoCategories: "এখনো কোনো ক্যাটাগরি নেই।",
  catSaved: "ক্যাটাগরি সংরক্ষণ হয়েছে।",
  catSaveFailed: "ক্যাটাগরি সংরক্ষণ করা যায়নি।",
  // Tags
  tagTitle: "ট্যাগ",
  tagSubtitle: "সংবাদের ট্যাগগুলো পরিচালনা করুন।",
  tagName: "ট্যাগের নাম",
  tagAdd: "ট্যাগ যোগ করুন",
  tagDelete: "ট্যাগ মুছুন",
  tagDeleteConfirm: "এই ট্যাগটি মুছতে চান?",
  tagNoTags: "এখনো কোনো ট্যাগ নেই।",
  tagSaved: "ট্যাগ সংরক্ষণ হয়েছে।",
  // Pages
  pageTitle: "পেজ",
  pageSubtitle: "সাইটের স্থির পেজগুলো পরিচালনা করুন।",
  pageSlug: "স্লাগ",
  pageContent: "কনটেন্ট",
  pageAdd: "পেজ যোগ করুন",
  pageEdit: "পেজ সম্পাদনা করুন",
  pageDelete: "পেজ মুছুন",
  pageDeleteConfirm: "এই পেজটি মুছতে চান?",
  pageNoPages: "এখনো কোনো পেজ নেই।",
  pageSaved: "পেজ সংরক্ষণ হয়েছে।",
  pagePublished: "প্রকাশিত",
  pageDraft: "খসড়া",
  // Menus
  menuTitle: "মেনু",
  menuSubtitle: "সাইটের নেভিগেশন মেনুগুলো পরিচালনা করুন।",
  menuName: "মেনুর নাম",
  menuItems: "মেনু আইটেম",
  menuAdd: "মেনু যোগ করুন",
  menuSave: "মেনু সংরক্ষণ করুন",
  menuSaved: "মেনু সংরক্ষণ হয়েছে।",
  menuNoMenus: "এখনো কোনো মেনু নেই।",
  menuItemLabel: "লেখা",
  menuItemUrl: "লিংক",
  menuAddItem: "আইটেম যোগ করুন",
  menuRemoveItem: "আইটেম সরান",
  // Homepage
  homeTitle: "হোমপেজ",
  homeSubtitle: "হোমপেজের সাজানো ঠিক করুন।",
  homeTopStories: "শীর্ষ সংবাদ",
  homeFeatured: "ফিচার্ড সংবাদ",
  homeSave: "হোমপেজ সংরক্ষণ করুন",
  homeSaved: "হোমপেজ সংরক্ষণ হয়েছে।",
  homeSections: "বিভাগ",
  // Media
  mediaTitle: "মিডিয়া",
  mediaSubtitle: "ছবি ও ফাইল পরিচালনা করুন।",
  mediaUpload: "ফাইল আপলোড করুন",
  mediaUrl: "ফাইলের URL",
  mediaAddUrl: "URL দিয়ে যোগ করুন",
  mediaDelete: "ফাইল মুছুন",
  mediaDeleteConfirm: "এই ফাইলটি মুছতে চান?",
  mediaNoItems: "এখনো কোনো মিডিয়া ফাইল নেই।",
  mediaUploadFailed: "আপলোড করা যায়নি।",
  mediaFileTooLarge: "ফাইলটি অনেক বড় — সর্বোচ্চ ৫ MB।",
  mediaR2NotConfigured:
    "আপলোড চালু হয়নি — R2-এর তথ্য (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET) এখনো দেওয়া হয়নি।",
  mediaUploaded: "ফাইল আপলোড হয়েছে।",
  mediaCopyUrl: "URL কপি করুন",
  mediaSize: "আকার",
  mediaType: "ধরন",
  // SEO
  seoTitle: "এসইও",
  seoSubtitle: "নিজস্ব সংবাদের সার্চ সেটিংস ঠিক করুন।",
  seoMetaTitle: "মেটা শিরোনাম",
  seoMetaDescription: "মেটা বিবরণ",
  seoKeywords: "কীওয়ার্ড",
  seoSave: "এসইও সংরক্ষণ করুন",
  seoSaved: "এসইও সংরক্ষণ হয়েছে।",
  seoSitemap: "সাইটম্যাপ",
  seoSitemapOk: "সাইটম্যাপ ঠিক আছে।",
  seoSitemapIssue: "সাইটম্যাপে সমস্যা আছে।",
  // Analytics
  analyticsTitle: "অ্যানালিটিক্স",
  analyticsSubtitle: "সাইটের ভিজিট ও জনপ্রিয় সংবাদ দেখুন।",
  analyticsViews: "ভিউ",
  analyticsTopStories: "জনপ্রিয় সংবাদ",
  analyticsSources: "উৎস",
  analyticsNoData: "এই সময়ের কোনো তথ্য নেই।",
  analyticsGa4Note: "GA4 সংযুক্ত থাকলে এখানে GA4-এর তথ্যও দেখা যাবে।",
  // Users
  userTitle: "ইউজার",
  userSubtitle: "অ্যাডমিন প্যানেলের ইউজারদের পরিচালনা করুন।",
  userAdd: "ইউজার যোগ করুন",
  userEdit: "ইউজার সম্পাদনা করুন",
  userSuspend: "স্থগিত করুন",
  userUnsuspend: "স্থগিত তুলে নিন",
  userSuspendConfirm: "এই ইউজারকে স্থগিত করতে চান? স্থগিত ইউজার লগইন করতে পারবে না।",
  userRole: "রোল",
  userEmail: "ইমেইল",
  userNoUsers: "কোনো ইউজার পাওয়া যায়নি।",
  userSaved: "ইউজার সংরক্ষণ হয়েছে।",
  userCreated: "ইউজার তৈরি হয়েছে।",
  userSuspended: "ইউজার স্থগিত হয়েছে।",
  userActive: "সক্রিয় ইউজার",
  // Roles
  roleTitle: "রোল",
  roleSubtitle: "প্রতিটি রোলের অনুমতি ঠিক করুন।",
  roleName: "রোলের নাম",
  rolePermissions: "অনুমতি",
  roleSave: "রোল সংরক্ষণ করুন",
  roleSaved: "রোল সংরক্ষণ হয়েছে।",
  roleNoRoles: "কোনো রোল নেই।",
  roleSuperAdmin: "সুপার অ্যাডমিন",
  roleAdmin: "অ্যাডমিন",
  roleEditor: "সম্পাদক",
  roleReporter: "প্রতিবেদক",
  roleModerator: "মডারেটর",
  // Sessions
  sessionTitle: "সেশন",
  sessionSubtitle: "চালু থাকা সব লগইন সেশন দেখুন ও বাতিল করুন।",
  sessionCurrent: "বর্তমান সেশন",
  sessionRevoke: "বাতিল করুন",
  sessionRevoked: "সেশন বাতিল হয়েছে।",
  sessionDevice: "ডিভাইস",
  sessionLastSeen: "শেষ সক্রিয়",
  sessionNoSessions: "কোনো সেশন নেই।",
  sessionRevokeConfirm: "এই সেশনটি বাতিল করতে চান? ওই ডিভাইস থেকে লগ আউট হয়ে যাবে।",
  // Login history
  loginHistTitle: "লগইন ইতিহাস",
  loginHistSubtitle: "সব লগইন চেষ্টার রেকর্ড।",
  loginHistNoEntries: "কোনো লগইন রেকর্ড নেই।",
  loginHistSuccess: "সফল",
  loginHistFailed: "ব্যর্থ",
  loginHistIp: "IP ঠিকানা",
  loginHistDevice: "ডিভাইস",
  // Comments
  commentTitle: "মন্তব্য",
  commentSubtitle:
    "পাঠকদের মন্তব্য দেখুন। অনুমোদন দিলে দেখা যাবে, লুকালে সংবাদ থেকে সরবে, মুছলে স্থায়ীভাবে যাবে।",
  commentApprove: "অনুমোদন",
  commentHide: "লুকান",
  commentDelete: "মুছুন",
  commentDeleteConfirm: "এই মন্তব্যটি স্থায়ীভাবে মুছতে চান?",
  commentApproved: "মন্তব্য অনুমোদিত — সংবাদে দেখা যাচ্ছে।",
  commentHidden: "মন্তব্য লুকানো হয়েছে — সংবাদে আর দেখা যাচ্ছে না।",
  commentDeleted: "মন্তব্য মোছা হয়েছে।",
  commentNoComments: "কোনো মন্তব্য পাওয়া যায়নি।",
  commentOnStory: "সংবাদ: {title}",
  commentBy: "{name} লিখেছেন",
  // Contacts
  contactTitle: "যোগাযোগ",
  contactSubtitle: "পাঠকদের বার্তা দেখুন ও উত্তর দিন।",
  contactReply: "উত্তর",
  contactSendReply: "উত্তর পাঠান",
  contactReplySent: "{email}-এ উত্তর ইমেইলে পাঠানো হয়েছে।",
  contactReplyStoredOnly:
    "Resend চালু হয়নি — উত্তরটি শুধু সংরক্ষণ করা হয়েছে, ইমেইল পাঠানো হয়নি। Resend চালু করলে ইমেইলে উত্তর যাবে।",
  contactNoMessages: "কোনো বার্তা পাওয়া যায়নি।",
  contactSubject: "বিষয়",
  contactMessage: "বার্তা",
  contactFrom: "{name} ({email})",
  contactReplied: "উত্তর দেওয়া হয়েছে {date}",
  // Newsletter
  letterTitle: "নিউজলেটার",
  letterSubtitle: "সাবস্ক্রাইবার ও সকালের ব্রিফিং পরিচালনা করুন।",
  letterSubscribers: "সাবস্ক্রাইবার",
  letterAddSubscriber: "সাবস্ক্রাইবার যোগ করুন",
  letterRemoveSubscriber: "সাবস্ক্রাইবার সরান",
  letterRemoveConfirm: "এই সাবস্ক্রাইবারকে সরাতে চান?",
  letterSendNow: "এখনই ব্রিফিং পাঠান",
  letterSendConfirm:
    "সব সাবস্ক্রাইবারকে The Morning Briefing এখনই পাঠাতে চান? প্রতিবার ক্লিকে একবার পাঠানো হবে, আজকের নির্ধারিত ব্রিফিং গিয়ে থাকলেও।",
  letterSent: "{count} জন সাবস্ক্রাইবারকে ব্রিফিং পাঠানো হয়েছে।",
  letterNotSent: "ব্রিফিং পাঠানো হয়নি।",
  letterNoSubscribers: "কোনো সাবস্ক্রাইবার নেই — কিছু পাঠানো হয়নি।",
  letterNoSubscribersYet: "এখনো কোনো সাবস্ক্রাইবার নেই।",
  letterAdd: "যোগ করুন",
  letterEmail: "ইমেইল",
  letterTopics: "বিষয়",
  // Ads
  adTitle: "বিজ্ঞাপন",
  adSubtitle: "বিজ্ঞাপনের স্লটগুলো পরিচালনা করুন।",
  adAdd: "বিজ্ঞাপন যোগ করুন",
  adEdit: "বিজ্ঞাপন সম্পাদনা করুন",
  adDelete: "বিজ্ঞাপন মুছুন",
  adDeleteConfirm: "এই বিজ্ঞাপনটি মুছতে চান?",
  adNoAds: "এখনো কোনো বিজ্ঞাপন নেই।",
  adSaved: "বিজ্ঞাপন সংরক্ষণ হয়েছে।",
  adPosition: "অবস্থান",
  adActive: "সক্রিয়",
  adPaused: "বিরত",
  adStats: "পরিসংখ্যান",
  adImpressions: "ইমপ্রেশন",
  adClicks: "ক্লিক",
  // Push
  pushTitle: "পুশ নোটিফিকেশন",
  pushSubtitle: "পাঠকদের কাছে পুশ নোটিফিকেশন পাঠান।",
  pushCompose: "নোটিফিকেশন লিখুন",
  pushSend: "পাঠান",
  pushSent: "পুশ নোটিফিকেশন পাঠানো হয়েছে।",
  pushNotConfigured:
    "পুশ চালু হয়নি — VAPID_PUBLIC_KEY ও VAPID_PRIVATE_KEY এখনো দেওয়া হয়নি। নোটিফিকেশনটি সংরক্ষণ করা হয়েছে, পাঠানো হয়নি।",
  pushNoPushes: "এখনো কোনো পুশ নোটিফিকেশন নেই।",
  pushMessage: "বার্তা",
  pushSave: "সংরক্ষণ করুন",
  pushSaved: "সংরক্ষণ হয়েছে।",
  pushSendConfirm: "এই পুশ নোটিফিকেশনটি পাঠাতে চান?",
  pushNeedsVapid: "পাঠাতে VAPID কী লাগবে।",
  // Settings
  settingsGeneral: "সাধারণ সেটিংস",
  settingsSiteName: "সাইটের নাম",
  settingsLogo: "লোগো",
  settingsFavicon: "ফ্যাভিকন",
  settingsSocial: "সোশ্যাল লিংক",
  settingsContact: "যোগাযোগের তথ্য",
  settingsGa4: "GA4 আইডি",
  settingsMaintenance: "রক্ষণাবেক্ষণ মোড",
  settingsMaintenanceOn: "রক্ষণাবেক্ষণ মোড চালু — পাঠকরা শুধু নোটিশ দেখবে।",
  settingsMaintenanceOff: "রক্ষণাবেক্ষণ মোড বন্ধ।",
  settingsSave: "সেটিংস সংরক্ষণ করুন",
  settingsSaved: "সেটিংস সংরক্ষণ হয়েছে।",
  settingsContactEmail: "যোগাযোগের ইমেইল",
  settingsContactPhone: "ফোন",
  settingsAddress: "ঠিকানা",
  // Backup
  backupTitle: "ব্যাকআপ",
  backupSubtitle: "অ্যাডমিন তথ্যের ব্যাকআপ নিন ও ফিরিয়ে আনুন।",
  backupDownload: "ব্যাকআপ ডাউনলোড করুন",
  backupRestore: "ব্যাকআপ ফিরিয়ে আনুন",
  backupRestoreConfirm:
    "এই ব্যাকআপ ফাইল থেকে তথ্য ফিরিয়ে আনতে চান? বর্তমান তথ্য বদলে যেতে পারে।",
  backupDownloaded: "ব্যাকআপ ডাউনলোড হয়েছে।",
  backupRestored: "ব্যাকআপ ফিরিয়ে আনা হয়েছে।",
  backupFailed: "ব্যাকআপ করা যায়নি।",
  backupChooseFile: "ব্যাকআপ ফাইল বেছে নিন",
  backupIncludesNote:
    "ব্যাকআপে পাসওয়ার্ডের হ্যাশ, TOTP সিক্রেট ও রিকভারি কোড থাকে না।",
  // Health
  healthTitle: "সিস্টেম স্বাস্থ্য",
  healthSubtitle: "ডাটাবেস, ফিড, ইমেইল ও স্টোরেজের অবস্থা দেখুন।",
  healthDb: "ডাটাবেস",
  healthFeeds: "আরএসএস ফিড",
  healthEmail: "ইমেইল (Resend)",
  healthStorage: "স্টোরেজ (R2)",
  healthOk: "ঠিক আছে",
  healthIssue: "সমস্যা আছে",
  healthChecking: "পরীক্ষা করা হচ্ছে…",
  healthLastChecked: "শেষ পরীক্ষা: {date}",
  // Audit logs
  auditTitle: "অডিট লগ",
  auditSubtitle: "অ্যাডমিনদের সব পরিবর্তনের রেকর্ড।",
  auditNoLogs: "কোনো অডিট লগ নেই।",
  auditAction: "কাজ",
  auditActor: "যিনি করেছেন",
  auditDetails: "বিবরণ",
  // Activity logs
  activityTitle: "অ্যাক্টিভিটি লগ",
  activitySubtitle: "সার্ভারের কার্যক্রম ও আক্রমণের রেকর্ড।",
  activityNoLogs: "কোনো কার্যক্রমের রেকর্ড নেই।",
  activityFilterAttacks: "শুধু আক্রমণ দেখান",
  activityAttack: "আক্রমণ",
  activityNormal: "সাধারণ",
};

const EXTRA_EN: ExtraAdminStrings = {
  // Common buttons / labels
  save: "Save",
  cancel: "Cancel",
  delete: "Delete",
  edit: "Edit",
  create: "Create",
  add: "Add",
  search: "Search",
  filter: "Filter",
  actions: "Actions",
  confirm: "Confirm",
  yes: "Yes",
  no: "No",
  back: "Back",
  next: "Next",
  previous: "Previous",
  pageLabel: "Page {page} of {total}",
  refresh: "Refresh",
  close: "Close",
  open: "Open",
  view: "View",
  download: "Download",
  upload: "Upload",
  remove: "Remove",
  update: "Update",
  all: "All",
  statusLabel: "Status",
  dateLabel: "Date",
  nameLabel: "Name",
  titleLabel: "Title",
  descriptionLabel: "Description",
  authorLabel: "Author",
  sectionLabel: "Section",
  contentLanguage: "Content language",
  createdLabel: "Created",
  updatedLabel: "Updated",
  confirmDelete: "Are you sure? This cannot be undone.",
  saved: "Saved.",
  saveFailed: "Could not save. Please try again.",
  deleteFailed: "Could not delete. Please try again.",
  deleted: "Deleted.",
  required: "This field is required.",
  optional: "Optional",
  emptyState: "Nothing here yet.",
  // Statuses
  statusDraft: "Draft",
  statusPending: "Pending",
  statusApproved: "Approved",
  statusPublished: "Published",
  statusScheduled: "Scheduled",
  statusArchived: "Archived",
  statusTrashed: "Trashed",
  statusVisible: "Visible",
  statusHidden: "Hidden",
  statusDeleted: "Deleted",
  statusNew: "New",
  statusReplied: "Replied",
  statusActive: "Active",
  statusInactive: "Inactive",
  statusSuspended: "Suspended",
  statusSent: "Sent",
  statusFailed: "Failed",
  statusOk: "OK",
  statusNotConfigured: "Not configured",
  // Notification Centre
  notifSubtitle:
    "Approvals, comments, contact messages, feeds and briefings — everything important in one place.",
  notifMarkAllRead: "Mark all as read",
  notifUnreadOnly: "Unread only",
  notifShowAll: "Show all",
  notifEmpty: "No notifications. New ones will appear here.",
  notifNoUnread: "No unread notifications.",
  notifApproval: "Awaiting approval",
  notifCommentNew: "New comment to review",
  notifContactNew: "New contact message",
  notifFeedFailed: "Feed refresh failed",
  notifBriefingSent: "Briefing sent to {count} subscribers",
  notifBriefingNotSent: "Briefing was not sent",
  notifBriefingNone: "No briefing send recorded yet.",
  notifGoTo: "Open",
  notifLoadPartial: "Some notifications could not be loaded.",
  notifUnreadCount: "{count} unread",
  notifAllCaughtUp: "You're all caught up.",
  notifJustNow: "Just now",
  notifMinutesAgo: "{n} min ago",
  notifHoursAgo: "{n} h ago",
  notifDaysAgo: "{n} d ago",
  notifFeedErrorDetail: "Last error: {error}",
  notifNeverSucceeded: "Never succeeded yet",
  notifOnStory: "On story: {title}",
  notifFrom: "{name} ({email})",
  // News editor
  editorTitle: "Edit Article",
  editorNewTitle: "Write a New Article",
  editorEditTitle: "Edit Article",
  editorHeadline: "Headline",
  editorSummary: "Summary",
  editorBody: "Body",
  editorSection: "Section",
  editorLanguage: "Language",
  editorLinkedArticle: "Linked article",
  editorPublish: "Publish",
  editorSaveDraft: "Save draft",
  editorSubmitReview: "Submit for review",
  editorSchedule: "Schedule",
  editorScheduleAt: "Publish at",
  editorFeatured: "Featured",
  editorBreaking: "Breaking",
  editorSaveSuccess: "Article saved.",
  editorSaveFailed: "Could not save the article.",
  editorRequired: "Headline and body are required.",
  editorDeleteConfirm: "Move this article to trash?",
  editorRestore: "Restore",
  editorViewLive: "View on site",
  // Revisions
  revTitle: "Revisions",
  revSubtitle: "See earlier versions of an article and restore one.",
  revNoRevisions: "This article has no revisions.",
  revVersion: "Version {n}",
  revChangedBy: "Changed by {name}",
  revRestore: "Restore this version",
  revRestored: "The earlier version has been restored.",
  revCurrent: "Current version",
  // Categories
  catTitle: "Categories",
  catSubtitle: "Manage the sections articles belong to.",
  catName: "Category name",
  catSlug: "Slug",
  catAdd: "Add category",
  catEdit: "Edit category",
  catDelete: "Delete category",
  catDeleteConfirm: "Delete this category?",
  catNoCategories: "No categories yet.",
  catSaved: "Category saved.",
  catSaveFailed: "Could not save the category.",
  // Tags
  tagTitle: "Tags",
  tagSubtitle: "Manage article tags.",
  tagName: "Tag name",
  tagAdd: "Add tag",
  tagDelete: "Delete tag",
  tagDeleteConfirm: "Delete this tag?",
  tagNoTags: "No tags yet.",
  tagSaved: "Tag saved.",
  // Pages
  pageTitle: "Pages",
  pageSubtitle: "Manage the site's static pages.",
  pageSlug: "Slug",
  pageContent: "Content",
  pageAdd: "Add page",
  pageEdit: "Edit page",
  pageDelete: "Delete page",
  pageDeleteConfirm: "Delete this page?",
  pageNoPages: "No pages yet.",
  pageSaved: "Page saved.",
  pagePublished: "Published",
  pageDraft: "Draft",
  // Menus
  menuTitle: "Menus",
  menuSubtitle: "Manage the site's navigation menus.",
  menuName: "Menu name",
  menuItems: "Menu items",
  menuAdd: "Add menu",
  menuSave: "Save menu",
  menuSaved: "Menu saved.",
  menuNoMenus: "No menus yet.",
  menuItemLabel: "Label",
  menuItemUrl: "Link",
  menuAddItem: "Add item",
  menuRemoveItem: "Remove item",
  // Homepage
  homeTitle: "Homepage",
  homeSubtitle: "Arrange the homepage layout.",
  homeTopStories: "Top stories",
  homeFeatured: "Featured stories",
  homeSave: "Save homepage",
  homeSaved: "Homepage saved.",
  homeSections: "Sections",
  // Media
  mediaTitle: "Media",
  mediaSubtitle: "Manage images and files.",
  mediaUpload: "Upload file",
  mediaUrl: "File URL",
  mediaAddUrl: "Add by URL",
  mediaDelete: "Delete file",
  mediaDeleteConfirm: "Delete this file?",
  mediaNoItems: "No media files yet.",
  mediaUploadFailed: "Upload failed.",
  mediaFileTooLarge: "File is too large — maximum 5 MB.",
  mediaR2NotConfigured:
    "Uploads are not set up — R2 details (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET) have not been provided yet.",
  mediaUploaded: "File uploaded.",
  mediaCopyUrl: "Copy URL",
  mediaSize: "Size",
  mediaType: "Type",
  // SEO
  seoTitle: "SEO",
  seoSubtitle: "Set search settings for original articles.",
  seoMetaTitle: "Meta title",
  seoMetaDescription: "Meta description",
  seoKeywords: "Keywords",
  seoSave: "Save SEO",
  seoSaved: "SEO saved.",
  seoSitemap: "Sitemap",
  seoSitemapOk: "Sitemap looks fine.",
  seoSitemapIssue: "There is a problem with the sitemap.",
  // Analytics
  analyticsTitle: "Analytics",
  analyticsSubtitle: "See site visits and popular stories.",
  analyticsViews: "Views",
  analyticsTopStories: "Top stories",
  analyticsSources: "Sources",
  analyticsNoData: "No data for this period.",
  analyticsGa4Note: "When GA4 is connected, its data appears here too.",
  // Users
  userTitle: "Users",
  userSubtitle: "Manage the admin panel's users.",
  userAdd: "Add user",
  userEdit: "Edit user",
  userSuspend: "Suspend",
  userUnsuspend: "Lift suspension",
  userSuspendConfirm:
    "Suspend this user? A suspended user cannot log in.",
  userRole: "Role",
  userEmail: "Email",
  userNoUsers: "No users found.",
  userSaved: "User saved.",
  userCreated: "User created.",
  userSuspended: "User suspended.",
  userActive: "Active user",
  // Roles
  roleTitle: "Roles",
  roleSubtitle: "Set the permissions for each role.",
  roleName: "Role name",
  rolePermissions: "Permissions",
  roleSave: "Save role",
  roleSaved: "Role saved.",
  roleNoRoles: "No roles.",
  roleSuperAdmin: "Super Admin",
  roleAdmin: "Admin",
  roleEditor: "Editor",
  roleReporter: "Reporter",
  roleModerator: "Moderator",
  // Sessions
  sessionTitle: "Sessions",
  sessionSubtitle: "See every active login session and revoke one.",
  sessionCurrent: "Current session",
  sessionRevoke: "Revoke",
  sessionRevoked: "Session revoked.",
  sessionDevice: "Device",
  sessionLastSeen: "Last active",
  sessionNoSessions: "No sessions.",
  sessionRevokeConfirm:
    "Revoke this session? That device will be logged out.",
  // Login history
  loginHistTitle: "Login History",
  loginHistSubtitle: "Record of every login attempt.",
  loginHistNoEntries: "No login records.",
  loginHistSuccess: "Successful",
  loginHistFailed: "Failed",
  loginHistIp: "IP address",
  loginHistDevice: "Device",
  // Comments
  commentTitle: "Comments",
  commentSubtitle:
    "Review reader comments. Approve to show, hide to remove from the story, delete to remove permanently.",
  commentApprove: "Approve",
  commentHide: "Hide",
  commentDelete: "Delete",
  commentDeleteConfirm: "Delete this comment permanently?",
  commentApproved: "Comment approved — visible on the story.",
  commentHidden: "Comment hidden — no longer visible on the story.",
  commentDeleted: "Comment deleted.",
  commentNoComments: "No comments found.",
  commentOnStory: "On story: {title}",
  commentBy: "Written by {name}",
  // Contacts
  contactTitle: "Contacts",
  contactSubtitle: "Read reader messages and reply to them.",
  contactReply: "Reply",
  contactSendReply: "Send reply",
  contactReplySent: "Reply sent to {email} by email.",
  contactReplyStoredOnly:
    "Resend is not configured — this reply was stored only and was NOT emailed. Configure Resend to send replies by email.",
  contactNoMessages: "No messages found.",
  contactSubject: "Subject",
  contactMessage: "Message",
  contactFrom: "{name} ({email})",
  contactReplied: "Replied {date}",
  // Newsletter
  letterTitle: "Newsletter",
  letterSubtitle: "Manage subscribers and the morning briefing.",
  letterSubscribers: "Subscribers",
  letterAddSubscriber: "Add subscriber",
  letterRemoveSubscriber: "Remove subscriber",
  letterRemoveConfirm: "Remove this subscriber?",
  letterSendNow: "Send briefing now",
  letterSendConfirm:
    "Send The Morning Briefing now to all subscribers? This sends once per click, even if today's scheduled briefing already went out.",
  letterSent: "Briefing sent to {count} subscribers.",
  letterNotSent: "Briefing was not sent.",
  letterNoSubscribers: "No subscribers — nothing was sent.",
  letterNoSubscribersYet: "No subscribers yet.",
  letterAdd: "Add",
  letterEmail: "Email",
  letterTopics: "Topics",
  // Ads
  adTitle: "Ads",
  adSubtitle: "Manage the ad slots.",
  adAdd: "Add ad",
  adEdit: "Edit ad",
  adDelete: "Delete ad",
  adDeleteConfirm: "Delete this ad?",
  adNoAds: "No ads yet.",
  adSaved: "Ad saved.",
  adPosition: "Position",
  adActive: "Active",
  adPaused: "Paused",
  adStats: "Statistics",
  adImpressions: "Impressions",
  adClicks: "Clicks",
  // Push
  pushTitle: "Push Notifications",
  pushSubtitle: "Send push notifications to readers.",
  pushCompose: "Compose notification",
  pushSend: "Send",
  pushSent: "Push notification sent.",
  pushNotConfigured:
    "Push is not set up — VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY have not been provided yet. The notification was stored, not sent.",
  pushNoPushes: "No push notifications yet.",
  pushMessage: "Message",
  pushSave: "Save",
  pushSaved: "Saved.",
  pushSendConfirm: "Send this push notification?",
  pushNeedsVapid: "VAPID keys are needed to send.",
  // Settings
  settingsGeneral: "General settings",
  settingsSiteName: "Site name",
  settingsLogo: "Logo",
  settingsFavicon: "Favicon",
  settingsSocial: "Social links",
  settingsContact: "Contact info",
  settingsGa4: "GA4 ID",
  settingsMaintenance: "Maintenance mode",
  settingsMaintenanceOn:
    "Maintenance mode is on — readers only see a notice.",
  settingsMaintenanceOff: "Maintenance mode is off.",
  settingsSave: "Save settings",
  settingsSaved: "Settings saved.",
  settingsContactEmail: "Contact email",
  settingsContactPhone: "Phone",
  settingsAddress: "Address",
  // Backup
  backupTitle: "Backup",
  backupSubtitle: "Download a backup of the admin data, or restore one.",
  backupDownload: "Download backup",
  backupRestore: "Restore backup",
  backupRestoreConfirm:
    "Restore from this backup file? Current data may be replaced.",
  backupDownloaded: "Backup downloaded.",
  backupRestored: "Backup restored.",
  backupFailed: "Backup failed.",
  backupChooseFile: "Choose a backup file",
  backupIncludesNote:
    "Backups never include password hashes, TOTP secrets or recovery codes.",
  // Health
  healthTitle: "System Health",
  healthSubtitle: "Check the database, feeds, email and storage.",
  healthDb: "Database",
  healthFeeds: "RSS feeds",
  healthEmail: "Email (Resend)",
  healthStorage: "Storage (R2)",
  healthOk: "OK",
  healthIssue: "Problem",
  healthChecking: "Checking…",
  healthLastChecked: "Last checked: {date}",
  // Audit logs
  auditTitle: "Audit Logs",
  auditSubtitle: "Record of every change made by an admin.",
  auditNoLogs: "No audit logs.",
  auditAction: "Action",
  auditActor: "Done by",
  auditDetails: "Details",
  // Activity logs
  activityTitle: "Activity Logs",
  activitySubtitle: "Server activity and attack records.",
  activityNoLogs: "No activity records.",
  activityFilterAttacks: "Show attacks only",
  activityAttack: "Attack",
  activityNormal: "Normal",
};

/** The full table: worker B's base keys plus every key added here. */
export const ADMIN_STRINGS_FULL: Record<AdminLang, AdminStringsFull> = {
  bn: { ...ADMIN_STRINGS.bn, ...EXTRA_BN },
  en: { ...ADMIN_STRINGS.en, ...EXTRA_EN },
};

/** Fill {name} placeholders in a UI string. */
export function fillAdmin(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    String(vars[name] ?? `{${name}}`),
  );
}

/**
 * Look up one admin string. Bangla is the default, per ADMIN-PLAN.md.
 * `lang` may be omitted when the caller already resolved it.
 */
export function t(key: AdminStringKeyFull, lang: AdminLang = "bn"): string {
  return ADMIN_STRINGS_FULL[lang][key];
}

/** Like `t`, but fills {placeholders} from `vars`. */
export function tf(
  key: AdminStringKeyFull,
  lang: AdminLang,
  vars: Record<string, string | number>,
): string {
  return fillAdmin(t(key, lang), vars);
}

/** Bound `t` for a page that already knows its language. */
export function tFn(lang: AdminLang): (key: AdminStringKeyFull) => string {
  return (key) => t(key, lang);
}
