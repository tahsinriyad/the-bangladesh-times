// Admin interface strings — Bangla (default) and English.
// Persisted under the `admin-lang` localStorage key (see AdminApp).
// Keep keys in sync with `AdminStrings` below; both languages must
// define every key.

export type AdminLang = "bn" | "en";

export const ADMIN_LANG_KEY = "admin-lang";

export function readAdminLang(): AdminLang {
  try {
    return localStorage.getItem(ADMIN_LANG_KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn";
  }
}

export function saveAdminLang(lang: AdminLang): void {
  try {
    localStorage.setItem(ADMIN_LANG_KEY, lang);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

export type AdminStringKey =
  | "appName"
  | "appTagline"
  | "dashboard"
  | "news"
  | "newsList"
  | "newArticle"
  | "revisions"
  | "categories"
  | "tags"
  | "content"
  | "pages"
  | "menus"
  | "homepage"
  | "media"
  | "seo"
  | "analytics"
  | "readers"
  | "comments"
  | "verifiedEmails"
  | "contacts"
  | "contactReplies"
  | "newsletter"
  | "adsPush"
  | "ads"
  | "adPlacements"
  | "push"
  | "people"
  | "users"
  | "roles"
  | "security"
  | "sessions"
  | "loginHistory"
  | "activityLogs"
  | "auditLogs"
  | "system"
  | "settings"
  | "backup"
  | "health"
  | "maintenance"
  | "searchPlaceholder"
  | "searching"
  | "noResults"
  | "logout"
  | "lightMode"
  | "darkMode"
  | "language"
  | "menu"
  | "closeMenu"
  | "comingSoon"
  | "comingSoonBody"
  | "loginTitle"
  | "loginSubtitle"
  | "emailOrUsername"
  | "email"
  | "password"
  | "loginButton"
  | "loggingIn"
  | "forgotPassword"
  | "invalidCredentials"
  | "loginFailed"
  | "setupTitle"
  | "setupSubtitle"
  | "setupDoneTitle"
  | "setupDoneBody"
  | "fullName"
  | "username"
  | "confirmPassword"
  | "passwordMismatch"
  | "passwordTooShort"
  | "createAdminButton"
  | "creatingAdmin"
  | "saveTheseTitle"
  | "saveTheseBody"
  | "totpSecret"
  | "otpauthUrl"
  | "recoveryCodes"
  | "copy"
  | "copied"
  | "savedConfirm"
  | "continueToLogin"
  | "totpTitle"
  | "totpSubtitle"
  | "totpCode"
  | "totpNotSetup"
  | "verifyButton"
  | "verifying"
  | "invalidCode"
  | "backToLogin"
  | "useRecoveryCode"
  | "forgotTitle"
  | "forgotSubtitle"
  | "sendCodeButton"
  | "sendingCode"
  | "codeSent"
  | "resetCode"
  | "newPassword"
  | "resetPasswordButton"
  | "resettingPassword"
  | "passwordResetDone"
  | "resetNotConfigured"
  | "resetFailed"
  | "overview"
  | "totalArticles"
  | "originalArticles"
  | "rssArticles"
  | "totalUsers"
  | "subscribers"
  | "totalComments"
  | "pendingComments"
  | "mediaItems"
  | "activeAds"
  | "trafficByDay"
  | "internalTrafficNote"
  | "popularNews"
  | "recentActivity"
  | "quickActions"
  | "views"
  | "noActivity"
  | "noPopular"
  | "noTraffic"
  | "loading"
  | "loadFailed"
  | "retry"
  | "ga4NotConfigured"
  | "ga4Configured"
  | "traffic"
  | "notifications"
  | "help"
  | "assignments"
  | "workflow"
  | "scheduled"
  | "bilingual"
  | "mediaFolders"
  | "totalViews"
  | "newContacts"
  | "publishedCountHint"
  | "enableTotp"
  | "enablingTotp"
  | "totpEnabled"
  | "totpEnableFailed"
  | "accountSuspended"
  | "botCheckLabel"
  | "botCheckLoading"
  | "botCheckHint"
  | "botCheckAnswerPlaceholder"
  | "botCheckNewQuestion"
  | "botCheckFailed"
  | "botCheckIncomplete"
  | "tooManyAttempts"
  | "staySignedIn"
  | "inactiveTitle"
  | "inactiveBody"
  | "signingOutIn"
  | "seconds";

export type AdminStrings = Record<AdminStringKey, string>;

const BN: AdminStrings = {
  appName: "দ্য বাংলাদেশ টাইমস",
  appTagline: "অ্যাডমিন প্যানেল",
  dashboard: "ড্যাশবোর্ড",
  news: "সংবাদ",
  newsList: "সব সংবাদ",
  newArticle: "নতুন সংবাদ",
  revisions: "রিভিশন",
  categories: "ক্যাটাগরি",
  tags: "ট্যাগ",
  content: "কনটেন্ট",
  pages: "পেজ",
  menus: "মেনু",
  homepage: "হোমপেজ",
  media: "মিডিয়া",
  seo: "এসইও",
  analytics: "অ্যানালিটিক্স",
  readers: "পাঠক",
  comments: "মন্তব্য",
  verifiedEmails: "যাচাইকৃত ইমেইল",
  contacts: "যোগাযোগ",
  contactReplies: "যোগাযোগের উত্তর",
  newsletter: "নিউজলেটার",
  adsPush: "বিজ্ঞাপন ও পুশ",
  ads: "বিজ্ঞাপন",
  adPlacements: "বিজ্ঞাপন স্থান",
  push: "পুশ নোটিফিকেশন",
  people: "ব্যবহারকারী",
  users: "ইউজার",
  roles: "রোল",
  security: "নিরাপত্তা",
  sessions: "সেশন",
  loginHistory: "লগইন ইতিহাস",
  activityLogs: "অ্যাক্টিভিটি লগ",
  auditLogs: "অডিট লগ",
  system: "সিস্টেম",
  settings: "সেটিংস",
  backup: "ব্যাকআপ",
  health: "সিস্টেম স্বাস্থ্য",
  maintenance: "রক্ষণাবেক্ষণ",
  searchPlaceholder: "সংবাদ, ইউজার, মন্তব্য, পেজ খুঁজুন…",
  searching: "খুঁজছি…",
  noResults: "কিছু পাওয়া যায়নি",
  logout: "লগ আউট",
  lightMode: "হালকা মোড",
  darkMode: "গাঢ় মোড",
  language: "ভাষা",
  menu: "মেনু",
  closeMenu: "মেনু বন্ধ করুন",
  comingSoon: "শীঘ্রই আসছে",
  comingSoonBody:
    "এই বিভাগটি এখনো তৈরি হচ্ছে। ড্যাশবোর্ড ও লগইন ইতিমধ্যে ব্যবহার করা যাবে।",
  loginTitle: "অ্যাডমিন লগইন",
  loginSubtitle: "দ্য বাংলাদেশ টাইমস পরিচালনা করতে সাইন ইন করুন",
  emailOrUsername: "ইমেইল বা ইউজারনেম",
  email: "ইমেইল",
  password: "পাসওয়ার্ড",
  loginButton: "লগইন",
  loggingIn: "লগইন হচ্ছে…",
  forgotPassword: "পাসওয়ার্ড ভুলে গেছেন?",
  invalidCredentials: "ইমেইল/ইউজারনেম বা পাসওয়ার্ড ভুল।",
  loginFailed: "লগইন করা যায়নি। আবার চেষ্টা করুন।",
  setupTitle: "প্রথম অ্যাডমিন তৈরি করুন",
  setupSubtitle:
    "এখনো কোনো অ্যাডমিন নেই। প্রথম সুপার অ্যাডমিন অ্যাকাউন্টটি তৈরি করুন।",
  setupDoneTitle: "অ্যাডমিন ইতিমধ্যে তৈরি হয়েছে",
  setupDoneBody: "সেটআপ সম্পন্ন হয়েছে। লগইন পেজে গিয়ে সাইন ইন করুন।",
  fullName: "পুরো নাম",
  username: "ইউজারনেম",
  confirmPassword: "পাসওয়ার্ড নিশ্চিত করুন",
  passwordMismatch: "দুটি পাসওয়ার্ড মিলছে না।",
  passwordTooShort: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।",
  createAdminButton: "অ্যাডমিন তৈরি করুন",
  creatingAdmin: "তৈরি হচ্ছে…",
  saveTheseTitle: "এগুলো এখনই সংরক্ষণ করুন",
  saveTheseBody:
    "এই তথ্য আর কখনো দেখানো হবে না। অথেনটিকেটর অ্যাপে সিক্রেটটি যোগ করুন এবং রিকভারি কোডগুলো নিরাপদ জায়গায় রাখুন।",
  totpSecret: "TOTP সিক্রেট",
  otpauthUrl: "অথেনটিকেটর URL",
  recoveryCodes: "রিকভারি কোড",
  copy: "কপি",
  copied: "কপি হয়েছে",
  savedConfirm: "আমি সিক্রেট ও রিকভারি কোড সংরক্ষণ করেছি",
  continueToLogin: "লগইনে যান",
  totpTitle: "দুই ধাপের যাচাই",
  totpSubtitle: "অথেনটিকেটর অ্যাপের ৬ সংখ্যার কোডটি লিখুন।",
  totpCode: "যাচাই কোড",
  totpNotSetup:
    "এই অ্যাকাউন্টে এখনো অথেনটিকেটর সেট করা হয়নি। একজন Super Admin-কে আপনার two-factor রিসেট করতে বলুন, অথবা Forgot password দিয়ে অ্যাকাউন্টটি পুনরুদ্ধার করুন।",
  verifyButton: "যাচাই করুন",
  verifying: "যাচাই হচ্ছে…",
  invalidCode: "কোডটি ভুল বা মেয়াদ শেষ। আবার চেষ্টা করুন।",
  backToLogin: "লগইনে ফিরুন",
  useRecoveryCode: "রিকভারি কোড ব্যবহার করুন",
  forgotTitle: "পাসওয়ার্ড রিসেট",
  forgotSubtitle: "আপনার ইমেইলে একটি ৬ সংখ্যার রিসেট কোড পাঠানো হবে।",
  sendCodeButton: "কোড পাঠান",
  sendingCode: "পাঠানো হচ্ছে…",
  codeSent:
    "এই ইমেইলের অ্যাকাউন্ট থাকলে রিসেট কোড পাঠানো হয়েছে। ইমেইল চেক করুন।",
  resetCode: "রিসেট কোড",
  newPassword: "নতুন পাসওয়ার্ড",
  resetPasswordButton: "পাসওয়ার্ড রিসেট করুন",
  resettingPassword: "রিসেট হচ্ছে…",
  passwordResetDone: "পাসওয়ার্ড বদলে গেছে। এখন লগইন করুন।",
  resetNotConfigured:
    "ইমেইল দিয়ে পাসওয়ার্ড রিসেট এখনো চালু হয়নি। সাইট অ্যাডমিনের সঙ্গে যোগাযোগ করুন।",
  resetFailed: "রিসেট করা যায়নি। কোডটি ঠিক আছে কি না দেখুন।",
  overview: "সারসংক্ষেপ",
  totalArticles: "মোট সংবাদ",
  originalArticles: "নিজস্ব সংবাদ",
  rssArticles: "আরএসএস সংবাদ",
  totalUsers: "মোট ইউজার",
  subscribers: "সাবস্ক্রাইবার",
  totalComments: "মন্তব্য",
  pendingComments: "অপেক্ষমাণ মন্তব্য",
  mediaItems: "মিডিয়া ফাইল",
  activeAds: "সক্রিয় বিজ্ঞাপন",
  trafficByDay: "দিন অনুযায়ী পড়া নিবন্ধ",
  internalTrafficNote: "শুধু অভ্যন্তরীণ হিসাব — প্রতিদিন পড়া আলাদা নিবন্ধের সংখ্যা (মোট ভিউ বা ভিজিট নয়)।",
  popularNews: "জনপ্রিয় সংবাদ",
  recentActivity: "সাম্প্রতিক কার্যক্রম",
  quickActions: "দ্রুত কাজ",
  views: "ভিউ",
  noActivity: "এখনো কোনো কার্যক্রম নেই।",
  noPopular: "এখনো জনপ্রিয় সংবাদের তথ্য নেই।",
  noTraffic: "এই সময়ের ভিজিটের তথ্য নেই।",
  loading: "লোড হচ্ছে…",
  loadFailed: "তথ্য লোড করা যায়নি।",
  retry: "আবার চেষ্টা করুন",
  ga4NotConfigured: "GA4 সংযুক্ত হয়নি",
  ga4Configured: "GA4 সংযুক্ত",
  traffic: "ট্রাফিক",
  notifications: "নোটিফিকেশন",
  help: "সাহায্য",
  assignments: "অ্যাসাইনমেন্ট",
  workflow: "ওয়ার্কফ্লো",
  scheduled: "নির্ধারিত সংবাদ",
  bilingual: "দ্বিভাষিক",
  mediaFolders: "মিডিয়া ফোল্ডার",
  totalViews: "মোট ভিউ",
  newContacts: "নতুন যোগাযোগ",
  publishedCountHint: "প্রকাশিত",
  enableTotp: "দুই ধাপের যাচাই চালু করুন",
  enablingTotp: "চালু হচ্ছে…",
  totpEnabled: "দুই ধাপের যাচাই চালু হয়েছে।",
  totpEnableFailed: "কোডটি মেলেনি। অথেনটিকেটর অ্যাপের বর্তমান কোডটি দিন।",
  accountSuspended: "এই অ্যাকাউন্টটি স্থগিত করা হয়েছে।",
  botCheckLabel: "আমি রোবট নই",
  botCheckLoading: "যাচাই লোড হচ্ছে…",
  botCheckHint: "আপনি রোবট নন তা প্রমাণ করতে নিচের অঙ্কটির উত্তর দিন।",
  botCheckAnswerPlaceholder: "উত্তর লিখুন",
  botCheckNewQuestion: "নতুন প্রশ্ন নিন",
  botCheckFailed: "রোবট যাচাই হয়নি। আবার চেষ্টা করুন।",
  botCheckIncomplete:
    "প্রথমে “আমি রোবট নই” টিক দিন এবং অঙ্কের উত্তর লিখুন।",
  tooManyAttempts:
    "অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।",
  staySignedIn: "সাইন ইন থাকুন",
  inactiveTitle: "আপনি কি এখনো আছেন?",
  inactiveBody: "নিষ্ক্রিয়তার কারণে শীঘ্রই লগ আউট হয়ে যাবেন।",
  signingOutIn: "লগ আউট হবে",
  seconds: "সেকেন্ডে",
};

const EN: AdminStrings = {
  appName: "The Bangladesh Times",
  appTagline: "Admin Panel",
  dashboard: "Dashboard",
  news: "News",
  newsList: "All News",
  newArticle: "New Article",
  revisions: "Revisions",
  categories: "Categories",
  tags: "Tags",
  content: "Content",
  pages: "Pages",
  menus: "Menus",
  homepage: "Homepage",
  media: "Media",
  seo: "SEO",
  analytics: "Analytics",
  readers: "Readers",
  comments: "Comments",
  verifiedEmails: "Verified emails",
  contacts: "Contacts",
  contactReplies: "Contact Replies",
  newsletter: "Newsletter",
  adsPush: "Ads & Push",
  ads: "Ads",
  adPlacements: "Ad Placements",
  push: "Push Notifications",
  people: "Users",
  users: "Users",
  roles: "Roles",
  security: "Security",
  sessions: "Sessions",
  loginHistory: "Login History",
  activityLogs: "Activity Logs",
  auditLogs: "Audit Logs",
  system: "System",
  settings: "Settings",
  backup: "Backup",
  health: "System Health",
  maintenance: "Maintenance",
  searchPlaceholder: "Search news, users, comments, pages…",
  searching: "Searching…",
  noResults: "No results found",
  logout: "Log out",
  lightMode: "Light mode",
  darkMode: "Dark mode",
  language: "Language",
  menu: "Menu",
  closeMenu: "Close menu",
  comingSoon: "Coming soon",
  comingSoonBody:
    "This section is still being built. The dashboard and login already work.",
  loginTitle: "Admin Login",
  loginSubtitle: "Sign in to manage The Bangladesh Times",
  emailOrUsername: "Email or username",
  email: "Email",
  password: "Password",
  loginButton: "Log in",
  loggingIn: "Logging in…",
  forgotPassword: "Forgot password?",
  invalidCredentials: "Email/username or password is incorrect.",
  loginFailed: "Could not log in. Please try again.",
  setupTitle: "Create the First Admin",
  setupSubtitle:
    "No admin exists yet. Create the first Super Admin account.",
  setupDoneTitle: "Admin already exists",
  setupDoneBody: "Setup is complete. Go to the login page to sign in.",
  fullName: "Full name",
  username: "Username",
  confirmPassword: "Confirm password",
  passwordMismatch: "The two passwords do not match.",
  passwordTooShort: "Password must be at least 8 characters.",
  createAdminButton: "Create admin",
  creatingAdmin: "Creating…",
  saveTheseTitle: "Save these now",
  saveTheseBody:
    "This information will never be shown again. Add the secret to your authenticator app and keep the recovery codes somewhere safe.",
  totpSecret: "TOTP secret",
  otpauthUrl: "Authenticator URL",
  recoveryCodes: "Recovery codes",
  copy: "Copy",
  copied: "Copied",
  savedConfirm: "I have saved the secret and recovery codes",
  continueToLogin: "Go to login",
  totpTitle: "Two-step verification",
  totpSubtitle: "Enter the 6-digit code from your authenticator app.",
  totpCode: "Verification code",
  totpNotSetup:
    "This account has no authenticator set up yet. Ask a Super Admin to reset two-factor authentication for your account, or recover the account with Forgot password.",
  verifyButton: "Verify",
  verifying: "Verifying…",
  invalidCode: "The code is wrong or expired. Try again.",
  backToLogin: "Back to login",
  useRecoveryCode: "Use a recovery code",
  forgotTitle: "Reset password",
  forgotSubtitle: "A 6-digit reset code will be sent to your email.",
  sendCodeButton: "Send code",
  sendingCode: "Sending…",
  codeSent:
    "If an account exists for this email, a reset code has been sent. Check your email.",
  resetCode: "Reset code",
  newPassword: "New password",
  resetPasswordButton: "Reset password",
  resettingPassword: "Resetting…",
  passwordResetDone: "Password changed. You can log in now.",
  resetNotConfigured:
    "Email password reset is not set up yet. Please contact the site admin.",
  resetFailed: "Could not reset. Check the code and try again.",
  overview: "Overview",
  totalArticles: "Total articles",
  originalArticles: "Original articles",
  rssArticles: "RSS articles",
  totalUsers: "Total users",
  subscribers: "Subscribers",
  totalComments: "Comments",
  pendingComments: "Pending comments",
  mediaItems: "Media files",
  activeAds: "Active ads",
  trafficByDay: "Articles read by day",
  internalTrafficNote: "Internal counts only — distinct articles read per day (by last read), not total views or visits.",
  popularNews: "Popular news",
  recentActivity: "Recent activity",
  quickActions: "Quick actions",
  views: "views",
  noActivity: "No activity yet.",
  noPopular: "No popular news data yet.",
  noTraffic: "No visit data for this period.",
  loading: "Loading…",
  loadFailed: "Could not load the data.",
  retry: "Try again",
  ga4NotConfigured: "GA4 not connected",
  ga4Configured: "GA4 connected",
  traffic: "Traffic",
  notifications: "Notifications",
  help: "Help",
  assignments: "Assignments",
  workflow: "Workflow",
  scheduled: "Scheduled",
  bilingual: "Bilingual",
  mediaFolders: "Media Folders",
  totalViews: "Total views",
  newContacts: "New contacts",
  publishedCountHint: "published",
  enableTotp: "Enable two-step verification",
  enablingTotp: "Enabling…",
  totpEnabled: "Two-step verification is on.",
  totpEnableFailed: "That code did not match. Enter the current code from your authenticator app.",
  accountSuspended: "This account is suspended.",
  botCheckLabel: "I'm not a robot",
  botCheckLoading: "Loading check…",
  botCheckHint: "To prove you're not a robot, answer the sum below.",
  botCheckAnswerPlaceholder: "Type the answer",
  botCheckNewQuestion: "Get a new question",
  botCheckFailed: "The robot check did not pass. Please try again.",
  botCheckIncomplete:
    "First tick “I'm not a robot” and answer the sum.",
  tooManyAttempts:
    "Too many failed attempts. Wait a little while and try again.",
  staySignedIn: "Stay signed in",
  inactiveTitle: "Are you still there?",
  inactiveBody: "You will be logged out soon because of inactivity.",
  signingOutIn: "Signing out in",
  seconds: "seconds",
};

export const ADMIN_STRINGS: Record<AdminLang, AdminStrings> = {
  bn: BN,
  en: EN,
};

export function translate(lang: AdminLang, key: AdminStringKey): string {
  return ADMIN_STRINGS[lang][key];
}

/** Bound translate function passed down to pages. */
export type TFn = (key: AdminStringKey) => string;
