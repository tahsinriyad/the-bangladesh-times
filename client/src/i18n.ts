// Interface languages for the News Portal.
//
// English is the default: a first visit renders entirely in English. The
// reader can switch to Bangla or another language from the menu in the
// dateline bar; the choice is remembered in localStorage. Everything the
// portal itself says — navigation, headings, buttons, the strips, the
// newsletter box, dates and "x min ago" labels — comes from the tables
// below. Story headlines and summaries are publisher content; when the
// chosen language differs from a story's own language, the client asks
// the translateArticles action for a translation (cached server-side), so
// the whole page, stories included, reads in the chosen language.

export const LANG_CODES = [
  "en",
  "bn",
  "hi",
  "ur",
  "ar",
  "es",
  "fr",
  "de",
  "ru",
  "zh",
] as const;

export type LangCode = (typeof LANG_CODES)[number];

export const LANG_NAMES: Record<LangCode, string> = {
  en: "English",
  bn: "বাংলা",
  hi: "हिन्दी",
  ur: "اردو",
  ar: "العربية",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  ru: "Русский",
  zh: "中文",
};

// Languages written right-to-left.
export const RTL_LANGS: ReadonlySet<LangCode> = new Set(["ar", "ur"]);

const LOCALES: Record<LangCode, string> = {
  en: "en-GB",
  bn: "bn-BD",
  hi: "hi-IN",
  ur: "ur-PK",
  ar: "ar-EG",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  ru: "ru-RU",
  zh: "zh-CN",
};

export function isLangCode(value: string | null): value is LangCode {
  return value != null && (LANG_CODES as readonly string[]).includes(value);
}

/** Fills {name} placeholders in a UI string. */
export function fill(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    String(vars[name] ?? `{${name}}`),
  );
}

export type UiStrings = {
  nav: Record<
    | "front"
    | "live"
    | "world"
    | "bangladesh"
    | "opinion"
    | "business"
    | "technology"
    | "sports"
    | "entertainment"
    | "health"
    | "science"
    | "bangla"
    | "photos"
    | "archive"
    | "saved"
    | "history",
    string
  >;
  sections: Record<
    | "top"
    | "world"
    | "bangladesh"
    | "opinion"
    | "business"
    | "technology"
    | "sports"
    | "entertainment"
    | "health"
    | "science"
    | "bangla",
    string
  >;
  prayers: Record<"fajr" | "dhuhr" | "asr" | "maghrib" | "isha", string>;
  conditions: Record<string, string>;
  language: string;
  dhakaEdition: string;
  updated: string;
  refresh: string;
  updating: string;
  refreshAria: string;
  dark: string;
  light: string;
  switchToDark: string;
  switchToLight: string;
  weather: string;
  weatherAria: string;
  humidity: string;
  wind: string;
  prayerTimes: string;
  prayerAria: string;
  breaking: string;
  tagline: string;
  marketsAria: string;
  gold: string;
  searchLabel: string;
  searchPlaceholder: string;
  search: string;
  clear: string;
  searchHint: string;
  latestHeadlines: string;
  sectionsAria: string;
  loadingTitle: string;
  loadingSub: string;
  loadErrorTitle: string;
  loadErrorSub: string;
  tryAgain: string;
  justNow: string;
  minAgo: string;
  hrAgo: string;
  dayAgo: string;
  daysAgo: string;
  advertisement: string;
  yourAdHere: string;
  adText: string;
  publisher: string;
  topic: string;
  all: string;
  allTopics: string;
  clearFilters: string;
  filterAria: string;
  saveStory: string;
  removeSaved: string;
  savedLabel: string;
  saveForLater: string;
  shareStory: string;
  linkCopied: string;
  copyFailed: string;
  resultsFor: string;
  resultsSub: string;
  storyWord: string;
  storiesWord: string;
  updateWord: string;
  updatesWord: string;
  readWord: string;
  readsWord: string;
  fromWord: string;
  onWord: string;
  liveBlog: string;
  rollingCoverage: string;
  liveIntro: string;
  clearHistoryBtn: string;
  clearing: string;
  clearHistoryAria: string;
  historyIntro: string;
  photosIntro: string;
  photoOf: string;
  photoOfDay: string;
  photoPrev: string;
  photoNext: string;
  readTheStory: string;
  closePhoto: string;
  viewPhoto: string;
  pickDay: string;
  today: string;
  yesterday: string;
  archiveIntro: string;
  theLatest: string;
  top5Title: string;
  top5Kicker: string;
  top5Intro: string;
  mostRead: string;
  mostReadIntro: string;
  galleryLink: string;
  moreLink: string;
  back: string;
  backAria: string;
  textSize: string;
  textSmaller: string;
  textBigger: string;
  by: string;
  noSummary: string;
  readFullAt: string;
  moreToRead: string;
  nlKicker: string;
  nlIntro: string;
  nlCountOne: string;
  nlCountMany: string;
  nlLastSent: string;
  nlNoneSent: string;
  nlSignedUpAs: string;
  nlUnsubscribe: string;
  nlRemoving: string;
  nlEmailLabel: string;
  nlJoin: string;
  nlJoining: string;
  nlSendNow: string;
  nlSending: string;
  nlSendNote: string;
  nlAlreadyOnList: string;
  nlWelcome: string;
  nlRemoved: string;
  nlNotOnList: string;
  nlEnterEmail: string;
  nlAddFailed: string;
  nlUpdateFailed: string;
  nlSendFailed: string;
  nlSentTo: string;
  nlAlreadySent: string;
  nlNoSubscribers: string;
  footerAbout: string;
  lastUpdatedLabel: string;
  editionCount: string;
  emptyFilterTitle: string;
  emptyFilterSub: string;
  emptySearchTitle: string;
  emptySearchSub: string;
  emptySavedTitle: string;
  emptySavedSub: string;
  emptyHistoryTitle: string;
  emptyHistorySub: string;
  emptyPhotosTitle: string;
  emptyPhotosSub: string;
  emptyLiveTitle: string;
  emptyLiveSub: string;
  emptyArchiveTitle: string;
  emptyArchiveSub: string;
  emptyDefaultTitle: string;
  emptyDefaultSub: string;
  refreshWires: string;
  wiresUnreachable: string;
  wiresFailed: string;
  historyClearFailed: string;
};

const en: UiStrings = {
  nav: {
    front: "Front Page",
    live: "Live",
    world: "World",
    bangladesh: "Bangladesh",
    opinion: "Opinion",
    business: "Business",
    technology: "Technology",
    sports: "Sports",
    entertainment: "Entertainment",
    health: "Health",
    science: "Science",
    bangla: "Bangla",
    photos: "Photos",
    archive: "Archive",
    saved: "Saved",
    history: "Recently Read",
  },
  sections: {
    top: "Top Story",
    world: "World",
    bangladesh: "Bangladesh",
    opinion: "Opinion",
    business: "Business",
    technology: "Technology",
    sports: "Sports",
    entertainment: "Entertainment",
    health: "Health",
    science: "Science & Environment",
    bangla: "Bangla",
  },
  prayers: {
    fajr: "Fajr",
    dhuhr: "Dhuhr",
    asr: "Asr",
    maghrib: "Maghrib",
    isha: "Isha",
  },
  conditions: {
    "Clear sky": "Clear sky",
    "Mainly clear": "Mainly clear",
    "Partly cloudy": "Partly cloudy",
    Overcast: "Overcast",
    Fog: "Fog",
    Drizzle: "Drizzle",
    Rain: "Rain",
    Snow: "Snow",
    "Rain showers": "Rain showers",
    "Snow showers": "Snow showers",
    Thunderstorm: "Thunderstorm",
  },
  language: "Language",
  dhakaEdition: "Dhaka Edition",
  updated: "Updated",
  refresh: "Refresh",
  updating: "Updating…",
  refreshAria: "Refresh the news",
  dark: "Dark",
  light: "Light",
  switchToDark: "Switch to dark mode",
  switchToLight: "Switch to light mode",
  weather: "Weather",
  weatherAria: "Weather in Dhaka and Khulna",
  humidity: "Humidity",
  wind: "Wind",
  prayerTimes: "Prayer times",
  prayerAria: "Prayer times for Dhaka and Khulna",
  breaking: "Breaking",
  tagline: "World · Bangladesh · Business · Sports — in English & Bangla",
  marketsAria:
    "Markets: dollar to taka rate, gold price and the Dhaka Stock Exchange index",
  gold: "Gold",
  searchLabel: "Search the news",
  searchPlaceholder: "Search headlines…",
  search: "Search",
  clear: "Clear",
  searchHint: "Type at least two characters to search the headlines.",
  latestHeadlines: "Latest headlines",
  sectionsAria: "News sections",
  loadingTitle: "Setting the front page…",
  loadingSub: "Gathering the latest wires from Dhaka and around the world.",
  loadErrorTitle: "The edition failed to load",
  loadErrorSub: "Something went wrong while laying out this page.",
  tryAgain: "Try again",
  justNow: "Just now",
  minAgo: "{n} min ago",
  hrAgo: "{n} hr ago",
  dayAgo: "1 day ago",
  daysAgo: "{n} days ago",
  advertisement: "Advertisement",
  yourAdHere: "Your ad here",
  adText:
    "This space is reserved for advertising. Reach readers across Bangladesh and the world.",
  publisher: "Publisher",
  topic: "Topic",
  all: "All",
  allTopics: "All topics",
  clearFilters: "Clear filters",
  filterAria: "Filter stories by publisher and topic",
  saveStory: "Save this story",
  removeSaved: "Remove from saved stories",
  savedLabel: "Saved",
  saveForLater: "Save for later",
  shareStory: "Share this story",
  linkCopied: "Link copied",
  copyFailed: "Could not copy the link",
  resultsFor: "Results for “{query}”",
  resultsSub: "{count} {word} in the archive",
  storyWord: "story",
  storiesWord: "stories",
  updateWord: "update",
  updatesWord: "updates",
  readWord: "read",
  readsWord: "reads",
  fromWord: "from",
  onWord: "on",
  liveBlog: "Live Blog",
  rollingCoverage: "Rolling coverage",
  liveIntro:
    "Every story from the wires in the last twelve hours, newest first. This page checks for new updates on its own every minute — {count} {word} so far.",
  clearHistoryBtn: "Clear history",
  clearing: "Clearing…",
  clearHistoryAria: "Clear the reading history",
  historyIntro: "The stories you have opened, most recent first.",
  photosIntro:
    "The most-read pictures on the wire in the last 48 hours. Tap any photo to view it full-screen.",
  photoOf: "Photo {n} of {total}",
  photoOfDay: "Photo of the Day",
  photoPrev: "← Prev",
  photoNext: "Next →",
  readTheStory: "Read the story",
  closePhoto: "Close the photo viewer",
  viewPhoto: "View photo full-screen: {title}",
  pickDay: "Pick a day",
  today: "Today",
  yesterday: "Yesterday",
  archiveIntro:
    "{date} — {count} {word} published. The archive keeps every story the wires carry.",
  theLatest: "The Latest",
  top5Title: "Today's Top 5",
  top5Kicker: "The morning digest",
  top5Intro:
    "The five stories that matter most this morning — the most-read of the last 24 hours.",
  mostRead: "Most Read",
  mostReadIntro: "The stories readers have opened most in the last 48 hours.",
  galleryLink: "The gallery →",
  moreLink: "More {section} →",
  back: "Back",
  backAria: "Back to the front page",
  textSize: "Reader text size",
  textSmaller: "Make the text smaller",
  textBigger: "Make the text bigger",
  by: "By",
  noSummary:
    "This wire story was published without a summary. Read the full report at the source.",
  readFullAt: "Read the full story at {source}",
  moreToRead: "More to read",
  nlKicker: "Newsletter",
  nlIntro:
    "The day's essential stories, gathered in one short email and sent free every morning at 7:00 AM Dhaka time. Join the list and the next briefing lands in your inbox tomorrow morning.",
  nlCountOne: "{count} subscriber",
  nlCountMany: "{count} subscribers",
  nlLastSent: "Last briefing sent {when} to {count}",
  nlNoneSent: "No briefing sent yet",
  nlSignedUpAs: "Signed up as",
  nlUnsubscribe: "Unsubscribe",
  nlRemoving: "Removing…",
  nlEmailLabel: "Email address for the newsletter",
  nlJoin: "Join the list",
  nlJoining: "Joining…",
  nlSendNow: "Send today's briefing now",
  nlSending: "Sending…",
  nlSendNote:
    "Sends once a day — if today's briefing already went out, this reports that instead of sending twice.",
  nlAlreadyOnList:
    "That address is already on the list — the next briefing arrives tomorrow at 7:00 AM.",
  nlWelcome: "You're on the list — the next briefing arrives tomorrow at 7:00 AM.",
  nlRemoved: "You've been removed from the list.",
  nlNotOnList: "That address wasn't on the list.",
  nlEnterEmail: "Enter your email address first.",
  nlAddFailed: "That email could not be added — please check it and try again.",
  nlUpdateFailed: "Could not update the list just now — please try again.",
  nlSendFailed: "The briefing could not be sent just now — please try again.",
  nlSentTo: "Today's briefing is on its way to {word}.",
  nlAlreadySent:
    "Today's briefing has already been sent — the next one goes out tomorrow at 7:00 AM.",
  nlNoSubscribers: "Nobody is on the list yet — join above and the briefings will start.",
  footerAbout:
    "Headlines and summaries are reported by their publishers and refresh every hour. Tap any story to read it in full at the source.",
  lastUpdatedLabel: "Last updated",
  editionCount: "· {count} stories in this edition",
  emptyFilterTitle: "No stories match this filter",
  emptyFilterSub:
    "No publisher or topic in this view has a story like that at the moment. Clear the filter to see everything.",
  emptySearchTitle: "No stories match “{query}”",
  emptySearchSub: "Try a shorter or different search — new stories arrive every hour.",
  emptySavedTitle: "No saved stories yet",
  emptySavedSub: "Tap the bookmark on any story and it will wait for you here.",
  emptyHistoryTitle: "Nothing read yet",
  emptyHistorySub:
    "Stories you open will appear here, so you can pick up where you left off.",
  emptyPhotosTitle: "No photos on the wire yet",
  emptyPhotosSub:
    "The wires have not filed pictures in the last two days. Refresh to check again.",
  emptyLiveTitle: "No live updates right now",
  emptyLiveSub:
    "Nothing has been published in the last twelve hours. This page checks again on its own every minute.",
  emptyArchiveTitle: "No stories that day",
  emptyArchiveSub:
    "Nothing was published on that date in the archive. Try another day.",
  emptyDefaultTitle: "No stories on the wire yet",
  emptyDefaultSub: "The presses are quiet for a moment. Refresh to pull the latest headlines.",
  refreshWires: "Refresh the wires",
  wiresUnreachable:
    "Some wires were unreachable just now — showing the latest cached edition.",
  wiresFailed: "Could not reach the wires — showing the latest cached edition.",
  historyClearFailed: "Could not clear your reading history — please try again.",
};

const bn: UiStrings = {
  nav: {
    front: "প্রথম পাতা",
    live: "লাইভ",
    world: "বিশ্ব",
    bangladesh: "বাংলাদেশ",
    opinion: "মতামত",
    business: "বাণিজ্য",
    technology: "প্রযুক্তি",
    sports: "খেলা",
    entertainment: "বিনোদন",
    health: "স্বাস্থ্য",
    science: "বিজ্ঞান",
    bangla: "বাংলা",
    photos: "ছবি",
    archive: "আর্কাইভ",
    saved: "সংরক্ষিত",
    history: "সম্প্রতি পড়া",
  },
  sections: {
    top: "শীর্ষ খবর",
    world: "বিশ্ব",
    bangladesh: "বাংলাদেশ",
    opinion: "মতামত",
    business: "বাণিজ্য",
    technology: "প্রযুক্তি",
    sports: "খেলা",
    entertainment: "বিনোদন",
    health: "স্বাস্থ্য",
    science: "বিজ্ঞান ও পরিবেশ",
    bangla: "বাংলা",
  },
  prayers: {
    fajr: "ফজর",
    dhuhr: "যোহর",
    asr: "আসর",
    maghrib: "মাগরিব",
    isha: "এশা",
  },
  conditions: {
    "Clear sky": "পরিষ্কার আকাশ",
    "Mainly clear": "প্রায় পরিষ্কার",
    "Partly cloudy": "আংশিক মেঘলা",
    Overcast: "মেঘাচ্ছন্ন",
    Fog: "কুয়াশা",
    Drizzle: "গুঁড়ি গুঁড়ি বৃষ্টি",
    Rain: "বৃষ্টি",
    Snow: "তুষার",
    "Rain showers": "বৃষ্টিপাত",
    "Snow showers": "তুষারপাত",
    Thunderstorm: "বজ্রঝড়",
  },
  language: "ভাষা",
  dhakaEdition: "ঢাকা সংস্করণ",
  updated: "হালনাগাদ",
  refresh: "রিফ্রেশ",
  updating: "হালনাগাদ হচ্ছে…",
  refreshAria: "খবর রিফ্রেশ করুন",
  dark: "ডার্ক",
  light: "লাইট",
  switchToDark: "ডার্ক মোডে যান",
  switchToLight: "লাইট মোডে যান",
  weather: "আবহাওয়া",
  weatherAria: "ঢাকা ও খুলনার আবহাওয়া",
  humidity: "আর্দ্রতা",
  wind: "বাতাস",
  prayerTimes: "নামাজের সময়",
  prayerAria: "ঢাকা ও খুলনার নামাজের সময়",
  breaking: "ব্রেকিং",
  tagline: "বিশ্ব · বাংলাদেশ · বাণিজ্য · খেলা — ইংরেজি ও বাংলায়",
  marketsAria: "বাজার: ডলার-টাকার হার, সোনার দাম ও ঢাকা স্টক এক্সচেঞ্জ সূচক",
  gold: "সোনা",
  searchLabel: "খবর খুঁজুন",
  searchPlaceholder: "শিরোনাম খুঁজুন…",
  search: "খুঁজুন",
  clear: "মুছুন",
  searchHint: "শিরোনাম খুঁজতে অন্তত দুটি অক্ষর লিখুন।",
  latestHeadlines: "সর্বশেষ শিরোনাম",
  sectionsAria: "খবরের বিভাগ",
  loadingTitle: "প্রথম পাতা সাজানো হচ্ছে…",
  loadingSub: "ঢাকা ও সারা বিশ্বের সর্বশেষ খবর সংগ্রহ করা হচ্ছে।",
  loadErrorTitle: "সংস্করণটি লোড করা যায়নি",
  loadErrorSub: "পাতাটি সাজাতে গিয়ে কিছু একটা সমস্যা হয়েছে।",
  tryAgain: "আবার চেষ্টা করুন",
  justNow: "এইমাত্র",
  minAgo: "{n} মিনিট আগে",
  hrAgo: "{n} ঘণ্টা আগে",
  dayAgo: "১ দিন আগে",
  daysAgo: "{n} দিন আগে",
  advertisement: "বিজ্ঞাপন",
  yourAdHere: "আপনার বিজ্ঞাপন এখানে",
  adText:
    "এই জায়গাটি বিজ্ঞাপনের জন্য সংরক্ষিত। বাংলাদেশ ও সারা বিশ্বের পাঠকের কাছে পৌঁছান।",
  publisher: "প্রকাশক",
  topic: "বিষয়",
  all: "সব",
  allTopics: "সব বিষয়",
  clearFilters: "ফিল্টার মুছুন",
  filterAria: "প্রকাশক ও বিষয় অনুযায়ী খবর ছাঁকুন",
  saveStory: "খবরটি সংরক্ষণ করুন",
  removeSaved: "সংরক্ষিত থেকে সরান",
  savedLabel: "সংরক্ষিত",
  saveForLater: "পরে পড়ার জন্য রাখুন",
  shareStory: "খবরটি শেয়ার করুন",
  linkCopied: "লিংক কপি হয়েছে",
  copyFailed: "লিংক কপি করা যায়নি",
  resultsFor: "“{query}” এর ফলাফল",
  resultsSub: "আর্কাইভে {count}টি {word}",
  storyWord: "খবর",
  storiesWord: "খবর",
  updateWord: "আপডেট",
  updatesWord: "আপডেট",
  readWord: "বার পড়া",
  readsWord: "বার পড়া",
  fromWord: "থেকে",
  onWord: "বিষয়ে",
  liveBlog: "লাইভ ব্লগ",
  rollingCoverage: "চলমান কভারেজ",
  liveIntro:
    "গত বারো ঘণ্টায় সব সংবাদমাধ্যমের প্রতিটি খবর, নতুনগুলো আগে। এই পাতা নিজে নিজে প্রতি মিনিটে নতুন আপডেট খোঁজে — এখন পর্যন্ত {count}টি {word}।",
  clearHistoryBtn: "ইতিহাস মুছুন",
  clearing: "মোছা হচ্ছে…",
  clearHistoryAria: "পড়ার ইতিহাস মুছুন",
  historyIntro: "আপনি যেসব খবর খুলেছেন, সবচেয়ে সাম্প্রতিকগুলো আগে।",
  photosIntro:
    "গত ৪৮ ঘণ্টায় সংবাদমাধ্যমের সবচেয়ে বেশি পড়া ছবি। যেকোনো ছবিতে চাপ দিলে পুরো স্ক্রিনে দেখা যাবে।",
  photoOf: "{total}টি ছবির {n} নম্বর",
  photoOfDay: "দিনের ছবি",
  photoPrev: "← আগের",
  photoNext: "পরের →",
  readTheStory: "খবরটি পড়ুন",
  closePhoto: "ছবি দেখা বন্ধ করুন",
  viewPhoto: "পুরো স্ক্রিনে ছবি দেখুন: {title}",
  pickDay: "একটি দিন বেছে নিন",
  today: "আজ",
  yesterday: "গতকাল",
  archiveIntro:
    "{date} — {count}টি {word} প্রকাশিত হয়েছে। আর্কাইভে সব খবরই থেকে যায়।",
  theLatest: "সর্বশেষ",
  top5Title: "আজকের শীর্ষ ৫",
  top5Kicker: "সকালের সারসংক্ষেপ",
  top5Intro: "আজ সকালে সবচেয়ে গুরুত্বপূর্ণ পাঁচটি খবর — গত ২৪ ঘণ্টায় সবচেয়ে বেশি পড়া।",
  mostRead: "সবচেয়ে বেশি পড়া",
  mostReadIntro: "গত ৪৮ ঘণ্টায় পাঠকেরা সবচেয়ে বেশি যেসব খবর খুলেছেন।",
  galleryLink: "গ্যালারি →",
  moreLink: "আরও {section} →",
  back: "ফিরুন",
  backAria: "প্রথম পাতায় ফিরুন",
  textSize: "পড়ার লেখার আকার",
  textSmaller: "লেখা ছোট করুন",
  textBigger: "লেখা বড় করুন",
  by: "লিখেছেন",
  noSummary:
    "এই খবরটি সারসংক্ষেপ ছাড়াই প্রকাশিত হয়েছে। পুরো প্রতিবেদনটি মূল সূত্রে পড়ুন।",
  readFullAt: "{source} এ পুরো খবরটি পড়ুন",
  moreToRead: "আরও পড়ুন",
  nlKicker: "নিউজলেটার",
  nlIntro:
    "দিনের গুরুত্বপূর্ণ খবরগুলো একটি ছোট ইমেইলে সাজিয়ে প্রতিদিন সকাল ৭টায় (ঢাকার সময়) বিনামূল্যে পাঠানো হয়। তালিকায় যোগ দিন, আগামীকাল সকালে পরের ব্রিফিংটি আপনার ইনবক্সে পৌঁছে যাবে।",
  nlCountOne: "{count} জন গ্রাহক",
  nlCountMany: "{count} জন গ্রাহক",
  nlLastSent: "সর্বশেষ ব্রিফিং পাঠানো হয়েছে {when}, {count} জনকে",
  nlNoneSent: "এখনও কোনো ব্রিফিং পাঠানো হয়নি",
  nlSignedUpAs: "যোগ দিয়েছেন এই ঠিকানায়",
  nlUnsubscribe: "সদস্যতা বাতিল করুন",
  nlRemoving: "সরানো হচ্ছে…",
  nlEmailLabel: "নিউজলেটারের জন্য ইমেইল ঠিকানা",
  nlJoin: "তালিকায় যোগ দিন",
  nlJoining: "যোগ হচ্ছে…",
  nlSendNow: "আজকের ব্রিফিং এখনই পাঠান",
  nlSending: "পাঠানো হচ্ছে…",
  nlSendNote:
    "দিনে একবারই পাঠানো হয় — আজকের ব্রিফিং ইতিমধ্যে গিয়ে থাকলে দুবার না পাঠিয়ে সেটাই জানানো হবে।",
  nlAlreadyOnList:
    "এই ঠিকানাটি ইতিমধ্যে তালিকায় আছে — পরের ব্রিফিং আগামীকাল সকাল ৭টায় আসবে।",
  nlWelcome: "আপনি তালিকায় যোগ দিয়েছেন — পরের ব্রিফিং আগামীকাল সকাল ৭টায় আসবে।",
  nlRemoved: "আপনাকে তালিকা থেকে সরিয়ে দেওয়া হয়েছে।",
  nlNotOnList: "এই ঠিকানাটি তালিকায় ছিল না।",
  nlEnterEmail: "আগে আপনার ইমেইল ঠিকানা লিখুন।",
  nlAddFailed: "ইমেইলটি যোগ করা যায়নি — যাচাই করে আবার চেষ্টা করুন।",
  nlUpdateFailed: "তালিকা হালনাগাদ করা যায়নি — আবার চেষ্টা করুন।",
  nlSendFailed: "ব্রিফিংটি এখন পাঠানো যায়নি — আবার চেষ্টা করুন।",
  nlSentTo: "আজকের ব্রিফিং {count} জন গ্রাহকের কাছে পাঠানো হচ্ছে।",
  nlAlreadySent:
    "আজকের ব্রিফিং ইতিমধ্যে পাঠানো হয়েছে — পরেরটি আগামীকাল সকাল ৭টায় যাবে।",
  nlNoSubscribers: "তালিকায় এখনও কেউ নেই — উপরে যোগ দিলেই ব্রিফিং শুরু হবে।",
  footerAbout:
    "শিরোনাম ও সারসংক্ষেপ সংশ্লিষ্ট প্রকাশকের, প্রতি ঘণ্টায় হালনাগাদ হয়। যেকোনো খবরে চাপ দিলে পুরোটা মূল সূত্রে পড়া যাবে।",
  lastUpdatedLabel: "সর্বশেষ হালনাগাদ",
  editionCount: "· এই সংস্করণে {count}টি খবর",
  emptyFilterTitle: "এই ফিল্টারে কোনো খবর মেলেনি",
  emptyFilterSub:
    "এই ভিউতে কোনো প্রকাশক বা বিষয়ে এই মুহূর্তে এমন খবর নেই। ফিল্টার মুছে সবকিছু দেখুন।",
  emptySearchTitle: "“{query}” এর সঙ্গে কোনো খবর মেলেনি",
  emptySearchSub: "ছোট বা অন্য কোনো শব্দে খুঁজুন — প্রতি ঘণ্টায় নতুন খবর আসে।",
  emptySavedTitle: "এখনও কোনো খবর সংরক্ষণ করা হয়নি",
  emptySavedSub: "যেকোনো খবরের বুকমার্কে চাপ দিন, সেটি এখানে আপনার জন্য অপেক্ষা করবে।",
  emptyHistoryTitle: "এখনও কিছু পড়া হয়নি",
  emptyHistorySub: "আপনি যেসব খবর খুলবেন সেগুলো এখানে আসবে, যাতে যেখানে ছেড়েছিলেন সেখান থেকে আবার পড়তে পারেন।",
  emptyPhotosTitle: "এখনও কোনো ছবি আসেনি",
  emptyPhotosSub: "গত দুই দিনে সংবাদমাধ্যমগুলো কোনো ছবি পাঠায়নি। রিফ্রেশ করে আবার দেখুন।",
  emptyLiveTitle: "এখন কোনো লাইভ আপডেট নেই",
  emptyLiveSub:
    "গত বারো ঘণ্টায় কিছু প্রকাশিত হয়নি। এই পাতা নিজে নিজে প্রতি মিনিটে আবার খোঁজে।",
  emptyArchiveTitle: "ওই দিন কোনো খবর নেই",
  emptyArchiveSub:
    "আর্কাইভে ওই তারিখে কিছু প্রকাশিত হয়নি। অন্য দিন চেষ্টা করুন।",
  emptyDefaultTitle: "এখনও কোনো খবর আসেনি",
  emptyDefaultSub: "সংবাদমাধ্যমগুলো একটু চুপচাপ। রিফ্রেশ করে সর্বশেষ শিরোনাম টানুন।",
  refreshWires: "খবর রিফ্রেশ করুন",
  wiresUnreachable:
    "কিছু সংবাদমাধ্যমে এখন পৌঁছানো যায়নি — সর্বশেষ সংরক্ষিত সংস্করণ দেখানো হচ্ছে।",
  wiresFailed: "সংবাদমাধ্যমে পৌঁছানো যায়নি — সর্বশেষ সংরক্ষিত সংস্করণ দেখানো হচ্ছে।",
  historyClearFailed: "পড়ার ইতিহাস মোছা যায়নি — আবার চেষ্টা করুন।",
};

const hi: UiStrings = {
  nav: {
    front: "मुख्य पृष्ठ",
    live: "लाइव",
    world: "विश्व",
    bangladesh: "बांग्लादेश",
    opinion: "मत",
    business: "व्यापार",
    technology: "तकनीक",
    sports: "खेल",
    entertainment: "मनोरंजन",
    health: "स्वास्थ्य",
    science: "विज्ञान",
    bangla: "बांग्ला",
    photos: "तस्वीरें",
    archive: "अभिलेख",
    saved: "सहेजे गए",
    history: "हाल में पढ़े",
  },
  sections: {
    top: "मुख्य खबर",
    world: "विश्व",
    bangladesh: "बांग्लादेश",
    opinion: "मत",
    business: "व्यापार",
    technology: "तकनीक",
    sports: "खेल",
    entertainment: "मनोरंजन",
    health: "स्वास्थ्य",
    science: "विज्ञान और पर्यावरण",
    bangla: "बांग्ला",
  },
  prayers: { fajr: "फ़ज्र", dhuhr: "ज़ुहर", asr: "अस्र", maghrib: "मग़रिब", isha: "इशा" },
  conditions: {
    "Clear sky": "साफ़ आसमान",
    "Mainly clear": "लगभग साफ़",
    "Partly cloudy": "आंशिक बादल",
    Overcast: "बादल छाए",
    Fog: "कोहरा",
    Drizzle: "बूंदाबांदी",
    Rain: "बारिश",
    Snow: "बर्फ़",
    "Rain showers": "बारिश की बौछारें",
    "Snow showers": "बर्फ़बारी",
    Thunderstorm: "आंधी-तूफ़ान",
  },
  language: "भाषा",
  dhakaEdition: "ढाका संस्करण",
  updated: "अपडेट किया गया",
  refresh: "रीफ़्रेश",
  updating: "अपडेट हो रहा है…",
  refreshAria: "समाचार रीफ़्रेश करें",
  dark: "डार्क",
  light: "लाइट",
  switchToDark: "डार्क मोड पर जाएं",
  switchToLight: "लाइट मोड पर जाएं",
  weather: "मौसम",
  weatherAria: "ढाका और खुलना का मौसम",
  humidity: "नमी",
  wind: "हवा",
  prayerTimes: "नमाज़ का समय",
  prayerAria: "ढाका और खुलना के लिए नमाज़ का समय",
  breaking: "ताज़ा खबर",
  tagline: "विश्व · बांग्लादेश · व्यापार · खेल — अंग्रेज़ी और Bangla में",
  marketsAria: "बाज़ार: डॉलर-टका दर, सोने की कीमत और ढाका स्टॉक एक्सचेंज सूचकांक",
  gold: "सोना",
  searchLabel: "समाचार खोजें",
  searchPlaceholder: "सुर्खियाँ खोजें…",
  search: "खोजें",
  clear: "साफ़ करें",
  searchHint: "सुर्खियाँ खोजने के लिए कम से कम दो अक्षर लिखें।",
  latestHeadlines: "ताज़ा सुर्खियाँ",
  sectionsAria: "समाचार वर्ग",
  loadingTitle: "मुख्य पृष्ठ तैयार हो रहा है…",
  loadingSub: "ढाका और दुनिया भर की ताज़ा खबरें इकट्ठा की जा रही हैं।",
  loadErrorTitle: "संस्करण लोड नहीं हो सका",
  loadErrorSub: "इस पृष्ठ को तैयार करते समय कुछ गड़बड़ हो गई।",
  tryAgain: "फिर कोशिश करें",
  justNow: "अभी-अभी",
  minAgo: "{n} मिनट पहले",
  hrAgo: "{n} घंटे पहले",
  dayAgo: "1 दिन पहले",
  daysAgo: "{n} दिन पहले",
  advertisement: "विज्ञापन",
  yourAdHere: "आपका विज्ञापन यहाँ",
  adText: "यह स्थान विज्ञापन के लिए आरक्षित है। बांग्लादेश और दुनिया भर के पाठकों तक पहुँचें।",
  publisher: "प्रकाशक",
  topic: "विषय",
  all: "सभी",
  allTopics: "सभी विषय",
  clearFilters: "फ़िल्टर हटाएं",
  filterAria: "प्रकाशक और विषय के अनुसार खबरें छांटें",
  saveStory: "इस खबर को सहेजें",
  removeSaved: "सहेजे गए से हटाएं",
  savedLabel: "सहेजा गया",
  saveForLater: "बाद के लिए सहेजें",
  shareStory: "इस खबर को साझा करें",
  linkCopied: "लिंक कॉपी हो गया",
  copyFailed: "लिंक कॉपी नहीं हो सका",
  resultsFor: "“{query}” के परिणाम",
  resultsSub: "संग्रह में {count} {word}",
  storyWord: "खबर",
  storiesWord: "खबरें",
  updateWord: "अपडेट",
  updatesWord: "अपडेट",
  readWord: "बार पढ़ा गया",
  readsWord: "बार पढ़ा गया",
  fromWord: "से",
  onWord: "पर",
  liveBlog: "लाइव ब्लॉग",
  rollingCoverage: "लगातार कवरेज",
  liveIntro:
    "पिछले बारह घंटों की हर खबर, सबसे नई पहले। यह पृष्ठ हर मिनट खुद नए अपडेट खोजता है — अब तक {count} {word}।",
  clearHistoryBtn: "इतिहास साफ़ करें",
  clearing: "साफ़ हो रहा है…",
  clearHistoryAria: "पढ़ने का इतिहास साफ़ करें",
  historyIntro: "जो खबरें आपने खोली हैं, सबसे हाल की पहले।",
  photosIntro:
    "पिछले 48 घंटों में सबसे ज़्यादा पढ़ी गई तस्वीरें। किसी भी तस्वीर को छूकर पूरी स्क्रीन पर देखें।",
  photoOf: "तस्वीर {n} / {total}",
  photoOfDay: "दिन की तस्वीर",
  photoPrev: "← पिछली",
  photoNext: "अगली →",
  readTheStory: "खबर पढ़ें",
  closePhoto: "तस्वीर दर्शक बंद करें",
  viewPhoto: "तस्वीर पूरी स्क्रीन पर देखें: {title}",
  pickDay: "एक दिन चुनें",
  today: "आज",
  yesterday: "कल",
  archiveIntro: "{date} — {count} {word} प्रकाशित हुईं। अभिलेख में सारी ख़बरें रहती हैं।",
  theLatest: "ताज़ा खबरें",
  top5Title: "आज की शीर्ष 5",
  top5Kicker: "सुबह का सारांश",
  top5Intro: "आज सुबह की पाँच सबसे महत्वपूर्ण खबरें — पिछले 24 घंटों में सबसे ज़्यादा पढ़ी गईं।",
  mostRead: "सबसे ज़्यादा पढ़ी गईं",
  mostReadIntro: "पिछले 48 घंटों में पाठकों ने सबसे ज़्यादा जो खबरें खोली हैं।",
  galleryLink: "गैलरी →",
  moreLink: "और {section} →",
  back: "वापस",
  backAria: "मुख्य पृष्ठ पर वापस जाएं",
  textSize: "पाठक के अक्षरों का आकार",
  textSmaller: "अक्षर छोटे करें",
  textBigger: "अक्षर बड़े करें",
  by: "द्वारा",
  noSummary: "यह खबर बिना सारांश के प्रकाशित हुई थी। पूरी रिपोर्ट स्रोत पर पढ़ें।",
  readFullAt: "{source} पर पूरी खबर पढ़ें",
  moreToRead: "और पढ़ें",
  nlKicker: "न्यूज़लेटर",
  nlIntro:
    "दिन की ज़रूरी खबरें एक छोटे ईमेल में, हर सुबह 7:00 बजे (ढाका समय) मुफ़्त भेजी जाती हैं। सूची में जुड़ें और अगली ब्रीफ़िंग कल सुबह आपके इनबॉक्स में होगी।",
  nlCountOne: "{count} सदस्य",
  nlCountMany: "{count} सदस्य",
  nlLastSent: "पिछली ब्रीफ़िंग {when} को {count} लोगों को भेजी गई",
  nlNoneSent: "अभी तक कोई ब्रीफ़िंग नहीं भेजी गई",
  nlSignedUpAs: "इस पते से जुड़े हैं",
  nlUnsubscribe: "सदस्यता छोड़ें",
  nlRemoving: "हटाया जा रहा है…",
  nlEmailLabel: "न्यूज़लेटर के लिए ईमेल पता",
  nlJoin: "सूची में जुड़ें",
  nlJoining: "जुड़ रहे हैं…",
  nlSendNow: "आज की ब्रीफ़िंग अभी भेजें",
  nlSending: "भेजा जा रहा है…",
  nlSendNote: "दिन में एक बार भेजा जाता है — आज की ब्रीफ़िंग जा चुकी हो तो दोबारा भेजने के बजाय यही बताया जाएगा।",
  nlAlreadyOnList: "यह पता पहले से सूची में है — अगली ब्रीफ़िंग कल सुबह 7:00 बजे आएगी।",
  nlWelcome: "आप सूची में जुड़ गए हैं — अगली ब्रीफ़िंग कल सुबह 7:00 बजे आएगी।",
  nlRemoved: "आपको सूची से हटा दिया गया है।",
  nlNotOnList: "यह पता सूची में नहीं था।",
  nlEnterEmail: "पहले अपना ईमेल पता लिखें।",
  nlAddFailed: "यह ईमेल जोड़ा नहीं जा सका — जाँचकर फिर कोशिश करें।",
  nlUpdateFailed: "सूची अभी अपडेट नहीं हो सकी — फिर कोशिश करें।",
  nlSendFailed: "ब्रीफ़िंग अभी भेजी नहीं जा सकी — फिर कोशिश करें।",
  nlSentTo: "आज की ब्रीफ़िंग {word} को भेजी जा रही है।",
  nlAlreadySent: "आज की ब्रीफ़िंग पहले ही भेजी जा चुकी है — अगली कल सुबह 7:00 बजे जाएगी।",
  nlNoSubscribers: "सूची में अभी कोई नहीं है — ऊपर जुड़ें और ब्रीफ़िंग शुरू हो जाएगी।",
  footerAbout:
    "सुर्खियाँ और सारांश उनके प्रकाशकों द्वारा दिए जाते हैं और हर घंटे ताज़ा होते हैं। किसी भी खबर को छूकर पूरी खबर स्रोत पर पढ़ें।",
  lastUpdatedLabel: "अंतिम अपडेट",
  editionCount: "· इस संस्करण में {count} खबरें",
  emptyFilterTitle: "इस फ़िल्टर से कोई खबर नहीं मिली",
  emptyFilterSub: "इस दृश्य में किसी प्रकाशक या विषय के पास अभी ऐसी खबर नहीं है। सब कुछ देखने के लिए फ़िल्टर हटाएं।",
  emptySearchTitle: "“{query}” से कोई खबर नहीं मिली",
  emptySearchSub: "छोटी या अलग खोज आज़माएं — हर घंटे नई खबरें आती हैं।",
  emptySavedTitle: "अभी कोई खबर सहेजी नहीं गई",
  emptySavedSub: "किसी खबर पर बुकमार्क छूएं, वह यहाँ आपका इंतज़ार करेगी।",
  emptyHistoryTitle: "अभी कुछ नहीं पढ़ा",
  emptyHistorySub: "आप जो खबरें खोलेंगे वे यहाँ आएंगी, ताकि आप वहीं से फिर पढ़ सकें जहाँ छोड़ा था।",
  emptyPhotosTitle: "अभी कोई तस्वीर नहीं आई",
  emptyPhotosSub: "पिछले दो दिनों में कोई तस्वीर नहीं आई। रीफ़्रेश करके फिर देखें।",
  emptyLiveTitle: "अभी कोई लाइव अपडेट नहीं",
  emptyLiveSub: "पिछले बारह घंटों में कुछ प्रकाशित नहीं हुआ। यह पृष्ठ हर मिनट खुद फिर खोजता है।",
  emptyArchiveTitle: "उस दिन कोई खबर नहीं",
  emptyArchiveSub: "अभिलेख में उस तारीख़ को कुछ प्रकाशित नहीं हुआ। कोई और दिन आज़माएं।",
  emptyDefaultTitle: "अभी कोई खबर नहीं आई",
  emptyDefaultSub: "खबरें कुछ देर शांत हैं। ताज़ा सुर्खियों के लिए रीफ़्रेश करें।",
  refreshWires: "खबरें रीफ़्रेश करें",
  wiresUnreachable: "कुछ स्रोतों तक अभी पहुँचा नहीं जा सका — नवीनतम सहेजा संस्करण दिखाया जा रहा है।",
  wiresFailed: "स्रोतों तक पहुँचा नहीं जा सका — नवीनतम सहेजा संस्करण दिखाया जा रहा है।",
  historyClearFailed: "पढ़ने का इतिहास साफ़ नहीं हो सका — फिर कोशिश करें।",
};

const ur: UiStrings = {
  nav: {
    front: "پہلا صفحہ",
    live: "لائیو",
    world: "دنیا",
    bangladesh: "بنگلہ دیش",
    opinion: "رائے",
    business: "کاروبار",
    technology: "ٹیکنالوجی",
    sports: "کھیل",
    entertainment: "تفریح",
    health: "صحت",
    science: "سائنس",
    bangla: "بنگلہ",
    photos: "تصاویر",
    archive: "آرکائیو",
    saved: "محفوظ شدہ",
    history: "حال ہی میں پڑھا",
  },
  sections: {
    top: "اہم خبر",
    world: "دنیا",
    bangladesh: "بنگلہ دیش",
    opinion: "رائے",
    business: "کاروبار",
    technology: "ٹیکنالوجی",
    sports: "کھیل",
    entertainment: "تفریح",
    health: "صحت",
    science: "سائنس و ماحول",
    bangla: "بنگلہ",
  },
  prayers: { fajr: "فجر", dhuhr: "ظہر", asr: "عصر", maghrib: "مغرب", isha: "عشا" },
  conditions: {
    "Clear sky": "صاف آسمان",
    "Mainly clear": "زیادہ تر صاف",
    "Partly cloudy": "جزوی ابر آلود",
    Overcast: "ابر آلود",
    Fog: "دھند",
    Drizzle: "بوندا باندی",
    Rain: "بارش",
    Snow: "برف",
    "Rain showers": "بارش کی بوچھاڑ",
    "Snow showers": "برف باری",
    Thunderstorm: "آندھی طوفان",
  },
  language: "زبان",
  dhakaEdition: "ڈھاکہ ایڈیشن",
  updated: "اپ ڈیٹ شدہ",
  refresh: "تازہ کریں",
  updating: "اپ ڈیٹ ہو رہا ہے…",
  refreshAria: "خبریں تازہ کریں",
  dark: "ڈارک",
  light: "لائٹ",
  switchToDark: "ڈارک موڈ پر جائیں",
  switchToLight: "لائٹ موڈ پر جائیں",
  weather: "موسم",
  weatherAria: "ڈھاکہ اور کھلنا کا موسم",
  humidity: "نمی",
  wind: "ہوا",
  prayerTimes: "نماز کے اوقات",
  prayerAria: "ڈھاکہ اور کھلنا کے نماز کے اوقات",
  breaking: "تازہ ترین",
  tagline: "دنیا · بنگلہ دیش · کاروبار · کھیل — انگریزی اور Bangla میں",
  marketsAria: "بازار: ڈالر ٹکا شرح، سونے کی قیمت اور ڈھاکہ اسٹاک ایکسچینج انڈیکس",
  gold: "سونا",
  searchLabel: "خبریں تلاش کریں",
  searchPlaceholder: "سرخیاں تلاش کریں…",
  search: "تلاش",
  clear: "صاف کریں",
  searchHint: "سرخیاں تلاش کرنے کے لیے کم از کم دو حروف لکھیں۔",
  latestHeadlines: "تازہ سرخیاں",
  sectionsAria: "خبری حصے",
  loadingTitle: "پہلا صفحہ تیار ہو رہا ہے…",
  loadingSub: "ڈھاکہ اور دنیا بھر کی تازہ خبریں جمع کی جا رہی ہیں۔",
  loadErrorTitle: "ایڈیشن لوڈ نہیں ہو سکا",
  loadErrorSub: "اس صفحے کو تیار کرتے ہوئے کچھ گڑبڑ ہو گئی۔",
  tryAgain: "دوبارہ کوشش کریں",
  justNow: "ابھی ابھی",
  minAgo: "{n} منٹ پہلے",
  hrAgo: "{n} گھنٹے پہلے",
  dayAgo: "1 دن پہلے",
  daysAgo: "{n} دن پہلے",
  advertisement: "اشتہار",
  yourAdHere: "آپ کا اشتہار یہاں",
  adText: "یہ جگہ اشتہارات کے لیے مخصوص ہے۔ بنگلہ دیش اور دنیا بھر کے قارئین تک پہنچیں۔",
  publisher: "ناشر",
  topic: "موضوع",
  all: "تمام",
  allTopics: "تمام موضوعات",
  clearFilters: "فلٹر صاف کریں",
  filterAria: "ناشر اور موضوع کے مطابق خبریں چھانٹیں",
  saveStory: "یہ خبر محفوظ کریں",
  removeSaved: "محفوظ شدہ سے ہٹائیں",
  savedLabel: "محفوظ",
  saveForLater: "بعد کے لیے محفوظ کریں",
  shareStory: "یہ خبر شیئر کریں",
  linkCopied: "لنک کاپی ہو گیا",
  copyFailed: "لنک کاپی نہیں ہو سکا",
  resultsFor: "“{query}” کے نتائج",
  resultsSub: "آرکائیو میں {count} {word}",
  storyWord: "خبر",
  storiesWord: "خبریں",
  updateWord: "اپ ڈیٹ",
  updatesWord: "اپ ڈیٹس",
  readWord: "بار پڑھی گئی",
  readsWord: "بار پڑھی گئی",
  fromWord: "سے",
  onWord: "پر",
  liveBlog: "لائیو بلاگ",
  rollingCoverage: "مسلسل کوریج",
  liveIntro:
    "پچھلے بارہ گھنٹوں کی ہر خبر، نئی پہلے۔ یہ صفحہ ہر منٹ خود نئی اپ ڈیٹس تلاش کرتا ہے — اب تک {count} {word}۔",
  clearHistoryBtn: "تاریخ صاف کریں",
  clearing: "صاف ہو رہا ہے…",
  clearHistoryAria: "پڑھنے کی تاریخ صاف کریں",
  historyIntro: "جو خبریں آپ نے کھولی ہیں، حالیہ پہلے۔",
  photosIntro:
    "پچھلے 48 گھنٹوں میں سب سے زیادہ پڑھی جانے والی تصاویر۔ کسی بھی تصویر کو چھو کر پوری اسکرین پر دیکھیں۔",
  photoOf: "تصویر {n} از {total}",
  photoOfDay: "دن کی تصویر",
  photoPrev: "→ پچھلی",
  photoNext: "اگلی ←",
  readTheStory: "خبر پڑھیں",
  closePhoto: "تصویر ناظر بند کریں",
  viewPhoto: "تصویر پوری اسکرین پر دیکھیں: {title}",
  pickDay: "ایک دن منتخب کریں",
  today: "آج",
  yesterday: "کل",
  archiveIntro: "{date} — {count} {word} شائع ہوئیں۔ آرکائیو میں ساری خبریں رہتی ہیں۔",
  theLatest: "تازہ ترین",
  top5Title: "آج کی سرفہرست 5",
  top5Kicker: "صبح کا خلاصہ",
  top5Intro: "آج صبح کی پانچ اہم ترین خبریں — پچھلے 24 گھنٹوں میں سب سے زیادہ پڑھی گئیں۔",
  mostRead: "سب سے زیادہ پڑھی گئیں",
  mostReadIntro: "پچھلے 48 گھنٹوں میں قارئین نے سب سے زیادہ جو خبریں کھولی ہیں۔",
  galleryLink: "گیلری ←",
  moreLink: "مزید {section} ←",
  back: "واپس",
  backAria: "پہلے صفحے پر واپس جائیں",
  textSize: "قاری کے متن کا سائز",
  textSmaller: "متن چھوٹا کریں",
  textBigger: "متن بڑا کریں",
  by: "از",
  noSummary: "یہ خبر بغیر خلاصے کے شائع ہوئی تھی۔ مکمل رپورٹ ماخذ پر پڑھیں۔",
  readFullAt: "{source} پر مکمل خبر پڑھیں",
  moreToRead: "مزید پڑھیں",
  nlKicker: "نیوز لیٹر",
  nlIntro:
    "دن کی ضروری خبریں ایک مختصر ای میل میں، ہر صبح 7:00 بجے (ڈھاکہ وقت) مفت بھیجی جاتی ہیں۔ فہرست میں شامل ہوں اور اگلی بریفنگ کل صبح آپ کے ان باکس میں ہوگی۔",
  nlCountOne: "{count} رکن",
  nlCountMany: "{count} اراکین",
  nlLastSent: "پچھلی بریفنگ {when} کو {count} لوگوں کو بھیجی گئی",
  nlNoneSent: "ابھی تک کوئی بریفنگ نہیں بھیجی گئی",
  nlSignedUpAs: "اس پتے سے شامل ہیں",
  nlUnsubscribe: "رکنیت ختم کریں",
  nlRemoving: "ہٹایا جا رہا ہے…",
  nlEmailLabel: "نیوز لیٹر کے لیے ای میل پتہ",
  nlJoin: "فہرست میں شامل ہوں",
  nlJoining: "شامل ہو رہا ہے…",
  nlSendNow: "آج کی بریفنگ ابھی بھیجیں",
  nlSending: "بھیجا جا رہا ہے…",
  nlSendNote: "دن میں ایک بار بھیجا جاتا ہے — آج کی بریفنگ جا چکی ہو تو دوبارہ بھیجنے کے بجائے یہی بتایا جائے گا۔",
  nlAlreadyOnList: "یہ پتہ پہلے سے فہرست میں ہے — اگلی بریفنگ کل صبح 7:00 بجے آئے گی۔",
  nlWelcome: "آپ فہرست میں شامل ہو گئے ہیں — اگلی بریفنگ کل صبح 7:00 بجے آئے گی۔",
  nlRemoved: "آپ کو فہرست سے ہٹا دیا گیا ہے۔",
  nlNotOnList: "یہ پتہ فہرست میں نہیں تھا۔",
  nlEnterEmail: "پہلے اپنا ای میل پتہ لکھیں۔",
  nlAddFailed: "یہ ای میل شامل نہیں ہو سکا — جانچ کر دوبارہ کوشش کریں۔",
  nlUpdateFailed: "فہرست ابھی اپ ڈیٹ نہیں ہو سکی — دوبارہ کوشش کریں۔",
  nlSendFailed: "بریفنگ ابھی نہیں بھیجی جا سکی — دوبارہ کوشش کریں۔",
  nlSentTo: "آج کی بریفنگ {word} کو بھیجی جا رہی ہے۔",
  nlAlreadySent: "آج کی بریفنگ پہلے ہی بھیجی جا چکی ہے — اگلی کل صبح 7:00 بجے جائے گی۔",
  nlNoSubscribers: "فہرست میں ابھی کوئی نہیں — اوپر شامل ہوں اور بریفنگ شروع ہو جائے گی۔",
  footerAbout:
    "سرخیاں اور خلاصے ان کے ناشرین کے ہیں اور ہر گھنٹے تازہ ہوتے ہیں۔ کسی بھی خبر کو چھو کر مکمل خبر ماخذ پر پڑھیں۔",
  lastUpdatedLabel: "آخری اپ ڈیٹ",
  editionCount: "· اس ایڈیشن میں {count} خبریں",
  emptyFilterTitle: "اس فلٹر سے کوئی خبر نہیں ملی",
  emptyFilterSub: "اس منظر میں کسی ناشر یا موضوع کے پاس ابھی ایسی خبر نہیں ہے۔ سب کچھ دیکھنے کے لیے فلٹر صاف کریں۔",
  emptySearchTitle: "“{query}” سے کوئی خبر نہیں ملی",
  emptySearchSub: "مختصر یا مختلف تلاش آزمائیں — ہر گھنٹے نئی خبریں آتی ہیں۔",
  emptySavedTitle: "ابھی کوئی خبر محفوظ نہیں",
  emptySavedSub: "کسی خبر پر بک مارک چھوئیں، وہ یہاں آپ کا انتظار کرے گی۔",
  emptyHistoryTitle: "ابھی کچھ نہیں پڑھا",
  emptyHistorySub: "جو خبریں آپ کھولیں گے وہ یہاں آئیں گی، تاکہ وہیں سے دوبارہ پڑھ سکیں جہاں چھوڑا تھا۔",
  emptyPhotosTitle: "ابھی کوئی تصویر نہیں آئی",
  emptyPhotosSub: "پچھلے دو دنوں میں کوئی تصویر نہیں آئی۔ تازہ کر کے دوبارہ دیکھیں۔",
  emptyLiveTitle: "ابھی کوئی لائیو اپ ڈیٹ نہیں",
  emptyLiveSub: "پچھلے بارہ گھنٹوں میں کچھ شائع نہیں ہوا۔ یہ صفحہ ہر منٹ خود دوبارہ تلاش کرتا ہے۔",
  emptyArchiveTitle: "اس دن کوئی خبر نہیں",
  emptyArchiveSub: "آرکائیو میں اس تاریخ کو کچھ شائع نہیں ہوا۔ کوئی اور دن آزمائیں۔",
  emptyDefaultTitle: "ابھی کوئی خبر نہیں آئی",
  emptyDefaultSub: "خبریں کچھ دیر خاموش ہیں۔ تازہ سرخیوں کے لیے تازہ کریں۔",
  refreshWires: "خبریں تازہ کریں",
  wiresUnreachable: "کچھ ذرائع تک ابھی رسائی نہیں ہو سکی — تازہ ترین محفوظ ایڈیشن دکھایا جا رہا ہے۔",
  wiresFailed: "ذرائع تک رسائی نہیں ہو سکی — تازہ ترین محفوظ ایڈیشن دکھایا جا رہا ہے۔",
  historyClearFailed: "پڑھنے کی تاریخ صاف نہیں ہو سکی — دوبارہ کوشش کریں۔",
};

const ar: UiStrings = {
  nav: {
    front: "الصفحة الأولى",
    live: "مباشر",
    world: "العالم",
    bangladesh: "بنغلاديش",
    opinion: "رأي",
    business: "أعمال",
    technology: "تكنولوجيا",
    sports: "رياضة",
    entertainment: "ترفيه",
    health: "صحة",
    science: "علوم",
    bangla: "البنغالية",
    photos: "صور",
    archive: "الأرشيف",
    saved: "المحفوظة",
    history: "قُرئت مؤخرًا",
  },
  sections: {
    top: "الخبر الأبرز",
    world: "العالم",
    bangladesh: "بنغلاديش",
    opinion: "رأي",
    business: "أعمال",
    technology: "تكنولوجيا",
    sports: "رياضة",
    entertainment: "ترفيه",
    health: "صحة",
    science: "علوم وبيئة",
    bangla: "البنغالية",
  },
  prayers: { fajr: "الفجر", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء" },
  conditions: {
    "Clear sky": "سماء صافية",
    "Mainly clear": "صافٍ غالبًا",
    "Partly cloudy": "غائم جزئيًا",
    Overcast: "غائم",
    Fog: "ضباب",
    Drizzle: "رذاذ",
    Rain: "مطر",
    Snow: "ثلج",
    "Rain showers": "زخات مطر",
    "Snow showers": "زخات ثلج",
    Thunderstorm: "عاصفة رعدية",
  },
  language: "اللغة",
  dhakaEdition: "طبعة دكا",
  updated: "تم التحديث",
  refresh: "تحديث",
  updating: "جارٍ التحديث…",
  refreshAria: "تحديث الأخبار",
  dark: "داكن",
  light: "فاتح",
  switchToDark: "التبديل إلى الوضع الداكن",
  switchToLight: "التبديل إلى الوضع الفاتح",
  weather: "الطقس",
  weatherAria: "طقس دكا وخولنا",
  humidity: "الرطوبة",
  wind: "الرياح",
  prayerTimes: "مواقيت الصلاة",
  prayerAria: "مواقيت الصلاة في دكا وخولنا",
  breaking: "عاجل",
  tagline: "العالم · بنغلاديش · أعمال · رياضة — بالإنجليزية وBangla",
  marketsAria: "الأسواق: سعر الدولار مقابل التاكا، سعر الذهب، ومؤشر بورصة دكا",
  gold: "الذهب",
  searchLabel: "ابحث في الأخبار",
  searchPlaceholder: "ابحث في العناوين…",
  search: "بحث",
  clear: "مسح",
  searchHint: "اكتب حرفين على الأقل للبحث في العناوين.",
  latestHeadlines: "أحدث العناوين",
  sectionsAria: "أقسام الأخبار",
  loadingTitle: "جارٍ إعداد الصفحة الأولى…",
  loadingSub: "جارٍ جمع أحدث الأخبار من دكا وحول العالم.",
  loadErrorTitle: "تعذّر تحميل هذه الطبعة",
  loadErrorSub: "حدث خطأ أثناء إعداد هذه الصفحة.",
  tryAgain: "حاول مرة أخرى",
  justNow: "الآن",
  minAgo: "قبل {n} دقيقة",
  hrAgo: "قبل {n} ساعة",
  dayAgo: "قبل يوم واحد",
  daysAgo: "قبل {n} أيام",
  advertisement: "إعلان",
  yourAdHere: "إعلانك هنا",
  adText: "هذه المساحة مخصصة للإعلانات. صل إلى القراء في بنغلاديش وحول العالم.",
  publisher: "الناشر",
  topic: "الموضوع",
  all: "الكل",
  allTopics: "كل الموضوعات",
  clearFilters: "مسح عوامل التصفية",
  filterAria: "تصفية الأخبار حسب الناشر والموضوع",
  saveStory: "حفظ هذه القصة",
  removeSaved: "إزالة من المحفوظة",
  savedLabel: "محفوظة",
  saveForLater: "احفظ لوقت لاحق",
  shareStory: "مشاركة هذه القصة",
  linkCopied: "تم نسخ الرابط",
  copyFailed: "تعذّر نسخ الرابط",
  resultsFor: "نتائج عن «{query}»",
  resultsSub: "{count} {word} في الأرشيف",
  storyWord: "قصة",
  storiesWord: "قصص",
  updateWord: "تحديث",
  updatesWord: "تحديثات",
  readWord: "قراءة",
  readsWord: "قراءات",
  fromWord: "من",
  onWord: "حول",
  liveBlog: "المدونة المباشرة",
  rollingCoverage: "تغطية متواصلة",
  liveIntro:
    "كل قصة من وكالات الأنباء في الاثنتي عشرة ساعة الماضية، الأحدث أولًا. تتحقق هذه الصفحة من التحديثات الجديدة بنفسها كل دقيقة — {count} {word} حتى الآن.",
  clearHistoryBtn: "مسح السجل",
  clearing: "جارٍ المسح…",
  clearHistoryAria: "مسح سجل القراءة",
  historyIntro: "القصص التي فتحتها، الأحدث أولًا.",
  photosIntro:
    "أكثر الصور قراءة على وكالات الأنباء في آخر 48 ساعة. اضغط أي صورة لعرضها بملء الشاشة.",
  photoOf: "الصورة {n} من {total}",
  photoOfDay: "صورة اليوم",
  photoPrev: "السابق ←",
  photoNext: "→ التالي",
  readTheStory: "اقرأ القصة",
  closePhoto: "إغلاق عارض الصور",
  viewPhoto: "عرض الصورة بملء الشاشة: {title}",
  pickDay: "اختر يومًا",
  today: "اليوم",
  yesterday: "أمس",
  archiveIntro: "{date} — نُشرت {count} {word}. يحتفظ الأرشيف بكل الأخبار.",
  theLatest: "الأحدث",
  top5Title: "أهم 5 اليوم",
  top5Kicker: "موجز الصباح",
  top5Intro: "أهم خمس قصص هذا الصباح — الأكثر قراءة في آخر 24 ساعة.",
  mostRead: "الأكثر قراءة",
  mostReadIntro: "القصص التي فتحها القراء أكثر في آخر 48 ساعة.",
  galleryLink: "← المعرض",
  moreLink: "← المزيد من {section}",
  back: "رجوع",
  backAria: "العودة إلى الصفحة الأولى",
  textSize: "حجم نص القارئ",
  textSmaller: "تصغير النص",
  textBigger: "تكبير النص",
  by: "بقلم",
  noSummary: "نُشرت هذه القصة دون ملخص. اقرأ التقرير الكامل في المصدر.",
  readFullAt: "اقرأ القصة كاملة في {source}",
  moreToRead: "المزيد للقراءة",
  nlKicker: "النشرة البريدية",
  nlIntro:
    "أهم قصص اليوم في رسالة قصيرة واحدة، تُرسل مجانًا كل صباح في 7:00 صباحًا بتوقيت دكا. انضم إلى القائمة وستصلك الموجز التالي غدًا صباحًا.",
  nlCountOne: "{count} مشترك",
  nlCountMany: "{count} مشتركون",
  nlLastSent: "أُرسل آخر موجز {when} إلى {count}",
  nlNoneSent: "لم يُرسل أي موجز بعد",
  nlSignedUpAs: "مشترك بهذا العنوان",
  nlUnsubscribe: "إلغاء الاشتراك",
  nlRemoving: "جارٍ الإزالة…",
  nlEmailLabel: "عنوان البريد للنشرة",
  nlJoin: "انضم إلى القائمة",
  nlJoining: "جارٍ الانضمام…",
  nlSendNow: "أرسل موجز اليوم الآن",
  nlSending: "جارٍ الإرسال…",
  nlSendNote: "يُرسل مرة واحدة في اليوم — إذا كان موجز اليوم قد أُرسل بالفعل، سيُعلمك هذا بدلًا من الإرسال مرتين.",
  nlAlreadyOnList: "هذا العنوان موجود في القائمة بالفعل — سيصل الموجز التالي غدًا في 7:00 صباحًا.",
  nlWelcome: "أنت في القائمة — سيصل الموجز التالي غدًا في 7:00 صباحًا.",
  nlRemoved: "تمت إزالتك من القائمة.",
  nlNotOnList: "لم يكن هذا العنوان في القائمة.",
  nlEnterEmail: "أدخل عنوان بريدك أولًا.",
  nlAddFailed: "تعذّرت إضافة هذا البريد — تحقق منه وحاول مرة أخرى.",
  nlUpdateFailed: "تعذّر تحديث القائمة الآن — حاول مرة أخرى.",
  nlSendFailed: "تعذّر إرسال الموجز الآن — حاول مرة أخرى.",
  nlSentTo: "موجز اليوم في طريقه إلى {word}.",
  nlAlreadySent: "أُرسل موجز اليوم بالفعل — سيذهب التالي غدًا في 7:00 صباحًا.",
  nlNoSubscribers: "لا أحد في القائمة بعد — انضم أعلاه وستبدأ الموجزات.",
  footerAbout:
    "العناوين والملخصات من ناشريها وتتحدث كل ساعة. اضغط أي قصة لقراءتها كاملة في المصدر.",
  lastUpdatedLabel: "آخر تحديث",
  editionCount: "· {count} قصة في هذه الطبعة",
  emptyFilterTitle: "لا قصص تطابق هذا التصفية",
  emptyFilterSub: "لا يوجد لدى أي ناشر أو موضوع في هذا العرض قصة كهذه الآن. امسح التصفية لرؤية كل شيء.",
  emptySearchTitle: "لا قصص تطابق «{query}»",
  emptySearchSub: "جرّب بحثًا أقصر أو مختلفًا — تصل قصص جديدة كل ساعة.",
  emptySavedTitle: "لا قصص محفوظة بعد",
  emptySavedSub: "اضغط إشارة الحفظ على أي قصة وستنتظرك هنا.",
  emptyHistoryTitle: "لم يُقرأ شيء بعد",
  emptyHistorySub: "ستظهر هنا القصص التي تفتحها، لتكمل من حيث توقفت.",
  emptyPhotosTitle: "لا صور بعد",
  emptyPhotosSub: "لم ترسل الوكالات صورًا في اليومين الماضيين. حدّث للتحقق مرة أخرى.",
  emptyLiveTitle: "لا تحديثات مباشرة الآن",
  emptyLiveSub: "لم يُنشر شيء في الاثنتي عشرة ساعة الماضية. تتحقق هذه الصفحة بنفسها كل دقيقة.",
  emptyArchiveTitle: "لا قصص في ذلك اليوم",
  emptyArchiveSub: "لم يُنشر شيء في ذلك التاريخ في الأرشيف. جرّب يومًا آخر.",
  emptyDefaultTitle: "لا قصص بعد",
  emptyDefaultSub: "المطابع هادئة للحظة. حدّث لجلب أحدث العناوين.",
  refreshWires: "تحديث الأخبار",
  wiresUnreachable: "تعذّر الوصول إلى بعض الوكالات الآن — يُعرض أحدث طبعة محفوظة.",
  wiresFailed: "تعذّر الوصول إلى الوكالات — يُعرض أحدث طبعة محفوظة.",
  historyClearFailed: "تعذّر مسح سجل القراءة — حاول مرة أخرى.",
};

const es: UiStrings = {
  nav: {
    front: "Portada", live: "En directo", world: "Mundo", bangladesh: "Bangladés",
    opinion: "Opinión", business: "Economía", technology: "Tecnología", sports: "Deportes",
    entertainment: "Cultura", health: "Salud", science: "Ciencia", bangla: "Bengalí",
    photos: "Fotos", archive: "Archivo", saved: "Guardadas", history: "Leídas recientemente",
  },
  sections: {
    top: "Noticia principal", world: "Mundo", bangladesh: "Bangladés", opinion: "Opinión",
    business: "Economía", technology: "Tecnología", sports: "Deportes", entertainment: "Cultura",
    health: "Salud", science: "Ciencia y medio ambiente", bangla: "Bengalí",
  },
  prayers: { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" },
  conditions: {
    "Clear sky": "Cielo despejado", "Mainly clear": "Casi despejado", "Partly cloudy": "Parcialmente nublado",
    Overcast: "Nublado", Fog: "Niebla", Drizzle: "Llovizna", Rain: "Lluvia", Snow: "Nieve",
    "Rain showers": "Chubascos", "Snow showers": "Chubascos de nieve", Thunderstorm: "Tormenta",
  },
  language: "Idioma", dhakaEdition: "Edición de Daca", updated: "Actualizado", refresh: "Actualizar",
  updating: "Actualizando…", refreshAria: "Actualizar las noticias", dark: "Oscuro", light: "Claro",
  switchToDark: "Cambiar al modo oscuro", switchToLight: "Cambiar al modo claro",
  weather: "El tiempo", weatherAria: "El tiempo en Daca y Khulna", humidity: "Humedad", wind: "Viento",
  prayerTimes: "Horarios de oración", prayerAria: "Horarios de oración en Daca y Khulna",
  breaking: "Última hora", tagline: "Mundo · Bangladés · Economía · Deportes — en inglés y Bangla",
  marketsAria: "Mercados: tipo de cambio dólar-taka, precio del oro e índice de la Bolsa de Daca",
  gold: "Oro", searchLabel: "Buscar noticias", searchPlaceholder: "Buscar titulares…", search: "Buscar",
  clear: "Borrar", searchHint: "Escribe al menos dos caracteres para buscar en los titulares.",
  latestHeadlines: "Últimos titulares", sectionsAria: "Secciones de noticias",
  loadingTitle: "Preparando la portada…", loadingSub: "Recopilando las últimas noticias de Daca y del mundo.",
  loadErrorTitle: "No se pudo cargar la edición", loadErrorSub: "Algo salió mal al componer esta página.",
  tryAgain: "Intentar de nuevo", justNow: "Ahora mismo", minAgo: "hace {n} min", hrAgo: "hace {n} h",
  dayAgo: "hace 1 día", daysAgo: "hace {n} días", advertisement: "Publicidad", yourAdHere: "Tu anuncio aquí",
  adText: "Este espacio está reservado para publicidad. Llega a lectores de Bangladés y de todo el mundo.",
  publisher: "Medio", topic: "Tema", all: "Todos", allTopics: "Todos los temas", clearFilters: "Borrar filtros",
  filterAria: "Filtrar historias por medio y tema", saveStory: "Guardar esta historia",
  removeSaved: "Quitar de guardadas", savedLabel: "Guardada", saveForLater: "Guardar para después",
  shareStory: "Compartir esta historia", linkCopied: "Enlace copiado", copyFailed: "No se pudo copiar el enlace",
  resultsFor: "Resultados para «{query}»", resultsSub: "{count} {word} en el archivo",
  storyWord: "historia", storiesWord: "historias", updateWord: "actualización", updatesWord: "actualizaciones",
  readWord: "lectura", readsWord: "lecturas", fromWord: "de", onWord: "sobre",
  liveBlog: "Blog en directo", rollingCoverage: "Cobertura continua",
  liveIntro: "Todas las historias de las últimas doce horas, las más recientes primero. Esta página busca novedades por sí sola cada minuto: {count} {word} hasta ahora.",
  clearHistoryBtn: "Borrar historial", clearing: "Borrando…", clearHistoryAria: "Borrar el historial de lectura",
  historyIntro: "Las historias que has abierto, las más recientes primero.",
  photosIntro: "Las fotos más leídas de las últimas 48 horas. Toca cualquier foto para verla a pantalla completa.",
  photoOf: "Foto {n} de {total}", photoPrev: "← Anterior", photoNext: "Siguiente →", readTheStory: "Leer la historia",
  photoOfDay: "Foto del día",
  closePhoto: "Cerrar el visor de fotos", viewPhoto: "Ver la foto a pantalla completa: {title}",
  pickDay: "Elige un día", today: "Hoy", yesterday: "Ayer",
  archiveIntro: "{date} — se publicaron {count} {word}. El archivo lo conserva todo.",
  theLatest: "Lo último", top5Title: "Las 5 principales de hoy", top5Kicker: "El resumen de la mañana",
  top5Intro: "Las cinco historias que más importan esta mañana: las más leídas de las últimas 24 horas.",
  mostRead: "Lo más leído", mostReadIntro: "Las historias que más han abierto los lectores en las últimas 48 horas.",
  galleryLink: "La galería →", moreLink: "Más {section} →", back: "Volver", backAria: "Volver a la portada",
  textSize: "Tamaño del texto del lector", textSmaller: "Reducir el texto", textBigger: "Ampliar el texto",
  by: "Por", noSummary: "Esta historia se publicó sin resumen. Lee el reportaje completo en la fuente.",
  readFullAt: "Lee la historia completa en {source}", moreToRead: "Más para leer",
  nlKicker: "Boletín", nlIntro: "Las historias esenciales del día en un correo breve, enviado gratis cada mañana a las 7:00 (hora de Daca). Únete a la lista y el próximo resumen llegará mañana por la mañana.",
  nlCountOne: "{count} suscriptor", nlCountMany: "{count} suscriptores",
  nlLastSent: "Último resumen enviado {when} a {count}", nlNoneSent: "Aún no se ha enviado ningún resumen",
  nlSignedUpAs: "Suscrito como", nlUnsubscribe: "Cancelar suscripción", nlRemoving: "Eliminando…",
  nlEmailLabel: "Correo electrónico para el boletín", nlJoin: "Unirme a la lista", nlJoining: "Uniéndome…",
  nlSendNow: "Enviar el resumen de hoy ahora", nlSending: "Enviando…",
  nlSendNote: "Se envía una vez al día: si el resumen de hoy ya salió, esto lo indica en lugar de enviarlo dos veces.",
  nlAlreadyOnList: "Esa dirección ya está en la lista: el próximo resumen llega mañana a las 7:00.",
  nlWelcome: "Ya estás en la lista: el próximo resumen llega mañana a las 7:00.",
  nlRemoved: "Te hemos eliminado de la lista.", nlNotOnList: "Esa dirección no estaba en la lista.",
  nlEnterEmail: "Escribe primero tu correo electrónico.",
  nlAddFailed: "No se pudo añadir ese correo: compruébalo e inténtalo de nuevo.",
  nlUpdateFailed: "No se pudo actualizar la lista ahora: inténtalo de nuevo.",
  nlSendFailed: "No se pudo enviar el resumen ahora: inténtalo de nuevo.",
  nlSentTo: "El resumen de hoy va en camino a {word}.",
  nlAlreadySent: "El resumen de hoy ya se envió: el próximo sale mañana a las 7:00.",
  nlNoSubscribers: "Aún no hay nadie en la lista: únete arriba y empezarán los resúmenes.",
  footerAbout: "Los titulares y resúmenes son de sus medios y se actualizan cada hora. Toca cualquier historia para leerla completa en la fuente.",
  lastUpdatedLabel: "Última actualización", editionCount: "· {count} historias en esta edición",
  emptyFilterTitle: "Ninguna historia coincide con este filtro",
  emptyFilterSub: "Ningún medio o tema de esta vista tiene una historia así en este momento. Borra el filtro para verlo todo.",
  emptySearchTitle: "Ninguna historia coincide con «{query}»",
  emptySearchSub: "Prueba una búsqueda más corta o distinta: llegan historias nuevas cada hora.",
  emptySavedTitle: "Aún no hay historias guardadas",
  emptySavedSub: "Toca el marcador de cualquier historia y te esperará aquí.",
  emptyHistoryTitle: "Aún no has leído nada",
  emptyHistorySub: "Las historias que abras aparecerán aquí, para que continúes donde lo dejaste.",
  emptyPhotosTitle: "Aún no hay fotos",
  emptyPhotosSub: "Las agencias no han enviado fotos en los últimos dos días. Actualiza para comprobarlo de nuevo.",
  emptyLiveTitle: "Sin actualizaciones en directo ahora",
  emptyLiveSub: "No se ha publicado nada en las últimas doce horas. Esta página vuelve a comprobarlo por sí sola cada minuto.",
  emptyArchiveTitle: "Sin historias ese día",
  emptyArchiveSub: "No se publicó nada en esa fecha en el archivo. Prueba otro día.",
  emptyDefaultTitle: "Aún no hay historias",
  emptyDefaultSub: "Las rotativas están en silencio un momento. Actualiza para traer los últimos titulares.",
  refreshWires: "Actualizar las noticias",
  wiresUnreachable: "Algunas agencias no respondieron: se muestra la última edición guardada.",
  wiresFailed: "No se pudo contactar con las agencias: se muestra la última edición guardada.",
  historyClearFailed: "No se pudo borrar tu historial de lectura: inténtalo de nuevo.",
};

const fr: UiStrings = {
  nav: {
    front: "Une", live: "En direct", world: "Monde", bangladesh: "Bangladesh",
    opinion: "Opinion", business: "Économie", technology: "Technologies", sports: "Sports",
    entertainment: "Culture", health: "Santé", science: "Sciences", bangla: "Bengali",
    photos: "Photos", archive: "Archives", saved: "Enregistrés", history: "Récemment lus",
  },
  sections: {
    top: "À la une", world: "Monde", bangladesh: "Bangladesh", opinion: "Opinion",
    business: "Économie", technology: "Technologies", sports: "Sports", entertainment: "Culture",
    health: "Santé", science: "Sciences et environnement", bangla: "Bengali",
  },
  prayers: { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" },
  conditions: {
    "Clear sky": "Ciel dégagé", "Mainly clear": "Plutôt dégagé", "Partly cloudy": "Partiellement nuageux",
    Overcast: "Couvert", Fog: "Brouillard", Drizzle: "Bruine", Rain: "Pluie", Snow: "Neige",
    "Rain showers": "Averses", "Snow showers": "Averses de neige", Thunderstorm: "Orage",
  },
  language: "Langue", dhakaEdition: "Édition de Dacca", updated: "Mis à jour", refresh: "Actualiser",
  updating: "Actualisation…", refreshAria: "Actualiser les actualités", dark: "Sombre", light: "Clair",
  switchToDark: "Passer au mode sombre", switchToLight: "Passer au mode clair",
  weather: "Météo", weatherAria: "Météo à Dacca et Khulna", humidity: "Humidité", wind: "Vent",
  prayerTimes: "Heures de prière", prayerAria: "Heures de prière à Dacca et Khulna",
  breaking: "Urgent", tagline: "Monde · Bangladesh · Économie · Sports — en anglais et en Bangla",
  marketsAria: "Marchés : taux dollar-taka, prix de l'or et indice de la Bourse de Dacca",
  gold: "Or", searchLabel: "Rechercher dans les actualités", searchPlaceholder: "Rechercher des titres…",
  search: "Rechercher", clear: "Effacer", searchHint: "Saisissez au moins deux caractères pour chercher dans les titres.",
  latestHeadlines: "Derniers titres", sectionsAria: "Rubriques",
  loadingTitle: "Préparation de la une…", loadingSub: "Collecte des dernières dépêches de Dacca et du monde entier.",
  loadErrorTitle: "Impossible de charger cette édition", loadErrorSub: "Un problème est survenu lors de la mise en page.",
  tryAgain: "Réessayer", justNow: "À l'instant", minAgo: "il y a {n} min", hrAgo: "il y a {n} h",
  dayAgo: "il y a 1 jour", daysAgo: "il y a {n} jours", advertisement: "Publicité", yourAdHere: "Votre publicité ici",
  adText: "Cet espace est réservé à la publicité. Touchez des lecteurs au Bangladesh et dans le monde entier.",
  publisher: "Source", topic: "Sujet", all: "Toutes", allTopics: "Tous les sujets", clearFilters: "Effacer les filtres",
  filterAria: "Filtrer les articles par source et par sujet", saveStory: "Enregistrer cet article",
  removeSaved: "Retirer des enregistrés", savedLabel: "Enregistré", saveForLater: "Enregistrer pour plus tard",
  shareStory: "Partager cet article", linkCopied: "Lien copié", copyFailed: "Impossible de copier le lien",
  resultsFor: "Résultats pour « {query} »", resultsSub: "{count} {word} dans les archives",
  storyWord: "article", storiesWord: "articles", updateWord: "mise à jour", updatesWord: "mises à jour",
  readWord: "lecture", readsWord: "lectures", fromWord: "de", onWord: "sur",
  liveBlog: "Blog en direct", rollingCoverage: "Couverture en continu",
  liveIntro: "Tous les articles des douze dernières heures, les plus récents d'abord. Cette page vérifie d'elle-même les nouveautés chaque minute — {count} {word} jusqu'ici.",
  clearHistoryBtn: "Effacer l'historique", clearing: "Effacement…", clearHistoryAria: "Effacer l'historique de lecture",
  historyIntro: "Les articles que vous avez ouverts, les plus récents d'abord.",
  photosIntro: "Les photos les plus lues de ces 48 dernières heures. Touchez une photo pour l'afficher en plein écran.",
  photoOf: "Photo {n} sur {total}", photoPrev: "← Précédente", photoNext: "Suivante →", readTheStory: "Lire l'article",
  photoOfDay: "Photo du jour",
  closePhoto: "Fermer la visionneuse", viewPhoto: "Afficher la photo en plein écran : {title}",
  pickDay: "Choisir un jour", today: "Aujourd'hui", yesterday: "Hier",
  archiveIntro: "{date} — {count} {word} publiés. Les archives conservent tout.",
  theLatest: "Les dernières nouvelles", top5Title: "Le top 5 du jour", top5Kicker: "Le résumé du matin",
  top5Intro: "Les cinq articles qui comptent le plus ce matin — les plus lus des dernières 24 heures.",
  mostRead: "Les plus lus", mostReadIntro: "Les articles les plus ouverts par les lecteurs ces 48 dernières heures.",
  galleryLink: "La galerie →", moreLink: "Plus de {section} →", back: "Retour", backAria: "Retour à la une",
  textSize: "Taille du texte du lecteur", textSmaller: "Réduire le texte", textBigger: "Agrandir le texte",
  by: "Par", noSummary: "Cet article a été publié sans résumé. Lisez le reportage complet à la source.",
  readFullAt: "Lire l'article complet sur {source}", moreToRead: "À lire aussi",
  nlKicker: "Newsletter", nlIntro: "L'essentiel du jour dans un court e-mail, envoyé gratuitement chaque matin à 7 h 00 (heure de Dacca). Rejoignez la liste et le prochain résumé arrivera demain matin.",
  nlCountOne: "{count} abonné", nlCountMany: "{count} abonnés",
  nlLastSent: "Dernier résumé envoyé {when} à {count} personnes", nlNoneSent: "Aucun résumé envoyé pour l'instant",
  nlSignedUpAs: "Inscrit avec", nlUnsubscribe: "Se désabonner", nlRemoving: "Suppression…",
  nlEmailLabel: "Adresse e-mail pour la newsletter", nlJoin: "Rejoindre la liste", nlJoining: "Inscription…",
  nlSendNow: "Envoyer le résumé d'aujourd'hui", nlSending: "Envoi…",
  nlSendNote: "Envoi une fois par jour : si le résumé du jour est déjà parti, ceci le signale au lieu d'envoyer deux fois.",
  nlAlreadyOnList: "Cette adresse est déjà dans la liste — le prochain résumé arrive demain à 7 h 00.",
  nlWelcome: "Vous êtes dans la liste — le prochain résumé arrive demain à 7 h 00.",
  nlRemoved: "Vous avez été retiré de la liste.", nlNotOnList: "Cette adresse n'était pas dans la liste.",
  nlEnterEmail: "Saisissez d'abord votre adresse e-mail.",
  nlAddFailed: "Impossible d'ajouter cet e-mail — vérifiez-le et réessayez.",
  nlUpdateFailed: "Impossible de mettre à jour la liste pour le moment — réessayez.",
  nlSendFailed: "Impossible d'envoyer le résumé pour le moment — réessayez.",
  nlSentTo: "Le résumé du jour est en route vers {word}.",
  nlAlreadySent: "Le résumé du jour a déjà été envoyé — le prochain part demain à 7 h 00.",
  nlNoSubscribers: "Personne n'est encore dans la liste — rejoignez-la ci-dessus et les résumés commenceront.",
  footerAbout: "Les titres et résumés sont ceux de leurs éditeurs et sont actualisés toutes les heures. Touchez un article pour le lire en entier à la source.",
  lastUpdatedLabel: "Dernière mise à jour", editionCount: "· {count} articles dans cette édition",
  emptyFilterTitle: "Aucun article ne correspond à ce filtre",
  emptyFilterSub: "Aucune source ni aucun sujet de cette vue n'a d'article de ce type pour le moment. Effacez le filtre pour tout voir.",
  emptySearchTitle: "Aucun article ne correspond à « {query} »",
  emptySearchSub: "Essayez une recherche plus courte ou différente — de nouveaux articles arrivent chaque heure.",
  emptySavedTitle: "Aucun article enregistré pour l'instant",
  emptySavedSub: "Touchez le signet d'un article et il vous attendra ici.",
  emptyHistoryTitle: "Rien lu pour l'instant",
  emptyHistorySub: "Les articles que vous ouvrez apparaîtront ici, pour reprendre où vous vous étiez arrêté.",
  emptyPhotosTitle: "Pas encore de photos",
  emptyPhotosSub: "Les agences n'ont pas envoyé de photos ces deux derniers jours. Actualisez pour vérifier à nouveau.",
  emptyLiveTitle: "Aucune mise à jour en direct pour le moment",
  emptyLiveSub: "Rien n'a été publié ces douze dernières heures. Cette page revérifie d'elle-même chaque minute.",
  emptyArchiveTitle: "Aucun article ce jour-là",
  emptyArchiveSub: "Rien n'a été publié à cette date dans les archives. Essayez un autre jour.",
  emptyDefaultTitle: "Pas encore d'articles",
  emptyDefaultSub: "Les rotatives sont calmes un instant. Actualisez pour récupérer les derniers titres.",
  refreshWires: "Actualiser les dépêches",
  wiresUnreachable: "Certaines agences étaient injoignables — affichage de la dernière édition enregistrée.",
  wiresFailed: "Impossible de joindre les agences — affichage de la dernière édition enregistrée.",
  historyClearFailed: "Impossible d'effacer votre historique de lecture — réessayez.",
};

const de: UiStrings = {
  nav: {
    front: "Titelseite", live: "Live", world: "Welt", bangladesh: "Bangladesch",
    opinion: "Meinung", business: "Wirtschaft", technology: "Technologie", sports: "Sport",
    entertainment: "Kultur", health: "Gesundheit", science: "Wissenschaft", bangla: "Bengalisch",
    photos: "Fotos", archive: "Archiv", saved: "Gespeichert", history: "Zuletzt gelesen",
  },
  sections: {
    top: "Topmeldung", world: "Welt", bangladesh: "Bangladesch", opinion: "Meinung",
    business: "Wirtschaft", technology: "Technologie", sports: "Sport", entertainment: "Kultur",
    health: "Gesundheit", science: "Wissenschaft & Umwelt", bangla: "Bengalisch",
  },
  prayers: { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" },
  conditions: {
    "Clear sky": "Klarer Himmel", "Mainly clear": "Überwiegend klar", "Partly cloudy": "Teilweise bewölkt",
    Overcast: "Bedeckt", Fog: "Nebel", Drizzle: "Nieselregen", Rain: "Regen", Snow: "Schnee",
    "Rain showers": "Regenschauer", "Snow showers": "Schneeschauer", Thunderstorm: "Gewitter",
  },
  language: "Sprache", dhakaEdition: "Dhaka-Ausgabe", updated: "Aktualisiert", refresh: "Aktualisieren",
  updating: "Wird aktualisiert…", refreshAria: "Nachrichten aktualisieren", dark: "Dunkel", light: "Hell",
  switchToDark: "Zum Dunkelmodus wechseln", switchToLight: "Zum Hellmodus wechseln",
  weather: "Wetter", weatherAria: "Wetter in Dhaka und Khulna", humidity: "Luftfeuchtigkeit", wind: "Wind",
  prayerTimes: "Gebetszeiten", prayerAria: "Gebetszeiten für Dhaka und Khulna",
  breaking: "Eilmeldung", tagline: "Welt · Bangladesch · Wirtschaft · Sport — auf Englisch & Bangla",
  marketsAria: "Märkte: Dollar-Taka-Kurs, Goldpreis und der Index der Börse von Dhaka",
  gold: "Gold", searchLabel: "Nachrichten durchsuchen", searchPlaceholder: "Schlagzeilen suchen…", search: "Suchen",
  clear: "Zurücksetzen", searchHint: "Geben Sie mindestens zwei Zeichen ein, um in den Schlagzeilen zu suchen.",
  latestHeadlines: "Aktuelle Schlagzeilen", sectionsAria: "Nachrichtenressorts",
  loadingTitle: "Die Titelseite wird aufgebaut…", loadingSub: "Die neuesten Meldungen aus Dhaka und aller Welt werden gesammelt.",
  loadErrorTitle: "Die Ausgabe konnte nicht geladen werden", loadErrorSub: "Beim Zusammenstellen dieser Seite ist etwas schiefgegangen.",
  tryAgain: "Erneut versuchen", justNow: "Gerade eben", minAgo: "vor {n} Min.", hrAgo: "vor {n} Std.",
  dayAgo: "vor 1 Tag", daysAgo: "vor {n} Tagen", advertisement: "Werbung", yourAdHere: "Ihre Werbung hier",
  adText: "Dieser Platz ist für Werbung reserviert. Erreichen Sie Leser in Bangladesch und auf der ganzen Welt.",
  publisher: "Quelle", topic: "Thema", all: "Alle", allTopics: "Alle Themen", clearFilters: "Filter zurücksetzen",
  filterAria: "Meldungen nach Quelle und Thema filtern", saveStory: "Diese Meldung speichern",
  removeSaved: "Aus Gespeichert entfernen", savedLabel: "Gespeichert", saveForLater: "Für später speichern",
  shareStory: "Diese Meldung teilen", linkCopied: "Link kopiert", copyFailed: "Link konnte nicht kopiert werden",
  resultsFor: "Ergebnisse für „{query}“", resultsSub: "{count} {word} im Archiv",
  storyWord: "Meldung", storiesWord: "Meldungen", updateWord: "Aktualisierung", updatesWord: "Aktualisierungen",
  readWord: "Mal gelesen", readsWord: "Mal gelesen", fromWord: "von", onWord: "zu",
  liveBlog: "Liveblog", rollingCoverage: "Laufende Berichterstattung",
  liveIntro: "Jede Meldung der letzten zwölf Stunden, die neueste zuerst. Diese Seite prüft von selbst jede Minute auf Neues — bisher {count} {word}.",
  clearHistoryBtn: "Verlauf löschen", clearing: "Wird gelöscht…", clearHistoryAria: "Leseverlauf löschen",
  historyIntro: "Die Meldungen, die Sie geöffnet haben, die neueste zuerst.",
  photosIntro: "Die meistgelesenen Bilder der letzten 48 Stunden. Tippen Sie auf ein Foto, um es im Vollbild zu sehen.",
  photoOf: "Foto {n} von {total}", photoPrev: "← Zurück", photoNext: "Weiter →", readTheStory: "Meldung lesen",
  photoOfDay: "Foto des Tages",
  closePhoto: "Fotoansicht schließen", viewPhoto: "Foto im Vollbild ansehen: {title}",
  pickDay: "Einen Tag wählen", today: "Heute", yesterday: "Gestern",
  archiveIntro: "{date} — {count} {word} veröffentlicht. Das Archiv behält alles.",
  theLatest: "Das Neueste", top5Title: "Die Top 5 von heute", top5Kicker: "Der Morgenüberblick",
  top5Intro: "Die fünf Meldungen, die heute Morgen am wichtigsten sind — die meistgelesenen der letzten 24 Stunden.",
  mostRead: "Meistgelesen", mostReadIntro: "Die Meldungen, die Leser in den letzten 48 Stunden am häufigsten geöffnet haben.",
  galleryLink: "Zur Galerie →", moreLink: "Mehr {section} →", back: "Zurück", backAria: "Zurück zur Titelseite",
  textSize: "Schriftgröße im Lesemodus", textSmaller: "Schrift verkleinern", textBigger: "Schrift vergrößern",
  by: "Von", noSummary: "Diese Meldung wurde ohne Zusammenfassung veröffentlicht. Lesen Sie den vollständigen Bericht bei der Quelle.",
  readFullAt: "Die ganze Meldung bei {source} lesen", moreToRead: "Mehr zu lesen",
  nlKicker: "Newsletter", nlIntro: "Die wichtigsten Meldungen des Tages in einer kurzen E-Mail, jeden Morgen um 7:00 Uhr (Dhaka-Zeit) kostenlos versandt. Tragen Sie sich ein, und der nächste Überblick landet morgen früh in Ihrem Postfach.",
  nlCountOne: "{count} Abonnent", nlCountMany: "{count} Abonnenten",
  nlLastSent: "Letzter Überblick versandt {when} an {count}", nlNoneSent: "Noch kein Überblick versandt",
  nlSignedUpAs: "Eingetragen als", nlUnsubscribe: "Abbestellen", nlRemoving: "Wird entfernt…",
  nlEmailLabel: "E-Mail-Adresse für den Newsletter", nlJoin: "In die Liste eintragen", nlJoining: "Wird eingetragen…",
  nlSendNow: "Den Überblick von heute jetzt senden", nlSending: "Wird gesendet…",
  nlSendNote: "Wird einmal täglich gesendet — ist der Überblick von heute schon raus, meldet dies das, statt zweimal zu senden.",
  nlAlreadyOnList: "Diese Adresse steht schon auf der Liste — der nächste Überblick kommt morgen um 7:00 Uhr.",
  nlWelcome: "Sie stehen auf der Liste — der nächste Überblick kommt morgen um 7:00 Uhr.",
  nlRemoved: "Sie wurden von der Liste entfernt.", nlNotOnList: "Diese Adresse stand nicht auf der Liste.",
  nlEnterEmail: "Geben Sie zuerst Ihre E-Mail-Adresse ein.",
  nlAddFailed: "Diese E-Mail konnte nicht hinzugefügt werden — prüfen Sie sie und versuchen Sie es erneut.",
  nlUpdateFailed: "Die Liste konnte gerade nicht aktualisiert werden — versuchen Sie es erneut.",
  nlSendFailed: "Der Überblick konnte gerade nicht gesendet werden — versuchen Sie es erneut.",
  nlSentTo: "Der Überblick von heute ist unterwegs an {word}.",
  nlAlreadySent: "Der Überblick von heute wurde bereits gesendet — der nächste geht morgen um 7:00 Uhr raus.",
  nlNoSubscribers: "Noch niemand auf der Liste — tragen Sie sich oben ein, und die Überblicke beginnen.",
  footerAbout: "Schlagzeilen und Zusammenfassungen stammen von ihren Verlagen und werden stündlich aktualisiert. Tippen Sie auf eine Meldung, um sie vollständig bei der Quelle zu lesen.",
  lastUpdatedLabel: "Zuletzt aktualisiert", editionCount: "· {count} Meldungen in dieser Ausgabe",
  emptyFilterTitle: "Keine Meldung entspricht diesem Filter",
  emptyFilterSub: "Keine Quelle und kein Thema in dieser Ansicht hat derzeit so eine Meldung. Setzen Sie den Filter zurück, um alles zu sehen.",
  emptySearchTitle: "Keine Meldung entspricht „{query}“",
  emptySearchSub: "Versuchen Sie eine kürzere oder andere Suche — stündlich kommen neue Meldungen.",
  emptySavedTitle: "Noch keine gespeicherten Meldungen",
  emptySavedSub: "Tippen Sie auf das Lesezeichen einer Meldung, und sie wartet hier auf Sie.",
  emptyHistoryTitle: "Noch nichts gelesen",
  emptyHistorySub: "Meldungen, die Sie öffnen, erscheinen hier, damit Sie dort weiterlesen können, wo Sie aufgehört haben.",
  emptyPhotosTitle: "Noch keine Fotos",
  emptyPhotosSub: "Die Agenturen haben in den letzten zwei Tagen keine Bilder geliefert. Aktualisieren Sie, um erneut zu prüfen.",
  emptyLiveTitle: "Gerade keine Live-Aktualisierungen",
  emptyLiveSub: "In den letzten zwölf Stunden wurde nichts veröffentlicht. Diese Seite prüft von selbst jede Minute erneut.",
  emptyArchiveTitle: "Keine Meldungen an diesem Tag",
  emptyArchiveSub: "An diesem Datum wurde im Archiv nichts veröffentlicht. Versuchen Sie einen anderen Tag.",
  emptyDefaultTitle: "Noch keine Meldungen",
  emptyDefaultSub: "Die Druckerpressen sind einen Moment ruhig. Aktualisieren Sie, um die neuesten Schlagzeilen zu holen.",
  refreshWires: "Meldungen aktualisieren",
  wiresUnreachable: "Einige Agenturen waren gerade nicht erreichbar — die letzte gespeicherte Ausgabe wird gezeigt.",
  wiresFailed: "Die Agenturen konnten nicht erreicht werden — die letzte gespeicherte Ausgabe wird gezeigt.",
  historyClearFailed: "Ihr Leseverlauf konnte nicht gelöscht werden — versuchen Sie es erneut.",
};

const ru: UiStrings = {
  nav: {
    front: "Главная", live: "В прямом эфире", world: "Мир", bangladesh: "Бангладеш",
    opinion: "Мнения", business: "Бизнес", technology: "Технологии", sports: "Спорт",
    entertainment: "Культура", health: "Здоровье", science: "Наука", bangla: "Бенгальский",
    photos: "Фото", archive: "Архив", saved: "Сохранённые", history: "Недавно прочитанные",
  },
  sections: {
    top: "Главная новость", world: "Мир", bangladesh: "Бангладеш", opinion: "Мнения",
    business: "Бизнес", technology: "Технологии", sports: "Спорт", entertainment: "Культура",
    health: "Здоровье", science: "Наука и экология", bangla: "Бенгальский",
  },
  prayers: { fajr: "Фаджр", dhuhr: "Зухр", asr: "Аср", maghrib: "Магриб", isha: "Иша" },
  conditions: {
    "Clear sky": "Ясно", "Mainly clear": "Преимущественно ясно", "Partly cloudy": "Переменная облачность",
    Overcast: "Пасмурно", Fog: "Туман", Drizzle: "Морось", Rain: "Дождь", Snow: "Снег",
    "Rain showers": "Ливни", "Snow showers": "Снегопады", Thunderstorm: "Гроза",
  },
  language: "Язык", dhakaEdition: "Даккский выпуск", updated: "Обновлено", refresh: "Обновить",
  updating: "Обновление…", refreshAria: "Обновить новости", dark: "Тёмная", light: "Светлая",
  switchToDark: "Включить тёмную тему", switchToLight: "Включить светлую тему",
  weather: "Погода", weatherAria: "Погода в Дакке и Кхулне", humidity: "Влажность", wind: "Ветер",
  prayerTimes: "Время молитв", prayerAria: "Время молитв для Дакки и Кхулны",
  breaking: "Срочно", tagline: "Мир · Бангладеш · Бизнес · Спорт — на английском и Bangla",
  marketsAria: "Рынки: курс доллара к таке, цена золота и индекс биржи Дакки",
  gold: "Золото", searchLabel: "Поиск новостей", searchPlaceholder: "Поиск по заголовкам…", search: "Искать",
  clear: "Сбросить", searchHint: "Введите не менее двух символов для поиска по заголовкам.",
  latestHeadlines: "Последние заголовки", sectionsAria: "Разделы новостей",
  loadingTitle: "Готовится главная страница…", loadingSub: "Собираются свежие новости из Дакки и со всего мира.",
  loadErrorTitle: "Не удалось загрузить выпуск", loadErrorSub: "При подготовке этой страницы что-то пошло не так.",
  tryAgain: "Попробовать снова", justNow: "Только что", minAgo: "{n} мин. назад", hrAgo: "{n} ч. назад",
  dayAgo: "1 день назад", daysAgo: "{n} дн. назад", advertisement: "Реклама", yourAdHere: "Ваша реклама здесь",
  adText: "Это место зарезервировано для рекламы. Охватите читателей в Бангладеш и по всему миру.",
  publisher: "Источник", topic: "Тема", all: "Все", allTopics: "Все темы", clearFilters: "Сбросить фильтры",
  filterAria: "Фильтровать новости по источнику и теме", saveStory: "Сохранить эту новость",
  removeSaved: "Убрать из сохранённых", savedLabel: "Сохранено", saveForLater: "Сохранить на потом",
  shareStory: "Поделиться этой новостью", linkCopied: "Ссылка скопирована", copyFailed: "Не удалось скопировать ссылку",
  resultsFor: "Результаты по запросу «{query}»", resultsSub: "{count} {word} в архиве",
  storyWord: "новость", storiesWord: "новостей", updateWord: "обновление", updatesWord: "обновлений",
  readWord: "прочтение", readsWord: "прочтений", fromWord: "от", onWord: "по теме",
  liveBlog: "Живой блог", rollingCoverage: "Непрерывное освещение",
  liveIntro: "Все новости за последние двенадцать часов, сначала новые. Эта страница сама проверяет обновления каждую минуту — пока {count} {word}.",
  clearHistoryBtn: "Очистить историю", clearing: "Очистка…", clearHistoryAria: "Очистить историю чтения",
  historyIntro: "Новости, которые вы открыли, сначала самые недавние.",
  photosIntro: "Самые читаемые фотографии за последние 48 часов. Коснитесь фото, чтобы увидеть его на весь экран.",
  photoOf: "Фото {n} из {total}", photoPrev: "← Назад", photoNext: "Вперёд →", readTheStory: "Читать новость",
  photoOfDay: "Фото дня",
  closePhoto: "Закрыть просмотр фото", viewPhoto: "Смотреть фото на весь экран: {title}",
  pickDay: "Выберите день", today: "Сегодня", yesterday: "Вчера",
  archiveIntro: "{date} — опубликовано {count} {word}. Архив хранит всё.",
  theLatest: "Самое свежее", top5Title: "Топ-5 дня", top5Kicker: "Утренний обзор",
  top5Intro: "Пять новостей, которые важнее всего этим утром, — самые читаемые за последние 24 часа.",
  mostRead: "Самое читаемое", mostReadIntro: "Новости, которые читатели открывали чаще всего за последние 48 часов.",
  galleryLink: "Галерея →", moreLink: "Ещё {section} →", back: "Назад", backAria: "Назад на главную",
  textSize: "Размер текста для чтения", textSmaller: "Уменьшить текст", textBigger: "Увеличить текст",
  by: "Автор:", noSummary: "Эта новость была опубликована без аннотации. Читайте полный репортаж у источника.",
  readFullAt: "Читать новость полностью: {source}", moreToRead: "Читайте также",
  nlKicker: "Рассылка", nlIntro: "Главные новости дня в одном коротком письме, бесплатно каждое утро в 7:00 по времени Дакки. Вступите в список, и следующий обзор придёт завтра утром.",
  nlCountOne: "{count} подписчик", nlCountMany: "{count} подписчиков",
  nlLastSent: "Последний обзор отправлен {when} — получателей: {count}", nlNoneSent: "Обзор ещё не отправлялся",
  nlSignedUpAs: "Вы подписаны как", nlUnsubscribe: "Отписаться", nlRemoving: "Удаление…",
  nlEmailLabel: "Электронная почта для рассылки", nlJoin: "Вступить в список", nlJoining: "Добавление…",
  nlSendNow: "Отправить сегодняшний обзор сейчас", nlSending: "Отправка…",
  nlSendNote: "Отправляется раз в день: если сегодняшний обзор уже ушёл, здесь будет об этом сказано вместо повторной отправки.",
  nlAlreadyOnList: "Этот адрес уже в списке — следующий обзор придёт завтра в 7:00.",
  nlWelcome: "Вы в списке — следующий обзор придёт завтра в 7:00.",
  nlRemoved: "Вы удалены из списка.", nlNotOnList: "Этого адреса не было в списке.",
  nlEnterEmail: "Сначала введите адрес электронной почты.",
  nlAddFailed: "Не удалось добавить этот адрес — проверьте его и попробуйте снова.",
  nlUpdateFailed: "Не удалось обновить список — попробуйте снова.",
  nlSendFailed: "Не удалось отправить обзор — попробуйте снова.",
  nlSentTo: "Сегодняшний обзор отправлен — получателей: {count}.",
  nlAlreadySent: "Сегодняшний обзор уже отправлен — следующий уйдёт завтра в 7:00.",
  nlNoSubscribers: "В списке пока никого нет — вступите выше, и обзоры начнутся.",
  footerAbout: "Заголовки и аннотации принадлежат их издателям и обновляются каждый час. Коснитесь новости, чтобы прочитать её полностью у источника.",
  lastUpdatedLabel: "Последнее обновление", editionCount: "· {count} новостей в этом выпуске",
  emptyFilterTitle: "По этому фильтру ничего нет",
  emptyFilterSub: "Ни у одного источника или темы в этом виде сейчас нет такой новости. Сбросьте фильтр, чтобы увидеть всё.",
  emptySearchTitle: "По запросу «{query}» ничего не найдено",
  emptySearchSub: "Попробуйте более короткий или другой запрос — новые новости приходят каждый час.",
  emptySavedTitle: "Сохранённых новостей пока нет",
  emptySavedSub: "Коснитесь закладки на любой новости, и она будет ждать вас здесь.",
  emptyHistoryTitle: "Вы пока ничего не читали",
  emptyHistorySub: "Новости, которые вы откроете, появятся здесь, чтобы продолжить с того места, где вы остановились.",
  emptyPhotosTitle: "Фотографий пока нет",
  emptyPhotosSub: "Агентства не присылали фотографий за последние два дня. Обновите, чтобы проверить снова.",
  emptyLiveTitle: "Прямых обновлений сейчас нет",
  emptyLiveSub: "За последние двенадцать часов ничего не публиковалось. Эта страница сама проверяет каждую минуту.",
  emptyArchiveTitle: "В этот день новостей не было",
  emptyArchiveSub: "В архиве на эту дату ничего не публиковалось. Попробуйте другой день.",
  emptyDefaultTitle: "Новостей пока нет",
  emptyDefaultSub: "Прессы ненадолго затихли. Обновите, чтобы получить свежие заголовки.",
  refreshWires: "Обновить новости",
  wiresUnreachable: "Некоторые агентства были недоступны — показывается последний сохранённый выпуск.",
  wiresFailed: "Не удалось связаться с агентствами — показывается последний сохранённый выпуск.",
  historyClearFailed: "Не удалось очистить историю чтения — попробуйте снова.",
};

const zh: UiStrings = {
  nav: {
    front: "头版", live: "直播", world: "国际", bangladesh: "孟加拉国",
    opinion: "观点", business: "商业", technology: "科技", sports: "体育",
    entertainment: "娱乐", health: "健康", science: "科学", bangla: "孟加拉语",
    photos: "图片", archive: "档案", saved: "已收藏", history: "最近阅读",
  },
  sections: {
    top: "头条", world: "国际", bangladesh: "孟加拉国", opinion: "观点",
    business: "商业", technology: "科技", sports: "体育", entertainment: "娱乐",
    health: "健康", science: "科学与环境", bangla: "孟加拉语",
  },
  prayers: { fajr: "晨礼", dhuhr: "晌礼", asr: "晡礼", maghrib: "昏礼", isha: "宵礼" },
  conditions: {
    "Clear sky": "晴朗", "Mainly clear": "大部晴朗", "Partly cloudy": "局部多云",
    Overcast: "阴天", Fog: "有雾", Drizzle: "毛毛雨", Rain: "下雨", Snow: "下雪",
    "Rain showers": "阵雨", "Snow showers": "阵雪", Thunderstorm: "雷暴",
  },
  language: "语言", dhakaEdition: "达卡版", updated: "已更新", refresh: "刷新",
  updating: "更新中…", refreshAria: "刷新新闻", dark: "深色", light: "浅色",
  switchToDark: "切换到深色模式", switchToLight: "切换到浅色模式",
  weather: "天气", weatherAria: "达卡和库尔纳的天气", humidity: "湿度", wind: "风速",
  prayerTimes: "礼拜时间", prayerAria: "达卡和库尔纳的礼拜时间",
  breaking: "突发", tagline: "国际 · 孟加拉国 · 商业 · 体育 — 英语与 Bangla",
  marketsAria: "市场：美元兑塔卡汇率、金价和达卡证券交易所指数",
  gold: "黄金", searchLabel: "搜索新闻", searchPlaceholder: "搜索标题…", search: "搜索",
  clear: "清除", searchHint: "至少输入两个字符来搜索标题。",
  latestHeadlines: "最新标题", sectionsAria: "新闻栏目",
  loadingTitle: "正在排版头版…", loadingSub: "正在汇集达卡和世界各地的最新消息。",
  loadErrorTitle: "本期加载失败", loadErrorSub: "排版此页面时出了点问题。",
  tryAgain: "重试", justNow: "刚刚", minAgo: "{n} 分钟前", hrAgo: "{n} 小时前",
  dayAgo: "1 天前", daysAgo: "{n} 天前", advertisement: "广告", yourAdHere: "您的广告位",
  adText: "此空间为广告预留。触达孟加拉国和世界各地的读者。",
  publisher: "来源", topic: "话题", all: "全部", allTopics: "全部话题", clearFilters: "清除筛选",
  filterAria: "按来源和话题筛选新闻", saveStory: "收藏这条新闻",
  removeSaved: "从收藏中移除", savedLabel: "已收藏", saveForLater: "稍后阅读",
  shareStory: "分享这条新闻", linkCopied: "链接已复制", copyFailed: "无法复制链接",
  resultsFor: "“{query}”的搜索结果", resultsSub: "档案中的 {count} 条{word}",
  storyWord: "新闻", storiesWord: "新闻", updateWord: "条更新", updatesWord: "条更新",
  readWord: "次阅读", readsWord: "次阅读", fromWord: "来自", onWord: "关于",
  liveBlog: "直播博客", rollingCoverage: "滚动报道",
  liveIntro: "过去十二小时的每条新闻，最新在前。本页面每分钟自动检查更新——目前共 {count} {word}。",
  clearHistoryBtn: "清除记录", clearing: "清除中…", clearHistoryAria: "清除阅读记录",
  historyIntro: "您打开过的新闻，最新在前。",
  photosIntro: "过去 48 小时最受欢迎的图片。点按任意图片可全屏查看。",
  photoOf: "第 {n} 张，共 {total} 张", photoPrev: "← 上一张", photoNext: "下一张 →", readTheStory: "阅读新闻",
  photoOfDay: "今日图片",
  closePhoto: "关闭图片查看器", viewPhoto: "全屏查看图片：{title}",
  pickDay: "选择一天", today: "今天", yesterday: "昨天",
  archiveIntro: "{date} — 共发布 {count} 条{word}。档案会保留全部内容。",
  theLatest: "最新消息", top5Title: "今日五大", top5Kicker: "晨间摘要",
  top5Intro: "今晨最重要的五条新闻——过去 24 小时阅读量最高。",
  mostRead: "最受欢迎", mostReadIntro: "过去 48 小时读者打开最多的新闻。",
  galleryLink: "图库 →", moreLink: "更多{section} →", back: "返回", backAria: "返回头版",
  textSize: "阅读字号", textSmaller: "减小字号", textBigger: "增大字号",
  by: "作者", noSummary: "这条新闻发布时没有摘要。请在来源处阅读完整报道。",
  readFullAt: "在 {source} 阅读完整新闻", moreToRead: "更多阅读",
  nlKicker: "新闻简报", nlIntro: "把一天的要闻汇成一封简短邮件，每天早上 7:00（达卡时间）免费发送。加入列表，下一期简报明早就会送到您的收件箱。",
  nlCountOne: "{count} 位订阅者", nlCountMany: "{count} 位订阅者",
  nlLastSent: "上一期简报于 {when} 发送给 {count} 人", nlNoneSent: "尚未发送过简报",
  nlSignedUpAs: "已用此地址订阅", nlUnsubscribe: "取消订阅", nlRemoving: "移除中…",
  nlEmailLabel: "简报的电子邮箱地址", nlJoin: "加入列表", nlJoining: "加入中…",
  nlSendNow: "立即发送今日简报", nlSending: "发送中…",
  nlSendNote: "每天只发送一次——如果今日简报已经发出，这里会告知您，而不会重复发送。",
  nlAlreadyOnList: "该地址已在列表中——下一期简报明早 7:00 送达。",
  nlWelcome: "您已加入列表——下一期简报明早 7:00 送达。",
  nlRemoved: "已将您从列表中移除。", nlNotOnList: "该地址不在列表中。",
  nlEnterEmail: "请先输入您的电子邮箱地址。",
  nlAddFailed: "无法添加该邮箱——请检查后重试。",
  nlUpdateFailed: "目前无法更新列表——请重试。",
  nlSendFailed: "目前无法发送简报——请重试。",
  nlSentTo: "今日简报正在发送给{word}。",
  nlAlreadySent: "今日简报已发送——下一期明早 7:00 发出。",
  nlNoSubscribers: "列表中还没有人——在上方加入，简报就会开始。",
  footerAbout: "标题和摘要来自其发布者，每小时更新。点按任意新闻即可在来源处阅读全文。",
  lastUpdatedLabel: "最后更新", editionCount: "· 本期共 {count} 条新闻",
  emptyFilterTitle: "没有符合此筛选的新闻",
  emptyFilterSub: "此视图中目前没有任何来源或话题有这样的新闻。清除筛选即可查看全部。",
  emptySearchTitle: "没有符合“{query}”的新闻",
  emptySearchSub: "试试更短或不同的搜索——每小时都有新新闻。",
  emptySavedTitle: "还没有收藏的新闻",
  emptySavedSub: "点按任意新闻的书签，它就会在这里等您。",
  emptyHistoryTitle: "还没有阅读记录",
  emptyHistorySub: "您打开的新闻会出现在这里，方便您从中断处继续阅读。",
  emptyPhotosTitle: "还没有图片",
  emptyPhotosSub: "过去两天通讯社没有发来图片。刷新后再看看。",
  emptyLiveTitle: "目前没有直播更新",
  emptyLiveSub: "过去十二小时没有发布任何内容。本页面每分钟自动重新检查。",
  emptyArchiveTitle: "那天没有新闻",
  emptyArchiveSub: "档案中该日期没有发布任何内容。试试其他日期。",
  emptyDefaultTitle: "还没有新闻",
  emptyDefaultSub: "印刷机暂时安静。刷新以获取最新标题。",
  refreshWires: "刷新新闻",
  wiresUnreachable: "部分通讯社暂时无法连接——显示的是最近保存的一期。",
  wiresFailed: "无法连接通讯社——显示的是最近保存的一期。",
  historyClearFailed: "无法清除您的阅读记录——请重试。",
};

export const STRINGS: Record<LangCode, UiStrings> = {
  en,
  bn,
  hi,
  ur,
  ar,
  es,
  fr,
  de,
  ru,
  zh,
};

/* ------------------------- localized formatting -------------------------- */

// Publisher names that feeds carry in Bangla script get a Latin-script
// form in every other interface language, so a Bangla masthead name
// never leaks into (say) the English edition. In Bangla the original
// names stand as the publishers print them.
const SOURCE_LATIN: Record<string, string> = {
  "প্রথম আলো": "Prothom Alo",
  "BBC বাংলা": "BBC Bangla",
  "আজকের পত্রিকা": "Ajker Patrika",
  "বাংলার আলো নিউজ": "Banglar Alo News",
  "সমকাল": "Samakal",
  "যুগান্তর": "Jugantor",
  "কালের কণ্ঠ": "Kaler Kantho",
  "বাংলাদেশ প্রতিদিন": "Bangladesh Pratidin",
  "দৈনিক ইত্তেফাক": "Daily Ittefaq",
  "ইত্তেফাক": "Ittefaq",
  "জনকণ্ঠ": "Janakantha",
  "মানবজমিন": "Manab Zamin",
  "নয়া দিগন্ত": "Naya Diganta",
  "ভোরের কাগজ": "Bhorer Kagoj",
  "যায়যায়দিন": "Jaijaidin",
  "সংবাদ": "Sangbad",
  "প্রথম আলো অনলাইন": "Prothom Alo",
  "কালবেলা": "Kalbela",
  "খবরের কাগজ": "Khoborer Kagoj",
  "জাতীয় অর্থনীতি": "Jatiya Orthoniti",
  "বাংলাদেশ টাইমস": "Bangladesh Times",
};

/** True when the text carries any character from the Bangla block. */
export function containsBangla(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

export function sourceLabel(name: string, lang: LangCode): string {
  if (lang === "bn") return name;
  const latin = SOURCE_LATIN[name];
  if (latin) return latin;
  // A Bangla-script publisher name with no known Latin form (a new
  // outlet arriving via Google News, say) must still never print
  // Bangla script outside the Bangla edition.
  if (containsBangla(name)) return "Bangla News";
  return name;
}

export function localeOf(lang: LangCode): string {
  return LOCALES[lang];
}

/** "Friday, 4 December 2026" for today in Dhaka, in the chosen language. */
export function dhakaTodayLabel(lang: LangCode): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: "Asia/Dhaka",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

// All clock times on the portal are Dhaka times (the paper's home
// timezone), on a 12-hour clock with AM/PM — e.g. "Friday, 4 December
// 2026 at 8:25 AM" for the footer's "Last updated" line.
export function fullDateTime(iso: string, lang: LangCode): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: "Asia/Dhaka",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function clockTime(iso: string, lang: LangCode): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function longDhakaDate(dateStr: string, lang: LangCode): string {
  const parsed = new Date(`${dateStr}T12:00:00+06:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: "Asia/Dhaka",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

/* --------------------- finish-up pass strings ------------------------- */

// Strings added after the main tables were written, kept in one small
// record so every language carries them: the markets-unavailable line,
// the markets "as of" freshness label, the live blog's "show older updates"
// button, the footer's "Including stories from" label, the prayer
// strip's Dhaka-time / UTC zone labels, and the trust pages (About,
// Privacy Policy, Contact, Terms of Use, Disclaimer, Cookie Policy)
// with their footer link labels and the contact form's labels. The
// reader's full-story strings (loading line, "Full story from …"
// attribution, the couldn't-load note and the related-coverage
// headings) live here too.
export type ExtraStrings = {
  marketsUnavailable: string;
  marketsAsOf: string;
  showOlder: string;
  footerFrom: string;
  dhakaTime: string;
  utcTime: string;
  pageAbout: string;
  pagePrivacy: string;
  pageContact: string;
  pageTerms: string;
  pageDisclaimer: string;
  pageCookies: string;
  backToFront: string;
  contactName: string;
  contactEmail: string;
  contactSubject: string;
  contactMessage: string;
  contactSend: string;
  contactSending: string;
  contactSent: string;
  contactSendFailed: string;
  bodyLoading: string;
  fullStoryFrom: string;
  bodyUnavailable: string;
  moreFromSource: string;
  moreOnTopic: string;
  photoCredit: string;
  seoTitle: string;
  seoIntro: string;
  seoSitemapLabel: string;
  seoRobotsLabel: string;
  seoCopy: string;
  seoCopied: string;
  seoDownload: string;
  seoUrls: string;
  pushTitle: string;
  pushBody: string;
  pushAllow: string;
  pushDismiss: string;
  pushOn: string;
  pushOff: string;
};

export const EXTRA_STRINGS: Record<LangCode, ExtraStrings> = {
  en: {
    marketsUnavailable: "Markets data unavailable — check back shortly",
    marketsAsOf: "as of {time}",
    showOlder: "Show older updates",
    footerFrom: "Including stories from",
    dhakaTime: "Dhaka time",
    utcTime: "UTC",
    pageAbout: "About",
    pagePrivacy: "Privacy Policy",
    pageContact: "Contact",
    pageTerms: "Terms of Use",
    pageDisclaimer: "Disclaimer",
    pageCookies: "Cookie Policy",
    backToFront: "Back to the front page",
    contactName: "Your name",
    contactEmail: "Your email",
    contactSubject: "Subject",
    contactMessage: "Message",
    contactSend: "Send message",
    contactSending: "Sending…",
    contactSent:
      "Thank you — your message has been sent. We read every message and reply when a reply is needed.",
    contactSendFailed: "Your message could not be sent. Please try again.",
    bodyLoading: "Loading the full story…",
    fullStoryFrom: "Full story from {source}",
    bodyUnavailable:
      "We couldn't load the full text of this story from {source}. The summary above is the publisher's own wire text — you can read the complete story at the source.",
    moreFromSource: "More from {source}",
    moreOnTopic: "More on this topic",
    photoCredit: "Photo: {source}",
    seoTitle: "Sitemap & robots.txt",
    seoIntro:
      "Search engines use these two files to find and index this portal. The sitemap is generated from the live story cache every time it is requested, so new stories appear in it as they arrive.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "Copy",
    seoCopied: "Copied",
    seoDownload: "Download",
    seoUrls: "{count} URLs in the sitemap",
    pushTitle: "Breaking news, straight to you",
    pushBody: "Allow notifications and we will let you know when a big story breaks. Alerts arrive through our push partner Monetag \u2014 one tap turns them off, anytime.",
    pushAllow: "Allow notifications",
    pushDismiss: "Not now",
    pushOn: "Push notifications: on",
    pushOff: "Push notifications: off",
  },
  bn: {
    marketsUnavailable: "বাজারের তথ্য এখন পাওয়া যাচ্ছে না — কিছুক্ষণ পরে আবার দেখুন",
    marketsAsOf: "{time} পর্যন্ত হালনাগাদ",
    showOlder: "আরও পুরনো আপডেট দেখুন",
    footerFrom: "যেসব মাধ্যমের খবর রয়েছে",
    dhakaTime: "ঢাকা সময়",
    utcTime: "UTC",
    pageAbout: "আমাদের সম্পর্কে",
    pagePrivacy: "গোপনীয়তা নীতি",
    pageContact: "যোগাযোগ",
    pageTerms: "ব্যবহারের শর্তাবলি",
    pageDisclaimer: "দায়মুক্তি",
    pageCookies: "কুকি নীতি",
    backToFront: "প্রথম পাতায় ফিরুন",
    contactName: "আপনার নাম",
    contactEmail: "আপনার ইমেইল",
    contactSubject: "বিষয়",
    contactMessage: "বার্তা",
    contactSend: "বার্তা পাঠান",
    contactSending: "পাঠানো হচ্ছে…",
    contactSent:
      "ধন্যবাদ — আপনার বার্তা পাঠানো হয়েছে। আমরা প্রতিটি বার্তা পড়ি এবং প্রয়োজনে উত্তর দিই।",
    contactSendFailed: "আপনার বার্তা পাঠানো যায়নি। আবার চেষ্টা করুন।",
    bodyLoading: "পুরো খবরটি লোড হচ্ছে…",
    fullStoryFrom: "{source} থেকে পুরো খবর",
    bodyUnavailable:
      "এই খবরের পুরো লেখাটি {source} থেকে লোড করা যায়নি। উপরের সারাংশটি প্রকাশকের নিজের ওয়্যার টেক্সট — পুরো খবরটি সোর্সে গিয়ে পড়তে পারেন।",
    moreFromSource: "{source} থেকে আরও",
    moreOnTopic: "এই বিষয়ে আরও",
    photoCredit: "ছবি: {source}",
    seoTitle: "সাইটম্যাপ ও robots.txt",
    seoIntro:
      "সার্চ ইঞ্জিন এই দুটি ফাইল দিয়ে এই পোর্টালটি খুঁজে পায় ও সূচিবদ্ধ করে। সাইটম্যাপটি প্রতিবার অনুরোধে লাইভ খবর ভান্ডার থেকে তৈরি হয়, তাই নতুন খবর এলেই তা এতে যোগ হয়।",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "কপি করুন",
    seoCopied: "কপি হয়েছে",
    seoDownload: "ডাউনলোড",
    seoUrls: "সাইটম্যাপে {count}টি URL",
    pushTitle: "ব্রেকিং নিউজ, সরাসরি আপনার কাছে",
    pushBody: "নোটিফিকেশন চালু করলে বড় খবর এলেই জানিয়ে দেব। সতর্কবার্তা আসে আমাদের পুশ-সহযোগী Monetag-এর মাধ্যমে — এক ছোঁয়ায় যেকোনো সময় বন্ধ করা যায়।",
    pushAllow: "নোটিফিকেশন চালু করুন",
    pushDismiss: "এখন নয়",
    pushOn: "পুশ নোটিফিকেশন: চালু",
    pushOff: "পুশ নোটিফিকেশন: বন্ধ",
  },
  hi: {
    marketsUnavailable: "बाज़ार डेटा उपलब्ध नहीं है — थोड़ी देर बाद फिर देखें",
    marketsAsOf: "{time} तक",
    showOlder: "पुराने अपडेट दिखाएं",
    footerFrom: "इन स्रोतों की खबरें शामिल हैं",
    dhakaTime: "ढाका समय",
    utcTime: "UTC",
    pageAbout: "हमारे बारे में",
    pagePrivacy: "गोपनीयता नीति",
    pageContact: "संपर्क",
    pageTerms: "उपयोग की शर्तें",
    pageDisclaimer: "अस्वीकरण",
    pageCookies: "कुकी नीति",
    backToFront: "मुख्य पृष्ठ पर वापस जाएं",
    contactName: "आपका नाम",
    contactEmail: "आपका ईमेल",
    contactSubject: "विषय",
    contactMessage: "संदेश",
    contactSend: "संदेश भेजें",
    contactSending: "भेजा जा रहा है…",
    contactSent:
      "धन्यवाद — आपका संदेश भेज दिया गया है। हम हर संदेश पढ़ते हैं और ज़रूरत पड़ने पर जवाब देते हैं।",
    contactSendFailed: "आपका संदेश नहीं भेजा जा सका। कृपया फिर से प्रयास करें।",
    bodyLoading: "पूरी खबर लोड हो रही है…",
    fullStoryFrom: "{source} से पूरी खबर",
    bodyUnavailable:
      "इस खबर का पूरा पाठ {source} से लोड नहीं हो सका। ऊपर दिया गया सारांश प्रकाशक का अपना वायर टेक्स्ट है — पूरी खबर आप स्रोत पर पढ़ सकते हैं।",
    moreFromSource: "{source} से और खबरें",
    moreOnTopic: "इस विषय पर और",
    photoCredit: "फ़ोटो: {source}",
    seoTitle: "साइटमैप और robots.txt",
    seoIntro:
      "खोज इंजन इन्हीं दो फ़ाइलों से इस पोर्टल को ढूंढते और अनुक्रमित करते हैं। साइटमैप हर अनुरोध पर लाइव समाचार संग्रह से बनता है, इसलिए नई खबरें आते ही इसमें जुड़ जाती हैं।",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "कॉपी करें",
    seoCopied: "कॉपी हो गया",
    seoDownload: "डाउनलोड",
    seoUrls: "साइटमैप में {count} URL",
    pushTitle: "ब्रेकिंग न्यूज़, सीधे आप तक",
    pushBody: "नोटिफिकेशन चालू करें — बड़ी खबर आते ही हम बता देंगे। अलर्ट हमारे पुश पार्टनर Monetag से आते हैं — एक टैप से कभी भी बंद करें।",
    pushAllow: "नोटिफिकेशन चालू करें",
    pushDismiss: "अभी नहीं",
    pushOn: "पुश नोटिफिकेशन: चालू",
    pushOff: "पुश नोटिफिकेशन: बंद",
  },
  ur: {
    marketsUnavailable: "مارکیٹ ڈیٹا دستیاب نہیں — تھوڑی دیر بعد دوبارہ دیکھیں",
    marketsAsOf: "{time} تک تازہ",
    showOlder: "پرانے اپڈیٹس دکھائیں",
    footerFrom: "ان ذرائع کی خبریں شامل ہیں",
    dhakaTime: "ڈھاکہ وقت",
    utcTime: "UTC",
    pageAbout: "ہمارے بارے میں",
    pagePrivacy: "رازداری کی پالیسی",
    pageContact: "رابطہ",
    pageTerms: "استعمال کی شرائط",
    pageDisclaimer: "دستبرداری",
    pageCookies: "کوکی پالیسی",
    backToFront: "مرکزی صفحے پر واپس جائیں",
    contactName: "آپ کا نام",
    contactEmail: "آپ کا ای میل",
    contactSubject: "موضوع",
    contactMessage: "پیغام",
    contactSend: "پیغام بھیجیں",
    contactSending: "بھیجا جا رہا ہے…",
    contactSent:
      "شکریہ — آپ کا پیغام بھیج دیا گیا ہے۔ ہم ہر پیغام پڑھتے ہیں اور ضرورت پڑنے پر جواب دیتے ہیں۔",
    contactSendFailed: "آپ کا پیغام نہیں بھیجا جا سکا۔ براہ کرم دوبارہ کوشش کریں۔",
    bodyLoading: "مکمل خبر لوڈ ہو رہی ہے…",
    fullStoryFrom: "{source} سے مکمل خبر",
    bodyUnavailable:
      "اس خبر کا مکمل متن {source} سے لوڈ نہیں ہو سکا۔ اوپر دیا گیا خلاصہ ناشر کا اپنا وائر ٹیکسٹ ہے — مکمل خبر آپ ماخذ پر پڑھ سکتے ہیں۔",
    moreFromSource: "{source} سے مزید",
    moreOnTopic: "اس موضوع پر مزید",
    photoCredit: "تصویر: {source}",
    seoTitle: "سائٹ میپ اور robots.txt",
    seoIntro:
      "سرچ انجن انہی دو فائلوں سے اس پورٹل کو تلاش اور انڈیکس کرتے ہیں۔ سائٹ میپ ہر درخواست پر لائیو خبروں کے ذخیرے سے بنتی ہے، اس لیے نئی خبریں آتے ہی اس میں شامل ہو جاتی ہیں۔",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "کاپی کریں",
    seoCopied: "کاپی ہو گیا",
    seoDownload: "ڈاؤن لوڈ",
    seoUrls: "سائٹ میپ میں {count} یو آر ایل",
    pushTitle: "بریکنگ نیوز، براہ راست آپ تک",
    pushBody: "اطلاعات آن کریں — بڑی خبر آتے ہی ہم بتا دیں گے۔ الرٹس ہمارے پش پارٹنر Monetag سے آتے ہیں — ایک ٹیپ سے کسی بھی وقت بند کریں۔",
    pushAllow: "اطلاعات آن کریں",
    pushDismiss: "ابھی نہیں",
    pushOn: "پش اطلاعات: آن",
    pushOff: "پش اطلاعات: آف",
  },
  ar: {
    marketsUnavailable: "بيانات الأسواق غير متاحة — تحقق مرة أخرى قريبًا",
    marketsAsOf: "حتى {time}",
    showOlder: "عرض التحديثات الأقدم",
    footerFrom: "يتضمن أخبارًا من",
    dhakaTime: "بتوقيت دكا",
    utcTime: "UTC",
    pageAbout: "من نحن",
    pagePrivacy: "سياسة الخصوصية",
    pageContact: "اتصل بنا",
    pageTerms: "شروط الاستخدام",
    pageDisclaimer: "إخلاء المسؤولية",
    pageCookies: "سياسة ملفات تعريف الارتباط",
    backToFront: "العودة إلى الصفحة الرئيسية",
    contactName: "اسمك",
    contactEmail: "بريدك الإلكتروني",
    contactSubject: "الموضوع",
    contactMessage: "الرسالة",
    contactSend: "إرسال الرسالة",
    contactSending: "جارٍ الإرسال…",
    contactSent: "شكرًا لك — تم إرسال رسالتك. نقرأ كل رسالة ونرد عند الحاجة.",
    contactSendFailed: "تعذّر إرسال رسالتك. يرجى المحاولة مرة أخرى.",
    bodyLoading: "جارٍ تحميل الخبر الكامل…",
    fullStoryFrom: "الخبر الكامل من {source}",
    bodyUnavailable:
      "تعذّر تحميل النص الكامل لهذا الخبر من {source}. الملخص أعلاه هو نص الوكالة الخاص بالناشر — يمكنك قراءة الخبر الكامل في المصدر.",
    moreFromSource: "المزيد من {source}",
    moreOnTopic: "المزيد حول هذا الموضوع",
    photoCredit: "الصورة: {source}",
    seoTitle: "خريطة الموقع وrobots.txt",
    seoIntro:
      "تستخدم محركات البحث هذين الملفين للعثور على هذا الموقع وفهرسته. تُنشأ خريطة الموقع من مخزون الأخبار المباشر عند كل طلب، فتظهر القصص الجديدة فيها فور وصولها.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "نسخ",
    seoCopied: "تم النسخ",
    seoDownload: "تنزيل",
    seoUrls: "{count} رابط في خريطة الموقع",
    pushTitle: "الأخبار العاجلة، مباشرة إليك",
    pushBody: "اسمح بالإشعارات وسنخبرك فور وقوع خبر مهم. تصل التنبيهات عبر شريكنا Monetag — ويمكنك إيقافها بنقرة واحدة في أي وقت.",
    pushAllow: "السماح بالإشعارات",
    pushDismiss: "ليس الآن",
    pushOn: "الإشعارات: مفعّلة",
    pushOff: "الإشعارات: متوقفة",
  },
  es: {
    marketsUnavailable: "Datos de mercados no disponibles: vuelve a comprobarlo en breve",
    marketsAsOf: "a las {time}",
    showOlder: "Mostrar actualizaciones anteriores",
    footerFrom: "Incluye noticias de",
    dhakaTime: "Hora de Daca",
    utcTime: "UTC",
    pageAbout: "Acerca de",
    pagePrivacy: "Política de privacidad",
    pageContact: "Contacto",
    pageTerms: "Términos de uso",
    pageDisclaimer: "Aviso legal",
    pageCookies: "Política de cookies",
    backToFront: "Volver a la portada",
    contactName: "Su nombre",
    contactEmail: "Su correo electrónico",
    contactSubject: "Asunto",
    contactMessage: "Mensaje",
    contactSend: "Enviar mensaje",
    contactSending: "Enviando…",
    contactSent:
      "Gracias: su mensaje ha sido enviado. Leemos todos los mensajes y respondemos cuando es necesario.",
    contactSendFailed: "No se pudo enviar su mensaje. Inténtelo de nuevo.",
    bodyLoading: "Cargando la noticia completa…",
    fullStoryFrom: "Noticia completa de {source}",
    bodyUnavailable:
      "No se pudo cargar el texto completo de esta noticia desde {source}. El resumen anterior es el texto de agencia del propio editor: puede leer la noticia completa en la fuente.",
    moreFromSource: "Más de {source}",
    moreOnTopic: "Más sobre este tema",
    photoCredit: "Foto: {source}",
    seoTitle: "Mapa del sitio y robots.txt",
    seoIntro:
      "Los buscadores usan estos dos archivos para encontrar e indexar este portal. El mapa del sitio se genera desde el archivo de noticias en vivo en cada solicitud, así que las noticias nuevas aparecen en cuanto llegan.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "Copiar",
    seoCopied: "Copiado",
    seoDownload: "Descargar",
    seoUrls: "{count} URL en el mapa del sitio",
    pushTitle: "Última hora, directamente para ti",
    pushBody: "Activa las notificaciones y te avisaremos cuando haya una gran noticia. Las alertas llegan a través de nuestro socio Monetag: se apagan con un toque, cuando quieras.",
    pushAllow: "Activar notificaciones",
    pushDismiss: "Ahora no",
    pushOn: "Notificaciones: activadas",
    pushOff: "Notificaciones: desactivadas",
  },
  fr: {
    marketsUnavailable: "Données de marché indisponibles — réessayez bientôt",
    marketsAsOf: "à {time}",
    showOlder: "Afficher les mises à jour plus anciennes",
    footerFrom: "Avec des nouvelles de",
    dhakaTime: "Heure de Dacca",
    utcTime: "UTC",
    pageAbout: "À propos",
    pagePrivacy: "Politique de confidentialité",
    pageContact: "Contact",
    pageTerms: "Conditions d'utilisation",
    pageDisclaimer: "Avis de non-responsabilité",
    pageCookies: "Politique relative aux cookies",
    backToFront: "Retour à la une",
    contactName: "Votre nom",
    contactEmail: "Votre e-mail",
    contactSubject: "Objet",
    contactMessage: "Message",
    contactSend: "Envoyer le message",
    contactSending: "Envoi…",
    contactSent:
      "Merci — votre message a été envoyé. Nous lisons chaque message et répondons si nécessaire.",
    contactSendFailed: "Votre message n'a pas pu être envoyé. Veuillez réessayer.",
    bodyLoading: "Chargement de l'article complet…",
    fullStoryFrom: "Article complet de {source}",
    bodyUnavailable:
      "Le texte complet de cet article n'a pas pu être chargé depuis {source}. Le résumé ci-dessus est le texte de dépêche de l'éditeur — vous pouvez lire l'article complet à la source.",
    moreFromSource: "Plus d'articles de {source}",
    moreOnTopic: "Plus sur ce sujet",
    photoCredit: "Photo : {source}",
    seoTitle: "Plan du site et robots.txt",
    seoIntro:
      "Les moteurs de recherche utilisent ces deux fichiers pour trouver et indexer ce portail. Le plan du site est généré à partir des actualités en direct à chaque demande : les nouveaux articles y figurent dès leur arrivée.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "Copier",
    seoCopied: "Copié",
    seoDownload: "Télécharger",
    seoUrls: "{count} URL dans le plan du site",
    pushTitle: "Les dernières infos, directement pour vous",
    pushBody: "Activez les notifications et nous vous préviendrons dès qu'une grande nouvelle tombe. Les alertes arrivent via notre partenaire Monetag : un geste suffit pour les couper, à tout moment.",
    pushAllow: "Activer les notifications",
    pushDismiss: "Pas maintenant",
    pushOn: "Notifications : activées",
    pushOff: "Notifications : désactivées",
  },
  de: {
    marketsUnavailable: "Marktdaten nicht verfügbar — bitte später erneut prüfen",
    marketsAsOf: "Stand {time}",
    showOlder: "Ältere Updates anzeigen",
    footerFrom: "Mit Nachrichten von",
    dhakaTime: "Dhaka-Zeit",
    utcTime: "UTC",
    pageAbout: "Über uns",
    pagePrivacy: "Datenschutzerklärung",
    pageContact: "Kontakt",
    pageTerms: "Nutzungsbedingungen",
    pageDisclaimer: "Haftungsausschluss",
    pageCookies: "Cookie-Richtlinie",
    backToFront: "Zurück zur Startseite",
    contactName: "Ihr Name",
    contactEmail: "Ihre E-Mail",
    contactSubject: "Betreff",
    contactMessage: "Nachricht",
    contactSend: "Nachricht senden",
    contactSending: "Wird gesendet…",
    contactSent:
      "Vielen Dank — Ihre Nachricht wurde gesendet. Wir lesen jede Nachricht und antworten bei Bedarf.",
    contactSendFailed:
      "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
    bodyLoading: "Die vollständige Meldung wird geladen…",
    fullStoryFrom: "Vollständige Meldung von {source}",
    bodyUnavailable:
      "Der vollständige Text dieser Meldung konnte von {source} nicht geladen werden. Die Zusammenfassung oben ist der Agenturtext des Herausgebers — die vollständige Meldung können Sie bei der Quelle lesen.",
    moreFromSource: "Mehr von {source}",
    moreOnTopic: "Mehr zu diesem Thema",
    photoCredit: "Foto: {source}",
    seoTitle: "Sitemap und robots.txt",
    seoIntro:
      "Suchmaschinen nutzen diese beiden Dateien, um dieses Portal zu finden und zu indexieren. Die Sitemap wird bei jeder Anfrage aus dem aktuellen Nachrichtenbestand erstellt, sodass neue Meldungen sofort darin erscheinen.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "Kopieren",
    seoCopied: "Kopiert",
    seoDownload: "Herunterladen",
    seoUrls: "{count} URLs in der Sitemap",
    pushTitle: "Eilmeldungen direkt zu dir",
    pushBody: "Aktiviere Benachrichtigungen und wir melden uns, sobald eine große Nachricht eintrifft. Die Hinweise kommen über unseren Push-Partner Monetag — mit einem Tipp jederzeit wieder aus.",
    pushAllow: "Benachrichtigungen aktivieren",
    pushDismiss: "Jetzt nicht",
    pushOn: "Push-Mitteilungen: ein",
    pushOff: "Push-Mitteilungen: aus",
  },
  ru: {
    marketsUnavailable: "Данные рынков недоступны — проверьте чуть позже",
    marketsAsOf: "на {time}",
    showOlder: "Показать более ранние обновления",
    footerFrom: "Включая новости от",
    dhakaTime: "Время Дакки",
    utcTime: "UTC",
    pageAbout: "О нас",
    pagePrivacy: "Политика конфиденциальности",
    pageContact: "Контакты",
    pageTerms: "Условия использования",
    pageDisclaimer: "Отказ от ответственности",
    pageCookies: "Политика использования файлов cookie",
    backToFront: "Назад на главную",
    contactName: "Ваше имя",
    contactEmail: "Ваш e-mail",
    contactSubject: "Тема",
    contactMessage: "Сообщение",
    contactSend: "Отправить сообщение",
    contactSending: "Отправка…",
    contactSent:
      "Спасибо — ваше сообщение отправлено. Мы читаем каждое сообщение и отвечаем при необходимости.",
    contactSendFailed: "Не удалось отправить сообщение. Попробуйте ещё раз.",
    bodyLoading: "Загружается полный текст новости…",
    fullStoryFrom: "Полный текст: {source}",
    bodyUnavailable:
      "Не удалось загрузить полный текст этой новости с {source}. Аннотация выше — собственный агентский текст издателя; полную новость можно прочитать у источника.",
    moreFromSource: "Ещё от {source}",
    moreOnTopic: "Ещё по этой теме",
    photoCredit: "Фото: {source}",
    seoTitle: "Карта сайта и robots.txt",
    seoIntro:
      "Поисковые системы используют эти два файла, чтобы находить и индексировать этот портал. Карта сайта создаётся из актуального архива новостей при каждом запросе, поэтому новые материалы появляются в ней сразу.",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "Копировать",
    seoCopied: "Скопировано",
    seoDownload: "Скачать",
    seoUrls: "URL в карте сайта: {count}",
    pushTitle: "Срочные новости — сразу вам",
    pushBody: "Включите уведомления, и мы сообщим, когда произойдёт что-то важное. Оповещения приходят через нашего партнёра Monetag — отключаются одним касанием в любой момент.",
    pushAllow: "Включить уведомления",
    pushDismiss: "Не сейчас",
    pushOn: "Уведомления: включены",
    pushOff: "Уведомления: выключены",
  },
  zh: {
    marketsUnavailable: "市场数据暂不可用——请稍后再查看",
    marketsAsOf: "截至 {time}",
    showOlder: "显示更早的更新",
    footerFrom: "包含来自以下媒体的新闻",
    dhakaTime: "达卡时间",
    utcTime: "UTC",
    pageAbout: "关于我们",
    pagePrivacy: "隐私政策",
    pageContact: "联系我们",
    pageTerms: "使用条款",
    pageDisclaimer: "免责声明",
    pageCookies: "Cookie 政策",
    backToFront: "返回首页",
    contactName: "您的姓名",
    contactEmail: "您的电子邮箱",
    contactSubject: "主题",
    contactMessage: "留言",
    contactSend: "发送留言",
    contactSending: "发送中…",
    contactSent: "谢谢——您的留言已发送。我们会阅读每一条留言，并在需要时回复。",
    contactSendFailed: "留言发送失败，请重试。",
    bodyLoading: "正在加载完整新闻…",
    fullStoryFrom: "完整新闻来自 {source}",
    bodyUnavailable:
      "无法从 {source} 加载这篇新闻的全文。上面的摘要是出版商自己的通讯稿文本——您可以在来源处阅读完整新闻。",
    moreFromSource: "更多来自 {source} 的新闻",
    moreOnTopic: "更多关于此话题的新闻",
    photoCredit: "图片：{source}",
    seoTitle: "站点地图与 robots.txt",
    seoIntro:
      "搜索引擎通过这两个文件发现并收录本门户。站点地图在每次请求时根据实时新闻库生成，新报道一到便会出现在其中。",
    seoSitemapLabel: "sitemap.xml",
    seoRobotsLabel: "robots.txt",
    seoCopy: "复制",
    seoCopied: "已复制",
    seoDownload: "下载",
    seoUrls: "站点地图共 {count} 个网址",
    pushTitle: "突发新闻，直接送达",
    pushBody: "开启通知，有重大新闻时我们会第一时间告诉你。提醒由我们的推送合作伙伴 Monetag 发送，随时一点即可关闭。",
    pushAllow: "开启通知",
    pushDismiss: "暂不",
    pushOn: "推送通知：已开启",
    pushOff: "推送通知：已关闭",
  },
};

export function timeAgo(iso: string, t: UiStrings): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 90) return t.justNow;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return fill(t.minAgo, { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fill(t.hrAgo, { n: hours });
  const days = Math.floor(hours / 24);
  return days === 1 ? t.dayAgo : fill(t.daysAgo, { n: days });
}
