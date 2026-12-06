import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  EXTRA_STRINGS,
  LANG_CODES,
  LANG_NAMES,
  RTL_LANGS,
  STRINGS,
  clockTime,
  containsBangla,
  fill,
  fullDateTime,
  isLangCode,
  liveUtcDateTime,
  localeOf,
  longDhakaDate,
  sourceLabel,
  stringsFor,
  timeAgo,
  type LangCode,
  type UiStrings,
} from "./i18n";
import { PAGE_DOCS, type PageKey } from "./pages";
import {
  SEO_VIEWS,
  SITE_ORIGIN,
  applyPageMeta,
  articleJsonLd,
  localUrl,
  removeJsonLd,
  setJsonLd,
  storyIdFromPath,
  storyUrlFor,
  type UrlParams,
} from "./seo";
import { ReactionIcon } from "./ReactionIcons";
import wordmarkColor from "./assets/wordmark-color.png";
import developerPhoto from "./assets/developer-photo.jpg";
import ownerPhoto from "./assets/owner-photo.jpg";
import bbcLogo from "./assets/source-logos/bbc.png";
import bbcBanglaLogo from "./assets/source-logos/bbc-bangla.png";
import alJazeeraLogo from "./assets/source-logos/al-jazeera.png";
import nytLogo from "./assets/source-logos/new-york-times.png";
import prothomAloLogo from "./assets/source-logos/prothom-alo.png";
import dailyStarLogo from "./assets/source-logos/daily-star.svg";
import dhakaTribuneLogo from "./assets/source-logos/dhaka-tribune.png";

// Form field props, one { name } per request field — what the
// actionFields build macro used to generate from the actions' request
// schemas. The forms are controlled (value/onChange live here), so the
// name attribute is the only prop the spread ever carried.
const FIELDS = {
  submitContactMessage: {
    name: { name: "name" },
    email: { name: "email" },
    subject: { name: "subject" },
    message: { name: "message" },
  },
  subscribeNewsletter: {
    email: { name: "email" },
  },
  searchArticles: {
    query: { name: "query" },
  },
} as const;

type Article = ApiResponse<typeof api, "listArticles">["articles"][number];

type SectionKey =
  | "front"
  | "world"
  | "bangladesh"
  | "opinion"
  | "business"
  | "technology"
  | "sports"
  | "entertainment"
  | "health"
  | "science"
  | "bangla";
type TabKey = SectionKey | "live" | "saved" | "history" | "photos" | "archive";

/* ------------------------- deep links (SEO URLs) ------------------------ */

// The portal's URLs are real and shareable: ?section= opens a section,
// a clean path (/about, /faq, …) opens a trust page, ?q= a search,
// ?story= one story, and ?lang= any of the ten languages. The old
// ?page=<key> form still opens the same trust page (backwards
// compatibility — the address bar is rewritten to the clean path on
// load by the sync effect, via seo.ts localUrl), so links already
// shared or submitted in the sitemap never break. The same
// parameters are what the canonical URLs, hreflang alternates and
// the sitemap advertise (see seo.ts), and the address bar is kept in
// sync as the reader moves.
const INITIAL_PARAMS = (() => {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
})();

const TAB_KEYS: readonly string[] = [
  "front",
  "live",
  "world",
  "bangladesh",
  "opinion",
  "business",
  "technology",
  "sports",
  "entertainment",
  "health",
  "science",
  "bangla",
  "photos",
  "archive",
  "saved",
  "history",
];

const PAGE_KEYS: readonly string[] = [
  "about",
  "faq",
  "privacy",
  "contact",
  "terms",
  "disclaimer",
  "cookies",
  "sitemap",
];

function initialTab(): TabKey {
  const section = INITIAL_PARAMS.get("section");
  return section && TAB_KEYS.includes(section) ? (section as TabKey) : "front";
}

function initialPage(): PageKey | null {
  // Clean path first: /about, /faq, … — then the legacy ?page= form,
  // which still opens the same page (the address-bar sync effect
  // rewrites it to the clean path on load).
  try {
    const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
    if (path && PAGE_KEYS.includes(path)) return path as PageKey;
  } catch {
    /* pathname unavailable in some embedded contexts */
  }
  const page = INITIAL_PARAMS.get("page");
  return page && PAGE_KEYS.includes(page) ? (page as PageKey) : null;
}

function initialStoryId(): number | null {
  // Headline deep link first: /news/<headline-slug>-<id> opens the
  // story directly (only the trailing id matters — the slug text is
  // cosmetic, so an old headline URL still resolves after a title
  // correction).
  try {
    const fromPath = storyIdFromPath(window.location.pathname);
    if (fromPath != null) return fromPath;
  } catch {
    /* pathname unavailable in some embedded contexts */
  }
  const raw = INITIAL_PARAMS.get("story");
  if (!raw) return null;
  // Original articles share legacy ?story=original-<id> links
  // (older sitemaps, article URLs) with the numeric offset id the
  // lists carry (real id + 1,000,000,000): both spellings resolve
  // to the same public id, so a shared original link opens the
  // right story instead of landing on nothing.
  if (raw.startsWith("original-")) {
    const id = Number(raw.slice("original-".length));
    return Number.isInteger(id) && id > 0
      ? id + 1_000_000_000
      : null;
  }
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const NAV: { key: TabKey }[] = [
  { key: "front" },
  { key: "live" },
  { key: "world" },
  { key: "bangladesh" },
  { key: "opinion" },
  { key: "business" },
  { key: "technology" },
  { key: "sports" },
  { key: "entertainment" },
  { key: "health" },
  { key: "science" },
  { key: "bangla" },
  { key: "photos" },
  { key: "archive" },
  { key: "saved" },
  { key: "history" },
];

/* ------------------------------ localization ------------------------------ */

// The active interface language, its string table, and a story-text
// resolver: a story renders in the reader's language when a translation
// exists for it. ENGLISH is the one strict edition: a story whose own
// language differs from English and whose English translation has not
// arrived yet is hidden everywhere — no placeholder, and never the
// original text in the wrong language — until its translation is
// complete, so English mode never shows Bangla. In EVERY other
// language the opposite rule applies: a story is NEVER hidden for
// lack of a translation. Until its translation arrives it shows in
// its original words (almost always English), and the on-demand
// translation pass keeps replacing those originals with real
// translations as they complete. `ready` reports whether a story may
// be shown in the chosen language, and every list on the page is
// gated on it; in English the resolver's fallback is empty text, so
// nothing of an untranslated story can render even by accident.
type ArticleText = {
  title: string;
  description: string;
  topic: string | null;
  author: string | null;
};
type SiteMode = "normal" | "maintenance" | "under_attack" | "freeze";

type UiValue = {
  lang: LangCode;
  t: UiStrings;
  text: (a: Article) => ArticleText;
  ready: (a: Article) => boolean;
  source: (name: string) => string;
  /** Active site mode from getSiteSettings (server-side, every
   *  visitor). "normal" until the settings call answers. */
  siteMode: SiteMode;
};

const UiContext = createContext<UiValue>({
  lang: "en",
  t: STRINGS.en,
  text: (a) => ({
    title: a.title,
    description: a.description,
    topic: a.topic,
    author: a.author,
  }),
  ready: () => true,
  source: (name) => name,
  siteMode: "normal",
});

function useUi(): UiValue {
  return useContext(UiContext);
}

/* ------------------------------ site modes -------------------------------- */

// Red public notices for the non-normal site modes. Maintenance
// replaces the whole public site (MaintenanceScreen below); under
// attack and freeze show a banner above the news, which stays readable.
function siteModeNotice(mode: SiteMode, lang: LangCode): {
  title: string;
  body: string;
} | null {
  if (mode === "under_attack") {
    return lang === "bn"
      ? {
          title: "আক্রমণের মুখে — Under Attack Mode",
          body: "সাইটটি এখন আক্রমণের মুখে আছে বলে সর্বোচ্চ সুরক্ষা চালু আছে। খবর পড়া যাবে, তবে মন্তব্য ও বার্তা পাঠাতে রোবট যাচাই লাগবে।",
        }
      : {
          title: "Under Attack Mode",
          body: "The site is under attack, so maximum protection is on. You can still read the news, but comments and messages need a robot check.",
        };
  }
  if (mode === "freeze") {
    return lang === "bn"
      ? {
          title: "সাইটটি থামানো আছে — Frozen / Paused",
          body: "সাইটের সব কার্যক্রম থামানো আছে। নতুন খবর আসছে না, মন্তব্য-প্রতিক্রিয়া ও সাইনআপ বন্ধ আছে — আগের খবরগুলোই দেখা যাচ্ছে।",
        }
      : {
          title: "Site Paused — Frozen",
          body: "All site activity is paused. No new news is coming in and comments, reactions and signups are off — you are seeing the frozen edition.",
        };
  }
  return null;
}

function SiteModeBanner({ mode, lang }: { mode: SiteMode; lang: LangCode }) {
  const notice = siteModeNotice(mode, lang);
  if (!notice) return null;
  return (
    <div
      className="bg-[#dd080c] px-4 py-2.5 text-center text-white"
      role="alert"
    >
      <p className="text-sm font-black">{notice.title}</p>
      <p className="mx-auto mt-0.5 max-w-3xl text-xs leading-relaxed opacity-95">
        {notice.body}
      </p>
    </div>
  );
}

// Maintenance mode: the ONLY thing a public visitor sees — a big red
// notice naming the mode, in English and Bangla. No headlines, no
// stories, no images, no footer. The admin panel (secret path) is a
// separate bundle and is unaffected.
function MaintenanceScreen() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* The site's own wordmark at the top, exactly as on the masthead
          (bundled image, so it shows even when settings cannot load). */}
      <header className="border-b border-[var(--line)] bg-white px-4 py-4 text-center dark:bg-[#faf9f6]">
        <img
          src={wordmarkColor}
          alt="The Bangladesh Times"
          className="mx-auto block h-auto w-full max-w-[320px] sm:max-w-[420px]"
        />
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <div className="w-full rounded-2xl border-2 border-[#dd080c] bg-[#fdecec] px-6 py-10 dark:bg-[#2e1416]">
          <p className="text-3xl font-black text-[#dd080c]">
            We&rsquo;ll be back soon
          </p>
          <p className="mt-2 text-base font-bold text-[#7a1d1f] dark:text-[#f3b8ba]">
            The Bangladesh Times is in Maintenance Mode
          </p>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-[var(--text)]">
            The site is temporarily down for maintenance. Please check back
            shortly — our latest news will be back with you soon.
          </p>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-[var(--text)]">
            সাইটটি এখন মেইনটেন্যান্স মোডে আছে। শীঘ্রই ফিরে আসছি — আমাদের
            সর্বশেষ খবর আবার পাওয়া যাবে।
          </p>
          <p className="mt-6 text-xs font-semibold text-[var(--dim)]">
            thebangladeshtimes.asf.run
          </p>
        </div>
      </main>
    </div>
  );
}

// The site's own bot/robot check, shown on the comment and contact
// forms ONLY while the site is in Under Attack Mode: a checkbox plus
// a small arithmetic question issued by the server (siteBotChallenge).
// The answer is verified server-side; a challenge is single-use.
function BotCheck({
  resetSignal,
  onChange,
}: {
  resetSignal: number;
  onChange: (
    v: { token: string; answer: string; ready: boolean } | null,
  ) => void;
}) {
  const [challenge, setChallenge] = useState<{
    token: string;
    question: string;
  } | null>(null);
  const [checked, setChecked] = useState(false);
  const [answer, setAnswer] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    let cancelled = false;
    setChallenge(null);
    setChecked(false);
    setAnswer("");
    setLoadError(null);
    onChangeRef.current(null);
    api
      .siteBotChallenge({})
      .then((c) => {
        if (!cancelled) setChallenge({ token: c.token, question: c.question });
      })
      .catch(() => {
        if (!cancelled)
          setLoadError("Could not load the robot check — please reload.");
      });
    return () => {
      cancelled = true;
    };
  }, [resetSignal]);
  useEffect(() => {
    if (!challenge) {
      onChangeRef.current(null);
      return;
    }
    onChangeRef.current({
      token: challenge.token,
      answer: answer.trim(),
      ready: checked && answer.trim() !== "",
    });
  }, [challenge, checked, answer]);
  return (
    <div className="rounded-xl border-2 border-[#dd080c] bg-[#fdecec] p-3 dark:bg-[#2e1416]">
      <p className="text-sm font-black text-[#dd080c]">
        🤖 I&rsquo;m not a robot — Under Attack Mode
      </p>
      {loadError ? (
        <p className="mt-1 text-sm font-semibold text-[#dd080c]">
          {loadError}
        </p>
      ) : !challenge ? (
        <p className="mt-1 text-sm text-[var(--dim)]">Loading check…</p>
      ) : (
        <>
          <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="h-4 w-4"
            />
            I&rsquo;m not a robot
          </label>
          <p className="mt-2 text-sm font-semibold text-[var(--text)]">
            {challenge.question}
          </p>
          <input
            type="text"
            inputMode="numeric"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Your answer"
            aria-label="Robot check answer"
            className="mt-1 w-32 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </>
      )}
    </div>
  );
}

function sectionLabel(t: UiStrings, section: string): string {
  return (t.sections as Record<string, string>)[section] ?? section;
}

const PREVIEW_ORDER: SectionKey[] = [
  "world",
  "bangladesh",
  "opinion",
  "business",
  "technology",
  "sports",
  "entertainment",
  "bangla",
];

/* ------------------------------- formatting ------------------------------- */

// "YYYY-MM-DD" for a Dhaka calendar day (today by default) — the Archive's
// date values. en-CA formats as YYYY-MM-DD.
function dhakaDateString(offsetDays = 0): string {
  const when = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(when);
}

/* --------------------------------- pieces --------------------------------- */

function StoryImage({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // No-upscale guard: once the file's true size is known, a photo that is
  // narrower than its frame is shown at its own width, centred, instead
  // of being stretched across the frame and going soft. Wide-enough
  // photos fill their frame exactly as before.
  const [cap, setCap] = useState<number | null>(null);
  // The component instance is reused when the story it shows changes
  // (the reader moving between stories, lists re-rendering): a photo
  // that failed — or a width cap measured for a smaller photo — must
  // not follow the next story, or its picture would be hidden or
  // shrunk by the previous one's state.
  const [prevSrc, setPrevSrc] = useState(src);
  if (src !== prevSrc) {
    setPrevSrc(src);
    setFailed(false);
    setCap(null);
  }
  if (!src || failed) return null;
  const guard = (img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth > 0) {
      if (img.naturalWidth < img.clientWidth) setCap(img.naturalWidth);
    }
  };
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      ref={guard}
      onLoad={(e) => guard(e.currentTarget)}
      onError={() => setFailed(true)}
      style={
        cap !== null ? { maxWidth: `${cap}px`, marginInline: "auto" } : undefined
      }
      className={`bg-[var(--space-surface-alt)] ${className ?? ""}`}
    />
  );
}

function BookmarkButton({
  article,
  onToggle,
}: {
  article: Article;
  onToggle: (article: Article) => void;
}) {
  const { t } = useUi();
  // A short "Saved" confirmation after a tap. The filled icon itself
  // flips instantly through the mutation's optimistic update (see the
  // bookmark mutation below); this label is only the extra feedback.
  const [justSaved, setJustSaved] = useState(false);
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    setJustSaved(false);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [article.id]);
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {justSaved ? (
        <span
          className="text-xs font-semibold text-[var(--accent)]"
          role="status"
          aria-live="polite"
        >
          {t.savedLabel}
        </span>
      ) : null}
      <button
        type="button"
        aria-label={article.bookmarked ? t.removeSaved : t.saveStory}
        aria-pressed={article.bookmarked}
        title={article.bookmarked ? t.savedLabel : t.saveForLater}
        onClick={(e) => {
          e.stopPropagation();
          if (!article.bookmarked) {
            setJustSaved(true);
            if (timerRef.current != null) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => setJustSaved(false), 1800);
          } else {
            setJustSaved(false);
          }
          onToggle(article);
        }}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--dim)] transition-all hover:bg-[var(--space-surface-alt)] hover:text-[var(--accent)] active:scale-90"
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill={article.bookmarked ? "var(--accent)" : "none"}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      </button>
    </span>
  );
}

function ShareButton({ article }: { article: Article }) {
  const { t, text, lang } = useUi();
  const [feedback, setFeedback] = useState<string | null>(null);
  const sharingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  // The shared link is always OUR headline deep link for this story
  // (https://thebangladeshtimes.asf.run/news/<headline-slug>-<id>),
  // never the publisher's original URL and never the legacy ?story=
  // form: opening it lands on this story in our own reader, with
  // home, sections and "More to read" intact. The slug comes from
  // the story's ORIGINAL headline, never a translation.
  const link = storyUrlFor(article.slug ?? null, article.title, article.id, lang);

  const showFeedback = (message: string) => {
    setFeedback(message);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback(null), 2500);
  };

  // The button instance is reused when the story it shows changes:
  // stale feedback (or a pending timer) must not follow the next story.
  useEffect(() => {
    setFeedback(null);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [article.id]);

  const copyLink = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(link);
      return true;
    } catch {
      // Clipboard API unavailable (older browsers, non-secure
      // contexts): fall back to a temporary textarea + execCommand.
      try {
        const ta = document.createElement("textarea");
        ta.value = link;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const share = async () => {
    // Guard against double-taps opening two share sheets / copies.
    if (sharingRef.current) return;
    sharingRef.current = true;
    try {
      const title = text(article).title;
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({ title, text: title, url: link });
        } catch (err) {
          // Dismissing the sheet is not an error — only fall back
          // to copying when the share itself actually failed.
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (await copyLink()) showFeedback(t.linkCopied);
        }
        return;
      }
      if (await copyLink()) showFeedback(t.linkCopied);
    } finally {
      sharingRef.current = false;
    }
  };

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {feedback ? (
        <span
          className="text-xs font-semibold text-[var(--accent)]"
          role="status"
          aria-live="polite"
        >
          {feedback}
        </span>
      ) : null}
      <button
        type="button"
        aria-label={`${t.shareStory}: ${text(article).title}`}
        title={t.shareStory}
        onClick={(e) => {
          e.stopPropagation();
          void share();
        }}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--dim)] transition-all hover:bg-[var(--space-surface-alt)] hover:text-[var(--accent)] active:scale-90"
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.59 13.51l6.83 3.98" />
          <path d="M15.41 6.51l-6.82 3.98" />
        </svg>
      </button>
    </span>
  );
}

/* ------------------------- comments & reactions ------------------------- */

// Guest comments and the four story reactions (Like, Love, Care,
// Angry). There is no login: a commenter types a name and an email
// once, the browser saves both in localStorage, and from then on the
// form never asks for them again — it just shows "Commenting as
// <name>" with a small Change option, and the reader only types the
// comment. The email is only for identifying/remembering the
// commenter; it is never shown anywhere, only the name is. A comment
// whose stored email matches the owner's address is flagged verified
// server-side and shows the owner's photo plus a blue checkmark.
// Reactions are deduped per browser by a localStorage client id, and
// the server enforces the same rule, so counts come from the database
// and survive reloads.

type ReactionKind = "like" | "love" | "care" | "angry";

const REACTION_META: { kind: ReactionKind; tone: "green" | "red" }[] = [
  { kind: "like", tone: "green" },
  { kind: "love", tone: "red" },
  { kind: "care", tone: "green" },
  { kind: "angry", tone: "red" },
];

// Eases a displayed count toward its new value instead of snapping,
// so reaction totals glide when someone reacts. Reduced-motion
// readers get the new value immediately.
function useAnimatedCount(value: number): number {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  useEffect(() => {
    const from = prevRef.current;
    if (from === value) {
      setDisplay(value);
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 500;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return display;
}

const COMMENT_TEXT = {
  en: {
    reactionsTitle: "How does this story make you feel?",
    like: "Like",
    love: "Love",
    care: "Care",
    angry: "Angry",
    viewBreakdown: "See who reacted how",
    totalReactions: "{count} reactions",
    noReactions: "No reactions yet.",
    reactionsAnonymous: "Reactions are anonymous — only counts are shown.",
    mostReacted: "is the most popular reaction",
    reactFailed: "That reaction could not be saved — please try again.",
    commentsTitle: "Comments",
    noComments: "No comments yet — be the first to share your thoughts.",
    newest: "Newest",
    oldest: "Oldest",
    yourName: "Your name",
    yourEmail: "Your email",
    optionalLabel: "optional",
    emailNote: "Your email is optional and only used to remember you — it is never shown.",
    writeComment: "Write a comment…",
    post: "Post comment",
    posting: "Posting…",
    reply: "Reply",
    replyingTo: "Replying to {name}",
    cancel: "Cancel",
    delete: "Delete",
    deleteConfirm: "Delete this comment?",
    deleteFailed: "That comment could not be deleted.",
    postFailed: "Your comment could not be posted. Please try again.",
    commentingAs: "Commenting as {name}",
    changeIdentity: "Change",
    verified: "Verified",
  },
  bn: {
    reactionsTitle: "এই খবরটি আপনার কেমন লাগল?",
    like: "লাইক",
    love: "লাভ",
    care: "কেয়ার",
    angry: "অ্যাংরি",
    viewBreakdown: "কে কী রিঅ্যাক্ট দিয়েছে দেখুন",
    totalReactions: "{count}টি রিঅ্যাকশন",
    noReactions: "এখনো কোনো রিঅ্যাকশন নেই।",
    reactionsAnonymous: "রিঅ্যাকশন বেনামে দেওয়া হয় — শুধু সংখ্যা দেখানো হয়।",
    mostReacted: "সবচেয়ে বেশি পাওয়া রিঅ্যাকশন",
    reactFailed: "রিঅ্যাকশনটি সংরক্ষণ করা যায়নি — আবার চেষ্টা করুন।",
    commentsTitle: "মন্তব্য",
    noComments: "এখনো কোনো মন্তব্য নেই — প্রথম মন্তব্যটি আপনিই করুন।",
    newest: "নতুন আগে",
    oldest: "পুরনো আগে",
    yourName: "আপনার নাম",
    yourEmail: "আপনার ইমেইল",
    optionalLabel: "ঐচ্ছিক",
    emailNote: "ইমেইল ঐচ্ছিক, শুধু আপনাকে মনে রাখার জন্য — এটি কখনো দেখানো হয় না।",
    writeComment: "মন্তব্য লিখুন…",
    post: "মন্তব্য করুন",
    posting: "পোস্ট হচ্ছে…",
    reply: "উত্তর",
    replyingTo: "{name}-কে উত্তর দিচ্ছেন",
    cancel: "বাতিল",
    delete: "মুছুন",
    deleteConfirm: "এই মন্তব্যটি মুছে ফেলবেন?",
    deleteFailed: "মন্তব্যটি মোছা যায়নি।",
    postFailed: "মন্তব্যটি পোস্ট করা যায়নি। আবার চেষ্টা করুন।",
    commentingAs: "{name} হিসেবে মন্তব্য করছেন",
    changeIdentity: "বদলান",
    verified: "যাচাইকৃত",
  },
} as const;

type CommentStrings = { [K in keyof (typeof COMMENT_TEXT)["en"]]: string };

function getClientId(): string {
  try {
    const saved = localStorage.getItem("tbt-client-id");
    if (saved && /^[A-Za-z0-9_-]{8,128}$/.test(saved)) return saved;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("tbt-client-id", id);
    return id;
  } catch {
    return `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadCommenter(): { name: string; email: string } {
  try {
    const raw = localStorage.getItem("tbt-commenter");
    if (!raw) return { name: "", email: "" };
    const parsed = JSON.parse(raw) as { name?: unknown; email?: unknown };
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
    };
  } catch {
    return { name: "", email: "" };
  }
}

function saveCommenter(name: string, email: string): void {
  try {
    localStorage.setItem("tbt-commenter", JSON.stringify({ name, email }));
  } catch {
    /* private mode: the name lasts for this visit only */
  }
}

function loadMyCommentIds(): Set<number> {
  try {
    const raw = localStorage.getItem("tbt-my-comment-ids");
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : []);
  } catch {
    return new Set();
  }
}

function addMyCommentId(id: number): void {
  try {
    const ids = loadMyCommentIds();
    ids.add(id);
    localStorage.setItem(
      "tbt-my-comment-ids",
      JSON.stringify([...ids].slice(-200)),
    );
  } catch {
    /* private mode: ownership is forgotten on reload */
  }
}

type Engagement = ApiResponse<typeof api, "getStoryEngagement">;
type EngagementComment = Engagement["comments"][number];
type ReactionCounts = Engagement["storyReactions"];

function ReactionBreakdownRow({
  kind,
  tone,
  label,
  count,
  total,
}: {
  kind: ReactionKind;
  tone: "green" | "red";
  label: string;
  count: number;
  total: number;
}) {
  const animated = useAnimatedCount(count);
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  const barClass =
    tone === "green"
      ? "bg-gradient-to-r from-[#095220] to-[#2f9e5f]"
      : "bg-gradient-to-r from-[#dd080c] to-[#f43a40]";
  const chipClass =
    tone === "green"
      ? "bg-[#e6f2ea] dark:bg-[#14301f]"
      : "bg-[var(--accent-soft)]";
  return (
    <li>
      <div className="flex items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${chipClass}`}
        >
          <ReactionIcon kind={kind} className="h-5 w-5" />
        </span>
        <span className="w-14 shrink-0 text-sm font-semibold text-[var(--text)]">
          {label}
        </span>
        <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--border)]/50">
          <span
            className={`reaction-bar-fill block h-full rounded-full ${barClass}`}
            style={{ width: `${pct}%`, minWidth: count > 0 ? 6 : 0 }}
          />
        </span>
        <span className="w-10 shrink-0 text-right text-sm font-bold tabular-nums text-[var(--text)]">
          {animated}
        </span>
        <span className="w-9 shrink-0 text-right text-xs tabular-nums text-[var(--dim)]">
          {pct}%
        </span>
      </div>
    </li>
  );
}

function ReactionRow({
  counts,
  myReaction,
  onReact,
  small,
  strings,
  actionError,
  disabled,
}: {
  counts: ReactionCounts;
  myReaction: ReactionKind | null;
  onReact: (kind: ReactionKind) => void;
  small?: boolean;
  strings: CommentStrings;
  actionError?: string | null;
  /** Freeze mode: reactions are shown read-only, taps do nothing. */
  disabled?: boolean;
}) {
  // Reaction breakdown chart: tapping the total opens a polished
  // panel with the real per-type counts from the database (never
  // invented), each with its share bar. Reactions are anonymous — no
  // names are stored for them, so the panel shows counts only.
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const total = REACTION_META.reduce((sum, { kind }) => sum + counts[kind], 0);
  const animatedTotal = useAnimatedCount(total);
  const sorted = [...REACTION_META].sort(
    (a, b) => counts[b.kind] - counts[a.kind],
  );
  const top = total > 0 ? sorted[0] : null;
  const shownIcons = REACTION_META.filter(({ kind }) => counts[kind] > 0).slice(
    0,
    3,
  );
  return (
    <div>
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2"
        role="group"
        aria-label={strings.reactionsTitle}
      >
        {REACTION_META.map(({ kind, tone }) => {
          const active = myReaction === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={active}
              aria-label={`${strings[kind]} (${counts[kind]})`}
              disabled={disabled}
              onClick={() => onReact(kind)}
              className={`group inline-flex min-h-11 items-center gap-1.5 bg-transparent p-1 transition-transform duration-200 ease-out hover:scale-110 active:scale-90 disabled:opacity-50 disabled:hover:scale-100 ${
                active ? "scale-110" : ""
              }`}
            >
              <span
                className={`inline-flex flex-col items-center ${
                  active ? "reaction-pop" : ""
                }`}
              >
                <ReactionIcon
                  kind={kind}
                  className={`${
                    small ? "h-6 w-6" : "h-7 w-7"
                  } drop-shadow-[0_1px_1px_rgba(0,0,0,0.15)] transition-transform duration-200 group-hover:scale-110`}
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 h-1.5 w-1.5 rounded-full transition-opacity duration-200 ${
                    active
                      ? tone === "green"
                        ? "bg-[#095220] opacity-100"
                        : "bg-[#dd080c] opacity-100"
                      : "opacity-0"
                  }`}
                />
              </span>
              <span
                className={`text-sm font-bold tabular-nums transition-colors ${
                  active
                    ? tone === "green"
                      ? "text-[#095220] dark:text-[#2f9e5f]"
                      : "text-[#dd080c] dark:text-[#f43a40]"
                    : "text-[var(--dim)]"
                }`}
              >
                {counts[kind]}
              </span>
              <span className="sr-only">{strings[kind]}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-expanded={breakdownOpen}
          onClick={() => setBreakdownOpen((v) => !v)}
          className="ml-auto inline-flex min-h-11 items-center gap-2 bg-transparent px-1 text-xs font-semibold text-[var(--dim)] transition-colors hover:text-[var(--text)]"
        >
          <span className="flex items-center" aria-hidden="true">
            {shownIcons.length > 0 ? (
              shownIcons.map(({ kind }, i) => (
                <span
                  key={kind}
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--surface)] shadow-[0_0_0_1px_var(--border)]"
                  style={{ marginLeft: i === 0 ? 0 : -6, zIndex: 3 - i }}
                >
                  <ReactionIcon kind={kind} className="h-3.5 w-3.5" />
                </span>
              ))
            ) : (
              <span className="text-[var(--dim)]">—</span>
            )}
          </span>
          {fill(strings.totalReactions, { count: animatedTotal })}
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`reaction-chevron ${breakdownOpen ? "open" : ""}`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {actionError ? (
        <p className="mt-1 text-xs font-semibold text-red-700" role="alert">
          {actionError}
        </p>
      ) : null}
      <div
        className={`reaction-panel ${breakdownOpen ? "open" : ""}`}
        aria-hidden={!breakdownOpen}
      >
        <div className="reaction-panel-inner">
          <div className="reaction-panel-card rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.09)] sm:p-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--dim)]">
                {strings.viewBreakdown}
              </p>
              <p className="text-sm font-bold tabular-nums text-[var(--text)]">
                {fill(strings.totalReactions, { count: animatedTotal })}
              </p>
            </div>
            {total === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-[var(--border)] px-4 py-5 text-center">
                <p className="flex items-center justify-center gap-2 opacity-50">
                  {REACTION_META.map(({ kind }) => (
                    <ReactionIcon key={kind} kind={kind} className="h-6 w-6" />
                  ))}
                </p>
                <p className="mt-2 text-sm text-[var(--dim)]">
                  {strings.noReactions}
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3.5">
                {sorted.map(({ kind, tone }) => (
                  <ReactionBreakdownRow
                    key={kind}
                    kind={kind}
                    tone={tone}
                    label={strings[kind]}
                    count={counts[kind]}
                    total={total}
                  />
                ))}
              </ul>
            )}
            {total > 0 && top ? (
              <p className="mt-4 flex items-center gap-2 text-xs text-[var(--dim)]">
                <ReactionIcon kind={top.kind} className="h-4 w-4" />
                <span>
                  {strings[top.kind]} — {strings.mostReacted}
                </span>
              </p>
            ) : null}
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">
              {strings.reactionsAnonymous}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CommentForm({
  articleId,
  parentId,
  replyToName,
  strings,
  onPosted,
  onCancel,
}: {
  articleId: number;
  parentId?: number;
  replyToName?: string;
  strings: CommentStrings;
  onPosted: () => void;
  onCancel?: () => void;
}) {
  const clientId = useMemo(getClientId, []);
  const [saved] = useState(loadCommenter);
  const [name, setName] = useState(saved.name);
  const [email, setEmail] = useState(saved.email);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Site modes: in Freeze mode no comments are accepted at all; in
  // Under Attack Mode a comment needs the site's own robot check.
  const { siteMode } = useUi();
  const [bot, setBot] = useState<{
    token: string;
    answer: string;
    ready: boolean;
  } | null>(null);
  const [botReset, setBotReset] = useState(0);
  const frozen = siteMode === "freeze";
  const underAttack = siteMode === "under_attack";
  // Identity persistence: name + email are typed ONCE and saved in
  // localStorage. While a name is saved, the form never asks for it
  // again — it just shows "Commenting as <name>" with a small Change
  // option, and the reader only types the comment.
  const [editingIdentity, setEditingIdentity] = useState(!saved.name);
  const queryClient = useQueryClient();
  const post = useMutation({
    mutationFn: () =>
      api.postComment({
        articleId,
        parentId,
        authorName: name.trim(),
        authorEmail: email.trim(),
        body: body.trim(),
        clientId,
        botChallengeToken: bot?.token,
        botChallengeAnswer: bot?.answer,
      }),
    onSuccess: (data) => {
      saveCommenter(name.trim(), email.trim());
      addMyCommentId(data.comment.id);
      setBody("");
      setError(null);
      setEditingIdentity(false);
      void queryClient.invalidateQueries({
        queryKey: ["story-engagement", articleId],
      });
      onPosted();
    },
    onError: (err) => {
      // A failed challenge is single-use: fetch a fresh one.
      setBotReset((v) => v + 1);
      setError(err instanceof Error ? err.message : strings.postFailed);
    },
  });
  if (frozen) {
    return (
      <div
        className="rounded-2xl border-2 border-[#dd080c] bg-[#fdecec] p-4 text-sm font-bold text-[#dd080c] dark:bg-[#2e1416]"
        role="alert"
      >
        Comments are paused — the site is frozen right now. / মন্তব্য
        বন্ধ আছে — সাইটটি এখন থামানো আছে।
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !body.trim()) return;
        if (underAttack && !bot?.ready) {
          setError("Please complete the robot check first.");
          return;
        }
        setError(null);
        post.mutate();
      }}
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_6px_20px_rgba(0,0,0,0.06)]"
    >
      {replyToName ? (
        <p className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--accent-2)]">
          <span>{fill(strings.replyingTo, { name: replyToName })}</span>
          {onCancel ? (
            <button type="button" onClick={onCancel} className="underline">
              {strings.cancel}
            </button>
          ) : null}
        </p>
      ) : null}
      {saved.name && !editingIdentity ? (
        <p className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
          <span>
            {fill(strings.commentingAs, {
              name: name.trim() || saved.name,
            })}
          </span>
          <button
            type="button"
            onClick={() => setEditingIdentity(true)}
            className="shrink-0 text-xs font-bold uppercase tracking-wider text-[var(--accent-2)] underline"
          >
            {strings.changeIdentity}
          </button>
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="sr-only">{strings.yourName}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={strings.yourName}
              maxLength={50}
              required
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
            />
          </label>
          <label className="block">
            <span className="sr-only">{strings.yourEmail}</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`${strings.yourEmail} (${strings.optionalLabel})`}
              maxLength={254}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
            />
          </label>
        </div>
      )}
      <label className="mt-2 block">
        <span className="sr-only">{strings.writeComment}</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={strings.writeComment}
          maxLength={1000}
          rows={3}
          required
          className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
        />
      </label>
      <p className="mt-1 text-[11px] text-[var(--dim)]">{strings.emailNote}</p>
      {underAttack ? (
        <div className="mt-3">
          <BotCheck resetSignal={botReset} onChange={setBot} />
        </div>
      ) : null}
      {error ? (
        <p className="mt-2 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--dim)]">
          {body.length}/1000
        </span>
        <button
          type="submit"
          disabled={post.isPending || !name.trim() || !body.trim()}
          className="min-h-10 rounded-full bg-[var(--accent-2)] px-6 text-xs font-bold uppercase tracking-wider text-white shadow-[0_4px_12px_rgba(9,82,32,0.30)] transition hover:brightness-110 disabled:opacity-40"
        >
          {post.isPending ? strings.posting : strings.post}
        </button>
      </div>
    </form>
  );
}

function CommentNode({
  comment,
  articleId,
  clientId,
  strings,
  replyingTo,
  onReply,
  onPosted,
  depth,
}: {
  comment: EngagementComment;
  articleId: number;
  clientId: string;
  strings: CommentStrings;
  replyingTo: number | null;
  onReply: (id: number | null) => void;
  onPosted: () => void;
  depth: number;
}) {
  const queryClient = useQueryClient();
  const { t, siteMode } = useUi();
  const react = useMutation({
    mutationFn: (kind: ReactionKind) =>
      api.setCommentReaction({
        commentId: comment.id,
        reaction: kind,
        clientId,
      }),
    onMutate: async (kind) => {
      await queryClient.cancelQueries({
        queryKey: ["story-engagement", articleId],
      });
      const prev = queryClient.getQueryData<Engagement>([
        "story-engagement",
        articleId,
      ]);
      if (prev) {
        const comments = prev.comments.map((c) => {
          if (c.id !== comment.id) return c;
          const counts = { ...c.reactions };
          const old = c.myReaction;
          if (old) counts[old] = Math.max(0, counts[old] - 1);
          if (old !== kind) counts[kind] += 1;
          return {
            ...c,
            reactions: counts,
            myReaction: old === kind ? null : kind,
          };
        });
        queryClient.setQueryData<Engagement>(["story-engagement", articleId], {
          ...prev,
          comments,
        });
      }
      return { prev };
    },
    onError: (_err, _kind, context) => {
      if (context?.prev) {
        queryClient.setQueryData(
          ["story-engagement", articleId],
          context.prev,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: ["story-engagement", articleId],
      });
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      api.deleteComment({ commentId: comment.id, clientId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["story-engagement", articleId],
      });
    },
    onError: () => {
      window.alert(strings.deleteFailed);
    },
  });
  const isMine = loadMyCommentIds().has(comment.id);
  return (
    <article className={depth > 0 ? "rounded-r-2xl border-l-2 border-[var(--accent-2)] bg-[var(--surface)]/60 p-3" : "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.04)]"}>
      <div className="flex items-start gap-2.5">
        {comment.isVerified ? (
          <img
            src={ownerPhoto}
            alt=""
            className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-[var(--surface)] shadow"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-white ring-2 ring-[var(--surface)] shadow"
          >
            {(comment.authorName.trim()[0] ?? "?").toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-bold text-[var(--text)]">
              {comment.authorName}
            </span>
            {comment.isVerified ? (
              <img
                src="/verified-badge.png"
                alt=""
                title={strings.verified}
                aria-label={strings.verified}
                className="h-4 w-4 shrink-0 self-center"
              />
            ) : null}
            <span className="text-xs text-[var(--dim)]">
              {timeAgo(comment.createdAt, t)}
            </span>
          </p>
          {comment.replyToName ? (
            <p className="mt-0.5 text-xs italic text-[var(--dim)]">
              {fill(strings.replyingTo, { name: comment.replyToName })}
            </p>
          ) : null}
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text)]">
            {comment.body}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <ReactionRow
              counts={comment.reactions}
              myReaction={comment.myReaction}
              small
              strings={strings}
              disabled={siteMode === "freeze"}
              onReact={(kind) => react.mutate(kind)}
            />
            <button
              type="button"
              onClick={() =>
                onReply(replyingTo === comment.id ? null : comment.id)
              }
              className="rounded-full px-2 py-1 text-xs font-bold uppercase tracking-wider text-[var(--accent-2)] transition hover:bg-[var(--accent-soft)]"
            >
              {strings.reply}
            </button>
            {isMine ? (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(strings.deleteConfirm)) {
                    remove.mutate();
                  }
                }}
                className="text-xs font-bold uppercase tracking-wider text-[var(--dim)] disabled:opacity-40"
              >
                {strings.delete}
              </button>
            ) : null}
          </div>
          {replyingTo === comment.id ? (
            <div className="mt-3">
              <CommentForm
                articleId={articleId}
                parentId={comment.id}
                replyToName={comment.authorName}
                strings={strings}
                onPosted={() => {
                  onReply(null);
                  onPosted();
                }}
                onCancel={() => onReply(null)}
              />
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CommentsSection({ articleId }: { articleId: number }) {
  const { lang, siteMode } = useUi();
  const frozen = siteMode === "freeze";
  const strings: CommentStrings =
    COMMENT_TEXT[lang === "bn" ? "bn" : "en"];
  const clientId = useMemo(getClientId, []);
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [replyingTo, setReplyingTo] = useState<number | null>(null);
  // The engagement query is keyed by story, so opening another story
  // (including from a shared ?story= link) loads that story's own
  // comments and reactions, never the previous story's.
  const engagement = useQuery({
    queryKey: ["story-engagement", articleId],
    queryFn: () => api.getStoryEngagement({ articleId, clientId }),
    staleTime: 30 * 1000,
    retry: false,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: ["story-engagement", articleId],
    });
  };
  // Optimistic reactions: tapping shows the reaction as selected and
  // bumps the count immediately, even before the server answers. If
  // the request fails, the previous counts come back and a note is
  // shown — the tap is never silently swallowed.
  const storyReact = useMutation({
    mutationFn: (kind: ReactionKind) =>
      api.setStoryReaction({ articleId, reaction: kind, clientId }),
    onMutate: async (kind) => {
      await queryClient.cancelQueries({
        queryKey: ["story-engagement", articleId],
      });
      const prev = queryClient.getQueryData<Engagement>([
        "story-engagement",
        articleId,
      ]);
      if (prev) {
        const counts = { ...prev.storyReactions };
        const old = prev.myStoryReaction;
        if (old) counts[old] = Math.max(0, counts[old] - 1);
        if (old !== kind) counts[kind] += 1;
        queryClient.setQueryData<Engagement>(["story-engagement", articleId], {
          ...prev,
          storyReactions: counts,
          myStoryReaction: old === kind ? null : kind,
        });
      }
      return { prev };
    },
    onError: (_err, _kind, context) => {
      if (context?.prev) {
        queryClient.setQueryData(
          ["story-engagement", articleId],
          context.prev,
        );
      }
    },
    onSettled: refresh,
  });
  const data = engagement.data;
  const comments = data?.comments ?? [];
  // Threading: top-level comments follow the chosen sort; replies
  // under each comment always run oldest-first, so a conversation
  // reads in order. "Replying to <name>" on each reply (and on the
  // reply form) makes clear who answered whom.
  const byParent = useMemo(() => {
    const map = new Map<number | null, EngagementComment[]>();
    for (const c of comments) {
      const list = map.get(c.parentId) ?? [];
      list.push(c);
      map.set(c.parentId, list);
    }
    return map;
  }, [comments]);
  const topLevel = useMemo(() => {
    const list = [...(byParent.get(null) ?? [])];
    list.sort((a, b) =>
      sort === "newest"
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt),
    );
    return list;
  }, [byParent, sort]);
  const renderTree = (list: EngagementComment[], depth: number): ReactNode =>
    list.map((c) => (
      <div key={c.id} className={depth === 0 ? "" : "mt-4"}>
        <CommentNode
          comment={c}
          articleId={articleId}
          clientId={clientId}
          strings={strings}
          replyingTo={replyingTo}
          onReply={setReplyingTo}
          onPosted={refresh}
          depth={depth}
        />
        {(byParent.get(c.id) ?? []).length > 0 ? (
          <div className="ml-3 mt-1 sm:ml-6">
            {renderTree(
              [...(byParent.get(c.id) ?? [])].sort((a, b) =>
                a.createdAt.localeCompare(b.createdAt),
              ),
              depth + 1,
            )}
          </div>
        ) : null}
      </div>
    ));

  return (
    <section className="mt-10 border-t-2 border-[var(--text)] pt-4" aria-label={strings.commentsTitle}>
      <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--text)]">
        {strings.reactionsTitle}
      </h2>
      <div className="mt-3">
        {data ? (
          <ReactionRow
            counts={data.storyReactions}
            myReaction={data.myStoryReaction}
            strings={strings}
            actionError={storyReact.isError ? strings.reactFailed : null}
            disabled={frozen}
            onReact={(kind) => storyReact.mutate(kind)}
          />
        ) : (
          <p className="text-sm text-[var(--dim)]" role="status">
            …
          </p>
        )}
      </div>

      <h2 className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-[var(--text)]">
        {strings.commentsTitle}
        {data ? ` (${data.totalComments})` : ""}
      </h2>
      {data && data.totalComments > 0 ? (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-pressed={sort === "newest"}
            onClick={() => setSort("newest")}
            className={`min-h-8 border px-3 text-xs font-semibold ${
              sort === "newest"
                ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                : "border-[var(--border)] text-[var(--text)]"
            }`}
          >
            {strings.newest}
          </button>
          <button
            type="button"
            aria-pressed={sort === "oldest"}
            onClick={() => setSort("oldest")}
            className={`min-h-8 border px-3 text-xs font-semibold ${
              sort === "oldest"
                ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                : "border-[var(--border)] text-[var(--text)]"
            }`}
          >
            {strings.oldest}
          </button>
        </div>
      ) : null}
      <div className="mt-3">
        <CommentForm
          articleId={articleId}
          strings={strings}
          onPosted={refresh}
        />
      </div>
      <div className="mt-2 space-y-4">
        {engagement.isPending ? (
          <p className="py-4 text-sm text-[var(--dim)]" role="status">
            …
          </p>
        ) : topLevel.length === 0 ? (
          <p className="py-4 text-sm text-[var(--dim)]">
            {strings.noComments}
          </p>
        ) : (
          renderTree(topLevel, 0)
        )}
      </div>
    </section>
  );
}

function ThemeToggle() {
  const { t } = useUi();
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" &&
    document.documentElement.dataset.theme === "dark"
      ? "dark"
      : "light",
  );

  useEffect(() => {
    // No saved choice yet: reflect the OS preference in the icon.
    if (!document.documentElement.dataset.theme) {
      setTheme(
        window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light",
      );
    }
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("news-portal-theme", next);
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? t.switchToLight : t.switchToDark}
      className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 pl-1 pr-3 text-xs font-semibold text-[var(--text)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:border-[var(--accent-2)] hover:text-[var(--accent-2)]"
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
        {theme === "dark" ? (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="M4.93 4.93l1.41 1.41" />
            <path d="M17.66 17.66l1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="M6.34 17.66l-1.41 1.41" />
            <path d="M19.07 4.93l-1.41 1.41" />
          </svg>
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />
          </svg>
        )}
      </span>
      {theme === "dark" ? t.light : t.dark}
    </button>
  );
}

function LanguageMenu({
  lang,
  onChange,
}: {
  lang: LangCode;
  onChange: (lang: LangCode) => void;
}) {
  const { t } = useUi();
  return (
    <span className="relative inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:border-[var(--accent-2)]">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none absolute left-2.5 text-[var(--accent-2)]">
        <circle cx="12" cy="12" r="10" />
        <path d="M2 12h20" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
      <label htmlFor="language-select" className="sr-only">
        {t.language}
      </label>
      <select
        id="language-select"
        value={lang}
        onChange={(e) => {
          if (isLangCode(e.target.value)) onChange(e.target.value);
        }}
        className="min-h-8 max-w-36 cursor-pointer appearance-none rounded-full bg-transparent py-1 pl-8 pr-7 text-xs font-semibold text-[var(--text)]"
      >
        {LANG_CODES.map((code) => (
          <option key={code} value={code}>
            {LANG_NAMES[code]}
          </option>
        ))}
      </select>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none absolute right-2.5 text-[var(--dim)]">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

// Supporter toast (SupportKori): a small pill at the top of the page
// that names the newest real supporter — "<name> just supported The
// Bangladesh Times" — for a few seconds, then goes away on its own.
// Name only: never the amount, never the email. The names come from
// the public listRecentSupporters action, which reads the supporters
// table that the verified SupportKori webhook fills; with no real
// supporters yet the list is empty and nothing renders. One supporter
// is shown per poll cycle (60s), newest unshown first, so several
// recent supporters cycle quietly instead of stacking. The sentence
// is intentionally plain English — the toast's content is the
// supporter's own name, and adding an interface string would need
// all ten languages. Fixed positioning, pointer events only on the
// pill itself, so it never blocks reading or covers headlines.
function SupporterToast() {
  const [current, setCurrent] = useState<{
    name: string;
    supportedAt: string;
  } | null>(null);
  const shownKeys = useRef(new Set<string>());
  const hideTimer = useRef<number | null>(null);

  const recent = useQuery({
    queryKey: ["recent-supporters"],
    queryFn: () =>
      (
        api as unknown as {
          listRecentSupporters: (args: Record<string, never>) => Promise<{
            supporters: { name: string; supportedAt: string }[];
          }>;
        }
      ).listRecentSupporters({}),
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
    retry: false,
  });

  useEffect(() => {
    const list = recent.data?.supporters ?? [];
    if (list.length === 0 || current) return;
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const next = list.find((s) => {
      const key = `${s.name}|${s.supportedAt}`;
      return (
        !shownKeys.current.has(key) &&
        Date.parse(s.supportedAt) >= cutoff
      );
    });
    if (!next) return;
    shownKeys.current.add(`${next.name}|${next.supportedAt}`);
    setCurrent(next);
  }, [recent.data, current]);

  useEffect(() => {
    if (!current) return;
    hideTimer.current = window.setTimeout(() => setCurrent(null), 8000);
    return () => {
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
      }
    };
  }, [current]);

  if (!current) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-[#095220] py-2 pl-3 pr-2 text-sm font-medium text-white shadow-[0_8px_24px_-8px_rgba(0,0,0,0.45)]">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className="shrink-0 text-[#ff5a5a]"
        >
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
        <span className="min-w-0 truncate">
          <span className="font-bold">{current.name}</span> just supported
          The Bangladesh Times
        </span>
        <button
          type="button"
          onClick={() => setCurrent(null)}
          aria-label="Dismiss"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function BreakingBanner({
  items,
  onOpen,
}: {
  items: Article[];
  onOpen: (a: Article) => void;
}) {
  const { t, text } = useUi();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const count = items.length;
  // Rotate calmly: one headline at a time, a new one every 10 seconds,
  // cycling through up to 10 stories and then back to the first. The
  // outgoing headline fades/slides out before the next one eases in —
  // never a hard cut.
  useEffect(() => {
    setIndex(0);
    setLeaving(false);
  }, [count]);
  useEffect(() => {
    if (count <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let inner: number | undefined;
    const id = window.setInterval(() => {
      setLeaving(true);
      inner = window.setTimeout(() => {
        setIndex((i) => (i + 1) % count);
        setLeaving(false);
      }, 320);
    }, 10000);
    return () => {
      window.clearInterval(id);
      if (inner !== undefined) window.clearTimeout(inner);
    };
  }, [count]);
  const safeIndex = count > 0 ? index % count : 0;
  const article = items[safeIndex] ?? items[0];
  if (!article) return null;
  return (
    <div className="relative overflow-hidden bg-[var(--accent)] pt-safe text-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.12),0_10px_24px_-12px_rgba(160,0,0,0.55)]" role="region" aria-label={t.breaking}>
      <div className="mx-auto flex w-full max-w-6xl items-stretch px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="flex min-w-0 flex-1 items-center gap-3.5 py-3 text-left"
          aria-label={`${t.breaking}: ${text(article).title}`}
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[3px] bg-white px-2.5 py-1 text-xs font-black uppercase tracking-[0.16em] text-[var(--accent)] shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
            <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            {t.breaking}
          </span>
          <span
            key={article.id}
            className={`font-news min-w-0 flex-1 truncate text-base font-bold leading-snug [text-shadow:0_1px_2px_rgba(0,0,0,0.2)] transition-all duration-300 ease-out sm:text-lg ${leaving ? "breaking-out" : "breaking-in"}`}
          >
            {text(article).title}
          </span>
          <span className="hidden shrink-0 text-xs font-medium tabular-nums opacity-85 sm:inline">
            {timeAgo(article.publishedAt, t)}
          </span>
        </button>
        {count > 1 ? (
          <div className="ml-2 hidden shrink-0 items-center gap-2 sm:flex" aria-hidden="true">
            <span className="text-[11px] font-semibold tabular-nums tracking-wide opacity-90">
              {safeIndex + 1} / {count}
            </span>
            <span className="flex items-center gap-1">
              {items.map((item, i) => (
                <span
                  key={item.id}
                  className={`h-1 rounded-full transition-all duration-500 ${i === safeIndex ? "w-4 bg-white" : "w-1 bg-white/45"}`}
                />
              ))}
            </span>
          </div>
        ) : null}
      </div>
      {/* 10-second progress line — fills smoothly, then the next headline arrives */}
      {count > 1 ? (
        <span key={`progress-${safeIndex}-${article.id}`} className="breaking-progress" aria-hidden="true" />
      ) : null}
    </div>
  );
}

// "05:06" (24h, Asia/Dhaka) → "5:06 AM" for the prayer strip.
function to12h(hhmm: string): string {
  const [hRaw = "0", m = "00"] = hhmm.split(":");
  const h = Number(hRaw);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
}

const PRAYER_KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;

function PrayerStrip() {
  const { t, lang } = useUi();
  const extra = EXTRA_STRINGS[lang];
  const prayers = useQuery({
    queryKey: ["prayer-times"],
    queryFn: () => api.getPrayerTimes({}),
    staleTime: 60 * 60 * 1000,
  });
  const cities = prayers.data?.cities ?? [];
  if (cities.length === 0) return null;
  // Every city is shown twice, compactly: its own Dhaka-time row and,
  // directly beneath it, the same five times converted to UTC — each
  // row carrying a small zone label so the two can never be confused.
  // On phones each row is a single no-wrap line; from sm up the cities
  // sit side by side on one centered band.
  const zoneRow = (
    zoneLabel: string,
    times: { fajr: string; dhuhr: string; asr: string; maghrib: string; isha: string },
    muted: boolean,
  ) => (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-[3px] sm:flex-nowrap">
      <span
        className={`inline-block w-[4.7rem] shrink-0 rounded-full border px-1.5 py-px text-center text-[8.5px] font-bold uppercase tracking-[0.08em] ${
          muted
            ? "border-[var(--border)]/70 text-[var(--dim)]/80"
            : "border-[var(--accent-2)]/50 text-[var(--accent-2)]"
        }`}
      >
        {zoneLabel}
      </span>
      {PRAYER_KEYS.map((key) => (
        <span key={key} className="shrink-0 whitespace-nowrap">
          <span className="opacity-80">{t.prayers[key]}</span>{" "}
          <span
            className={`font-semibold tabular-nums ${muted ? "text-[var(--dim)]" : "text-[var(--text)]"}`}
          >
            {to12h(times[key])}
          </span>
        </span>
      ))}
    </span>
  );
  return (
    <div
      className="mt-5 border-t border-[var(--border)] pt-4"
      aria-label={t.prayerAria}
    >
      <div className="flex flex-col items-stretch gap-y-[5px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-5 sm:gap-y-1">
        <span className="hidden text-[9px] font-bold uppercase tracking-[0.22em] text-[var(--dim)]/90 sm:inline">
          {t.prayerTimes}
        </span>
        {cities.map((c) => (
          <div
            key={c.city}
            className="flex flex-col gap-y-[3px] text-[11px] leading-none text-[var(--dim)]"
          >
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-[3px] sm:flex-nowrap sm:overflow-x-auto sm:whitespace-nowrap">
              <span className="shrink-0 font-semibold tracking-wide text-[var(--text)]">
                {c.city}
              </span>
              <span aria-hidden="true" className="shrink-0 text-[var(--border)]">·</span>
              {zoneRow(extra.dhakaTime, c, false)}
            </p>
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-[3px] sm:flex-nowrap sm:overflow-x-auto sm:whitespace-nowrap">
              <span aria-hidden="true" className="shrink-0 font-semibold tracking-wide text-transparent">
                {c.city}
              </span>
              <span aria-hidden="true" className="shrink-0 text-transparent">·</span>
              {zoneRow(extra.utcTime, c.utc, true)}
            </p>
          </div>
        ))}
        {prayers.data?.hijriDate ? (
          <span className="hidden items-center gap-2 text-[10px] tabular-nums text-[var(--dim)]/90 md:inline-flex">
            <span aria-hidden="true" className="h-3 w-px bg-[var(--border)]" />
            {prayers.data.hijriDate} AH
          </span>
        ) : null}
      </div>
    </div>
  );
}

function MarketsTicker() {
  const { t, lang } = useUi();
  const extra = EXTRA_STRINGS[lang];
  const markets = useQuery({
    queryKey: ["markets"],
    queryFn: () => api.getMarkets({}),
    staleTime: 15 * 60 * 1000,
  });
  const data = markets.data;
  if (!data) return null;
  // No figure arrived from any source: the bar simply does not render.
  if (
    data.usdBdt == null &&
    data.goldUsdPerOz == null &&
    data.dsexLevel == null
  ) {
    return null;
  }

  const items: { label: string; value: string; changePct?: number | null }[] = [];
  if (data.usdBdt != null) {
    items.push({
      label: "USD / BDT",
      // The taka sign (U+09F3) sits in the Bangla block, so outside
      // the Bangla edition the rate prints with a Latin "BDT" prefix —
      // English mode carries no Bangla characters at all.
      value: `${lang === "bn" ? "৳" : "BDT "}${data.usdBdt.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    });
  }
  if (data.goldUsdPerOz != null) {
    items.push({
      label: t.gold,
      value: `$${data.goldUsdPerOz.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} / oz`,
    });
  }
  if (data.dsexLevel != null) {
    items.push({
      label: "DSEX · Dhaka",
      value: data.dsexLevel.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      changePct: data.dsexChangePct,
    });
  }
  if (items.length === 0) return null;
  // Freshness rides along in the crawl: how current these figures are,
  // as a short Dhaka clock time.
  items.push({
    label: fill(extra.marketsAsOf, { time: clockTime(data.asOf, lang) }),
    value: "",
  });

  const renderItem = (
    item: (typeof items)[number],
    key: string,
    hidden: boolean,
  ) => (
    <span
      key={key}
      className="flex items-center gap-2 whitespace-nowrap text-sm"
      aria-hidden={hidden || undefined}
    >
      <span className="font-bold uppercase tracking-wider text-[var(--dim)]">
        {item.label}
      </span>
      <span className="font-news font-bold text-[var(--text)]">{item.value}</span>
      {item.changePct != null ? (
        <span
          className="font-semibold"
          style={{
            color:
              item.changePct >= 0 ? "var(--up)" : "var(--accent)",
          }}
        >
          {item.changePct >= 0 ? "▲" : "▼"}{" "}
          {Math.abs(item.changePct).toFixed(2)}%
        </span>
      ) : null}
    </span>
  );

  // Four copies: two identical halves so the -50% crawl loops seamlessly
  // even when only a few figures are available.
  const copies = [0, 1, 2, 3];
  return (
    <div
      className="overflow-hidden border-b border-[var(--border)] bg-[var(--space-surface-alt)]"
      aria-label={t.marketsAria}
    >
      <div className="ticker-track flex w-max items-center gap-10 py-1.5 pl-4">
        {copies.map((copy) =>
          items.map((item, i) =>
            renderItem(item, `${copy}-${i}`, copy > 0),
          ),
        )}
      </div>
    </div>
  );
}

function Meta({ article, light }: { article: Article; light?: boolean }) {
  const { t, text, source } = useUi();
  const shown = text(article);
  return (
    <p
      className={`text-xs tracking-wide ${light ? "text-[var(--dim)]" : "text-[var(--dim)]"}`}
    >
      <span className="font-semibold text-[var(--accent)]">{source(article.source)}</span>
      {"  ·  "}
      {timeAgo(article.publishedAt, t)}
      {shown.topic ? `  ·  ${shown.topic}` : ""}
    </p>
  );
}

function Kicker({ article }: { article: Article }) {
  const { t } = useUi();
  return (
    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
      {sectionLabel(t, article.section)}
    </p>
  );
}

/* ---------------------------- category filter ----------------------------- */

function FilterBar({
  sources,
  topics,
  source,
  topic,
  onSource,
  onTopic,
}: {
  sources: { name: string; count: number }[];
  topics: { name: string; label: string; count: number }[];
  source: string | null;
  topic: string | null;
  onSource: (value: string | null) => void;
  onTopic: (value: string | null) => void;
}) {
  const { t, source: localizeSource } = useUi();
  if (sources.length <= 1 && topics.length === 0) return null;
  const chip = (active: boolean) =>
    `min-h-9 border px-3 text-sm ${
      active
        ? "border-[var(--accent)] bg-[var(--accent)] font-bold text-white"
        : "border-[var(--border)] bg-[var(--surface)] font-medium text-[var(--text)]"
    }`;
  return (
    <div
      className="mt-4 border border-[var(--border)] bg-[var(--surface)] px-3 py-3"
      aria-label={t.filterAria}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--dim)]">
          {t.publisher}
        </span>
        <button
          type="button"
          onClick={() => onSource(null)}
          aria-pressed={source === null}
          className={chip(source === null)}
        >
          {t.all}
        </button>
        {sources.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => onSource(source === s.name ? null : s.name)}
            aria-pressed={source === s.name}
            className={chip(source === s.name)}
          >
            {localizeSource(s.name)}
            <span className="ml-1.5 text-xs opacity-75">{s.count}</span>
          </button>
        ))}
      </div>
      {topics.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <label
            htmlFor="topic-filter"
            className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--dim)]"
          >
            {t.topic}
          </label>
          <select
            id="topic-filter"
            value={topic ?? ""}
            onChange={(e) => onTopic(e.target.value ? e.target.value : null)}
            className="min-h-9 border border-[var(--border)] bg-[var(--surface)] px-2 text-sm text-[var(--text)]"
          >
            <option value="">{t.allTopics}</option>
            {topics.map((t) => (
              <option key={t.name} value={t.name}>
                {t.label} ({t.count})
              </option>
            ))}
          </select>
          {source || topic ? (
            <button
              type="button"
              onClick={() => {
                onSource(null);
                onTopic(null);
              }}
              className="min-h-9 px-2 text-sm font-semibold text-[var(--accent)]"
            >
              {t.clearFilters}
            </button>
          ) : null}
        </div>
      ) : source ? (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => onSource(null)}
            className="min-h-9 px-2 text-sm font-semibold text-[var(--accent)]"
          >
            {t.clearFilters}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ newsletter -------------------------------- */

/* ------------------------- trust pages (footer) ------------------------- */

// The About / Privacy / Contact / Terms / Disclaimer / Cookie pages,
// opened from the footer. Body copy lives in pages.ts (English and
// Bangla in full; other languages read the English body under their
// localized title, the same fallback the compact string tables use).
function pageTitle(extra: (typeof EXTRA_STRINGS)["en"], page: PageKey): string {
  switch (page) {
    case "about":
      return extra.pageAbout;
    case "faq":
      return extra.pageFaq;
    case "privacy":
      return extra.pagePrivacy;
    case "contact":
      return extra.pageContact;
    case "terms":
      return extra.pageTerms;
    case "disclaimer":
      return extra.pageDisclaimer;
    case "cookies":
      return extra.pageCookies;
    case "sitemap":
      return extra.pageSitemap;
  }
}

function ContactForm() {
  const { lang, siteMode } = useUi();
  const extra = EXTRA_STRINGS[lang];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  // Site modes: Freeze blocks messages; Under Attack needs the
  // site's own robot check.
  const frozen = siteMode === "freeze";
  const underAttack = siteMode === "under_attack";
  const [bot, setBot] = useState<{
    token: string;
    answer: string;
    ready: boolean;
  } | null>(null);
  const [botReset, setBotReset] = useState(0);
  const [botError, setBotError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: async () =>
      api.submitContactMessage({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
        botChallengeToken: bot?.token,
        botChallengeAnswer: bot?.answer,
      }),
    onSuccess: () => {
      setSent(true);
    },
    // A send that does not go through shows no message; the form
    // simply stays as the reader left it. A failed robot check gets a
    // fresh challenge (single-use).
    onError: () => {
      setBotReset((v) => v + 1);
      setBotError(
        "Please complete the robot check before sending — the site is in Under Attack Mode.",
      );
    },
  });

  if (frozen) {
    return (
      <div
        className="mt-6 rounded-xl border-2 border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-bold text-[#dd080c] dark:bg-[#2e1416]"
        role="alert"
      >
        Messages are paused — the site is frozen right now. / বার্তা বন্ধ
        আছে — সাইটটি এখন থামানো আছে।
      </div>
    );
  }

  if (sent) {
    return (
      <p
        className="mt-6 border border-[var(--accent-2)]/50 bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)]"
        role="status"
      >
        {extra.contactSent}
      </p>
    );
  }

  const inputClass =
    "min-h-11 w-full border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--text)] placeholder:text-[var(--dim)]";
  const labelClass =
    "text-xs font-bold uppercase tracking-[0.14em] text-[var(--dim)]";

  return (
    <form
      className="mt-6 flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (underAttack && !bot?.ready) {
          setBotError("Please complete the robot check first.");
          return;
        }
        setBotError(null);
        send.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contact-name" className={labelClass}>
            {extra.contactName}
          </label>
          <input
            id="contact-name"
            type="text"
            autoComplete="name"
            {...FIELDS.submitContactMessage.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contact-email" className={labelClass}>
            {extra.contactEmail}
          </label>
          <input
            id="contact-email"
            type="email"
            autoComplete="email"
            {...FIELDS.submitContactMessage.email}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-subject" className={labelClass}>
          {extra.contactSubject}
        </label>
        <input
          id="contact-subject"
          type="text"
          {...FIELDS.submitContactMessage.subject}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className={inputClass}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-message" className={labelClass}>
          {extra.contactMessage}
        </label>
        <textarea
          id="contact-message"
          rows={6}
          {...FIELDS.submitContactMessage.message}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base leading-relaxed text-[var(--text)] placeholder:text-[var(--dim)]"
        />
      </div>
      {underAttack ? (
        <BotCheck resetSignal={botReset} onChange={setBot} />
      ) : null}
      {botError ? (
        <p className="text-sm font-semibold text-[#dd080c]" role="alert">
          {botError}
        </p>
      ) : null}
      <div>
        <button
          type="submit"
          disabled={send.isPending}
          className="min-h-11 rounded-full bg-[var(--accent-2)] px-6 text-sm font-bold uppercase tracking-wider text-white shadow-[0_1px_3px_rgba(0,0,0,0.18)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {send.isPending ? extra.contactSending : extra.contactSend}
        </button>
      </div>
    </form>
  );
}

function InfoPage({
  page,
  onBack,
}: {
  page: PageKey;
  onBack: () => void;
}) {
  const { lang } = useUi();
  const extra = EXTRA_STRINGS[lang];
  const doc = (lang === "bn" ? PAGE_DOCS.bn : PAGE_DOCS.en)[page];
  return (
    <article className="mx-auto max-w-3xl pt-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-2)] hover:underline"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        {extra.backToFront}
      </button>
      <h2 className="font-news mt-4 text-3xl font-black leading-tight sm:text-4xl">
        {pageTitle(extra, page)}
      </h2>
      <div
        aria-hidden="true"
        className="mt-3 flex h-[3px] max-w-40 overflow-hidden rounded-full"
      >
        <span className="flex-1 bg-[var(--accent-2)]" />
        <span className="flex-[2] bg-[var(--accent)]" />
        <span className="flex-1 bg-[var(--accent-2)]" />
      </div>
      {doc.updated ? (
        <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
          {doc.updated}
        </p>
      ) : null}
      {doc.sections.map((section) => (
        <section key={section.heading} className="mt-7">
          <h3 className="font-news text-xl font-bold">{section.heading}</h3>
          {section.paragraphs.map((paragraph, i) => (
            <p
              key={i}
              className="mt-2.5 text-[15px] leading-relaxed text-[var(--text)]/90"
            >
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      {page === "sitemap" ? <SitemapLinks /> : null}
      {page === "contact" ? <ContactForm /> : null}
    </article>
  );
}

// The human-readable sitemap page: the same link lists the prerender
// endpoint emits as raw HTML, so readers and crawlers can follow
// every part of the portal from /sitemap.
function SitemapLinks() {
  const { lang } = useUi();
  const bn = lang === "bn";
  const sections: [string, string, string][] = [
    ["Front page", "প্রথম পাতা", "/"],
    ["Live Blog", "লাইভ ব্লগ", "/?section=live"],
    ["World", "বিশ্ব", "/?section=world"],
    ["Bangladesh", "বাংলাদেশ", "/?section=bangladesh"],
    ["Opinion", "মতামত", "/?section=opinion"],
    ["Business", "ব্যবসা", "/?section=business"],
    ["Technology", "প্রযুক্তি", "/?section=technology"],
    ["Sports", "খেলাধুলা", "/?section=sports"],
    ["Entertainment", "বিনোদন", "/?section=entertainment"],
    ["Health", "স্বাস্থ্য", "/?section=health"],
    ["Science", "বিজ্ঞান", "/?section=science"],
    ["Bangla", "বাংলা", "/?section=bangla"],
    ["Photo of the Day", "দিনের ছবি", "/?section=photos"],
    ["Archive", "আর্কাইভ", "/?section=archive"],
  ];
  const trust: [string, string, string][] = [
    ["About", "আমাদের সম্পর্কে", "/about"],
    ["FAQ", "প্রায়শই জিজ্ঞাসিত প্রশ্ন", "/faq"],
    ["Privacy Policy", "গোপনীয়তা নীতি", "/privacy"],
    ["Terms of Use", "ব্যবহারের শর্তাবলি", "/terms"],
    ["Disclaimer", "দায়মুক্তি", "/disclaimer"],
    ["Cookie Policy", "কুকি নীতি", "/cookies"],
    ["Contact", "যোগাযোগ", "/contact"],
  ];
  const files: [string, string, string][] = [
    ["Sitemap index", "Sitemap index", "/sitemap.xml"],
    ["Sitemap — newest stories", "Sitemap — newest stories", "/sitemap-news.xml"],
    ["Sitemap — all stories", "Sitemap — all stories", "/sitemap-stories.xml"],
    ["Sitemap — pages", "Sitemap — pages", "/sitemap-pages.xml"],
    ["robots.txt", "robots.txt", "/robots.txt"],
    ["llms.txt", "llms.txt", "/llms.txt"],
  ];
  const group = (
    heading: string,
    links: [string, string, string][],
  ) => (
    <section className="mt-7">
      <h3 className="font-news text-xl font-bold">{heading}</h3>
      <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed">
        {links.map(([label, labelBn, href]) => (
          <li key={href}>
            <a
              href={href}
              className="font-semibold text-[var(--accent-2)] hover:underline"
            >
              {bn ? labelBn ?? label : label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <>
      {group(bn ? "সংবাদ বিভাগ" : "News sections", sections)}
      {group(bn ? "এই সাইট সম্পর্কে" : "About this site", trust)}
      {group(
        bn ? "মেশিনের পড়ার মতো ফাইল" : "Machine-readable files",
        files,
      )}
    </>
  );
}

function NewsletterSignup() {
  const { t, lang, siteMode } = useUi();
  const frozen = siteMode === "freeze";
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [subscribedEmail, setSubscribedEmail] = useState<string | null>(null);
  // An address the reader entered that turned out to be on the list
  // already (subscribed in an earlier session): the Unsubscribe control
  // stays visible for exactly that address, next to the form.
  const [alreadyEmail, setAlreadyEmail] = useState<string | null>(null);
  // The reader's briefing topics: the site's real sections. Empty
  // means every topic — the original behaviour.
  const [topics, setTopics] = useState<string[]>([]);
  const [topicsNotice, setTopicsNotice] = useState<string | null>(null);
  const topicLabel =
    lang === "bn" ? "কোন বিষয়ের খবর চান?" : "Which topics do you want?";
  const topicHint =
    lang === "bn"
      ? "টিক দিন — শুধু সেই বিষয়ের খবরই আপনার ব্রিফিংয়ে যাবে। কিছু না বাছলে সব বিষয় যাবে।"
      : "Tick the topics you want in your briefing. Leave all blank for every topic.";
  const topicSave = lang === "bn" ? "বিষয় সংরক্ষণ করুন" : "Save topics";
  const topicSaving = lang === "bn" ? "সংরক্ষণ হচ্ছে…" : "Saving…";
  const topicSaved =
    lang === "bn"
      ? "আপনার বিষয়গুলো সংরক্ষণ করা হয়েছে।"
      : "Your topics are saved.";
  const activeEmail = subscribedEmail ?? alreadyEmail;

  const toggleTopic = (topic: string) =>
    setTopics((prev) =>
      prev.includes(topic)
        ? prev.filter((x) => x !== topic)
        : [...prev, topic],
    );

  const saveTopics = useMutation({
    mutationFn: async () => {
      if (!activeEmail) throw new Error("no email");
      return api.updateNewsletterTopics({ email: activeEmail, topics });
    },
    onSuccess: (data) => {
      setTopics(data.topics);
      setTopicsNotice(topicSaved);
    },
    // A save that does not go through shows no message.
    onError: () => undefined,
  });

  const status = useQuery({
    queryKey: ["newsletter-status"],
    queryFn: () => api.getNewsletterStatus({}),
  });

  // C2 (Batch C): the public sendMorningBriefing mutation was
  // removed with the button — see the note where the button was.
  // The action is now cron-only over HTTP (api/actions.ts) and
  // admin-only from the panel; the client must never call it.
  const subscribe = useMutation({
    mutationFn: async (value: string) =>
      api.subscribeNewsletter({ email: value, topics }),
    onSuccess: (data, value) => {
      if (data.alreadySubscribed) {
        // Already on the list from an earlier session: keep the form,
        // show the "already on list" note, and keep an Unsubscribe
        // control visible for this address. Load their stored topics
        // so the picker shows what they already chose.
        setAlreadyEmail(value.trim().toLowerCase());
        setNotice(t.nlAlreadyOnList);
        setTopics(data.topics);
        api
          .getNewsletterPreferences({ email: value })
          .then((prefs) => setTopics(prefs.topics))
          .catch(() => undefined);
      } else {
        setAlreadyEmail(null);
        setSubscribedEmail(value.trim().toLowerCase());
        setNotice(t.nlWelcome);
      }
      queryClient.invalidateQueries({ queryKey: ["newsletter-status"] });
    },
    // A signup that does not go through shows no message.
    onError: () => undefined,
  });

  const unsubscribe = useMutation({
    mutationFn: async (value: string) =>
      api.unsubscribeNewsletter({ email: value }),
    onSuccess: (data) => {
      if (data.removed) {
        setSubscribedEmail(null);
        setAlreadyEmail(null);
        setEmail("");
        setNotice(t.nlRemoved);
      } else {
        setNotice(t.nlNotOnList);
      }
      queryClient.invalidateQueries({ queryKey: ["newsletter-status"] });
    },
    // A list change that does not go through shows no message.
    onError: () => undefined,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!value) {
      setNotice(t.nlEnterEmail);
      return;
    }
    subscribe.mutate(value);
  };

  // Freeze mode: no newsletter signups while the site is paused.
  if (frozen) {
    return (
      <section
        className="mt-10 rounded-2xl border-2 border-[#dd080c] bg-[#fdecec] p-5 dark:bg-[#2e1416]"
        aria-label={t.nlKicker}
      >
        <h2 className="font-news text-2xl font-black text-[#dd080c]">
          The Morning Briefing
        </h2>
        <p className="mt-1 text-sm font-bold text-[#dd080c]">
          Signups are paused — the site is frozen right now. / সাইনআপ বন্ধ
          আছে — সাইটটি এখন থামানো আছে।
        </p>
      </section>
    );
  }

  return (
    <section
      className="mt-10 border-2 border-[var(--text)] bg-[var(--surface)] p-5"
      aria-label={t.nlKicker}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-news text-2xl font-black">The Morning Briefing</h2>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--dim)]">
          {t.nlKicker}
        </p>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">
        {t.nlIntro}
      </p>
      {status.data ? (
        <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
          {fill(
            status.data.subscriberCount === 1 ? t.nlCountOne : t.nlCountMany,
            { count: status.data.subscriberCount },
          )}
          {" · "}
          {status.data.lastBriefingAt
            ? fill(t.nlLastSent, {
                when: timeAgo(status.data.lastBriefingAt, t),
                count: status.data.lastBriefingRecipients,
              })
            : t.nlNoneSent}
        </p>
      ) : null}
      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--dim)]">
          {topicLabel}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          {topicHint}
        </p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={topicLabel}>
          {(
            [
              "world",
              "bangladesh",
              "opinion",
              "business",
              "technology",
              "sports",
              "entertainment",
              "health",
              "science",
              "bangla",
            ] as const
          ).map((topic) => {
            const selected = topics.includes(topic);
            return (
              <button
                key={topic}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  toggleTopic(topic);
                  setTopicsNotice(null);
                }}
                className={
                  selected
                    ? "min-h-9 rounded-full bg-[var(--text)] px-3 text-sm font-semibold text-[var(--bg)]"
                    : "min-h-9 rounded-full border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]"
                }
              >
                {t.sections[topic]}
              </button>
            );
          })}
        </div>
        {topics.length === 0 ? (
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
            {t.allTopics}
          </p>
        ) : null}
        {activeEmail ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => saveTopics.mutate()}
              disabled={saveTopics.isPending}
              className="min-h-9 border border-[var(--text)] px-3 text-sm font-semibold disabled:opacity-50"
            >
              {saveTopics.isPending ? topicSaving : topicSave}
            </button>
            {topicsNotice ? (
              <p className="text-sm font-semibold text-[var(--text)]" role="status">
                {topicsNotice}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {subscribedEmail ? (
        <div className="mt-4">
          {notice ? (
            <p className="text-sm font-semibold text-[var(--text)]" role="status">
              {notice}
            </p>
          ) : null}
          <p className="mt-1 text-sm text-[var(--dim)]">
            {t.nlSignedUpAs}{" "}
            <span className="font-semibold text-[var(--text)]">
              {subscribedEmail}
            </span>
          </p>
          <button
            type="button"
            onClick={() => unsubscribe.mutate(subscribedEmail)}
            disabled={unsubscribe.isPending}
            className="mt-2 min-h-9 border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
          >
            {unsubscribe.isPending ? t.nlRemoving : t.nlUnsubscribe}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4" noValidate>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="newsletter-email" className="sr-only">
              {t.nlEmailLabel}
            </label>
            <input
              id="newsletter-email"
              type="email"
              autoComplete="email"
              {...FIELDS.subscribeNewsletter.email}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-11 flex-1 border border-[var(--border)] bg-[var(--bg)] px-3 text-base text-[var(--text)] placeholder:text-[var(--dim)]"
            />
            <button
              type="submit"
              disabled={subscribe.isPending}
              className="min-h-11 bg-[var(--text)] px-5 text-sm font-bold uppercase tracking-wider text-[var(--bg)] disabled:opacity-50"
            >
              {subscribe.isPending ? t.nlJoining : t.nlJoin}
            </button>
          </div>
          {notice ? (
            <p className="mt-2 text-sm font-semibold text-[var(--text)]" role="status">
              {notice}
            </p>
          ) : null}
          {alreadyEmail ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-sm text-[var(--dim)]">
                {t.nlSignedUpAs}{" "}
                <span className="font-semibold text-[var(--text)]">
                  {alreadyEmail}
                </span>
              </p>
              <button
                type="button"
                onClick={() => unsubscribe.mutate(alreadyEmail)}
                disabled={unsubscribe.isPending}
                className="min-h-9 border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
              >
                {unsubscribe.isPending ? t.nlRemoving : t.nlUnsubscribe}
              </button>
            </div>
          ) : null}
        </form>
      )}
      {/* C2 (Batch C): the public "Send today's briefing now"
          button is gone. Any visitor could press it and trigger the
          mass briefing email — eating the day's one send (the
          already_sent guard) before the 07:00 schedule ran, or
          firing it at an odd hour. The daily send now runs only
          from the scheduled cron (Vercel cron + Muse space cron),
          and a manual send lives in the admin panel, which requires
          an admin session. The server also refuses this action over
          plain HTTP unless the request carries the cron secret
          (api/actions.ts). */}
      {/* The day's prayer times ride with the briefing now — moved
          down here from the strip that used to sit at the very top of
          the page. Renders nothing until the times load. */}
      <PrayerStrip />
    </section>
  );
}

/* ------------------------------- story rows -------------------------------- */

function HeadlineRow({
  article,
  onOpen,
  onToggle,
}: {
  article: Article;
  onOpen: (a: Article) => void;
  onToggle: (a: Article) => void;
}) {
  const { text } = useUi();
  return (
    <div className="flex items-start gap-2 border-b border-[var(--border)] py-3 last:border-b-0">
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="min-w-0 flex-1 text-left"
      >
        <h3 className="font-news text-[17px] font-bold leading-snug text-[var(--text)]">
          {text(article).title}
        </h3>
        <div className="mt-1">
          <Meta article={article} />
        </div>
      </button>
      <div className="flex shrink-0 items-start">
        <ShareButton article={article} />
        <BookmarkButton article={article} onToggle={onToggle} />
      </div>
    </div>
  );
}

function StoryCard({
  article,
  onOpen,
  onToggle,
}: {
  article: Article;
  onOpen: (a: Article) => void;
  onToggle: (a: Article) => void;
}) {
  const { text } = useUi();
  const shown = text(article);
  return (
    <article className="flex flex-col border-b border-[var(--border)] pb-5">
      <button type="button" onClick={() => onOpen(article)} className="text-left">
        <StoryImage
          src={article.imageUrl}
          alt=""
          className="mb-3 aspect-[16/10] w-full object-cover"
        />
        <Kicker article={article} />
        <h3 className="font-news mt-1 text-xl font-bold leading-tight text-[var(--text)]">
          {shown.title}
        </h3>
        {shown.description ? (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--dim)]">
            {shown.description}
          </p>
        ) : null}
      </button>
      <div className="mt-2 flex items-center justify-between">
        <Meta article={article} />
        <div className="flex items-center">
          <ShareButton article={article} />
          <BookmarkButton article={article} onToggle={onToggle} />
        </div>
      </div>
    </article>
  );
}

function ThumbRow({
  article,
  onOpen,
  onToggle,
}: {
  article: Article;
  onOpen: (a: Article) => void;
  onToggle: (a: Article) => void;
}) {
  const { text } = useUi();
  const shown = text(article);
  return (
    <div className="flex gap-3 border-b border-[var(--border)] py-4 last:border-b-0">
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="flex min-w-0 flex-1 gap-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <h3 className="font-news text-lg font-bold leading-snug text-[var(--text)]">
            {shown.title}
          </h3>
          {shown.description ? (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">
              {shown.description}
            </p>
          ) : null}
          <div className="mt-1.5">
            <Meta article={article} />
          </div>
        </div>
        <StoryImage
          src={article.imageUrl}
          alt=""
          className="h-20 w-28 shrink-0 object-cover sm:h-24 sm:w-36"
        />
      </button>
      <div className="flex shrink-0 flex-col items-center">
        <ShareButton article={article} />
        <BookmarkButton article={article} onToggle={onToggle} />
      </div>
    </div>
  );
}

/* ---------------------------------- reader --------------------------------- */

const READER_FONT_SIZES = [16, 18, 20, 22, 24];

/* --------------------------- sitemap & robots --------------------------- */

// The two files search engines read, shown inside the portal itself.
// Both are generated by server actions from the live story cache at
// the moment they are requested — the sitemap names the front page,
// every section and trust page with hreflang alternates for the ten
// languages, plus the newest stories with Google News data — so what
// is shown here is exactly what the domain's sitemap.xml and
// robots.txt serve. Copy and download buttons are provided so the
// files can be lifted onto the domain's host as-is.
function SeoFilesPage({ onBack }: { onBack: () => void }) {
  const { lang } = useUi();
  const extra = EXTRA_STRINGS[lang];
  const sitemap = useQuery({
    queryKey: ["seo-sitemap"],
    queryFn: () => api.getSitemap({}),
    staleTime: 60 * 1000,
    retry: false,
  });
  const robots = useQuery({
    queryKey: ["seo-robots"],
    queryFn: () => api.getRobotsTxt({}),
    staleTime: 60 * 1000,
    retry: false,
  });
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      /* clipboard unavailable — the text below stays selectable */
    }
  };
  const download = (filename: string, text: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const fileBlock = (
    key: string,
    label: string,
    filename: string,
    mime: string,
    text: string | undefined,
    pending: boolean,
    note?: string,
  ) => (
    <section key={key} className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-news text-xl font-bold" dir="ltr">
          {label}
        </h3>
        {text ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void copy(key, text)}
              className="min-h-9 border border-[var(--text)] px-3 text-xs font-bold uppercase tracking-wider text-[var(--text)]"
            >
              {copied === key ? extra.seoCopied : extra.seoCopy}
            </button>
            <button
              type="button"
              onClick={() => download(filename, text, mime)}
              className="min-h-9 border border-[var(--text)] px-3 text-xs font-bold uppercase tracking-wider text-[var(--text)]"
            >
              {extra.seoDownload}
            </button>
          </div>
        ) : null}
      </div>
      {note ? (
        <p className="mt-1 text-sm text-[var(--dim)]">{note}</p>
      ) : null}
      {text ? (
        <pre
          dir="ltr"
          className="mt-3 max-h-96 overflow-auto border border-[var(--border)] bg-[var(--space-surface-alt)] p-3 text-left font-mono text-[11px] leading-relaxed text-[var(--text)]"
        >
          {text}
        </pre>
      ) : pending ? (
        <p className="mt-3 text-sm italic text-[var(--dim)]" role="status">
          {extra.bodyLoading}
        </p>
      ) : null}
    </section>
  );

  return (
    <article className="mx-auto max-w-3xl pt-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-2)] hover:underline"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        {extra.backToFront}
      </button>
      <h2 className="font-news mt-4 text-3xl font-black leading-tight sm:text-4xl">
        {extra.seoTitle}
      </h2>
      <div
        aria-hidden="true"
        className="mt-3 flex h-[3px] max-w-40 overflow-hidden rounded-full"
      >
        <span className="flex-1 bg-[var(--accent-2)]" />
        <span className="flex-[2] bg-[var(--accent)]" />
        <span className="flex-1 bg-[var(--accent-2)]" />
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-[var(--text)]/90">
        {extra.seoIntro}
      </p>
      <p className="mt-2 text-sm text-[var(--dim)]" dir="ltr">
        {SITE_ORIGIN}/sitemap.xml · {SITE_ORIGIN}/robots.txt
      </p>
      {fileBlock(
        "sitemap",
        extra.seoSitemapLabel,
        "sitemap.xml",
        "application/xml",
        sitemap.data?.xml,
        sitemap.isPending,
        sitemap.data
          ? fill(extra.seoUrls, { count: sitemap.data.urlCount })
          : undefined,
      )}
      {fileBlock(
        "robots",
        extra.seoRobotsLabel,
        "robots.txt",
        "text/plain",
        robots.data?.text,
        robots.isPending,
      )}
    </article>
  );
}

/* ------------------------- house ads (public) ------------------------- */

// House ads saved in Admin → Ads render live here (listActiveAds).
// Only the owner's own house ads — no third-party ad network, no
// Monetag. The server returns an ad only while it is enabled and
// inside its schedule, so disabling or deleting it in the panel
// removes it from the public site on the next fetch (staleTime 60s).
// Impressions are counted once per ad per page load, even if the same
// ad mounts twice (the main footer and the reader's footer both mount
// while a story is open). Clicks are counted on the link tap.
// `code` ads are owner-authored HTML from the panel; image ads are
// preferred and render as a plain link + image.
type HouseAdItem = {
  id: number;
  name: string;
  slot: string;
  code: string;
  imageUrl: string | null;
  targetUrl: string | null;
};

// Impressions counted this page load, by ad id.
const adImpressionSeen = new Set<number>();

function useActiveAds() {
  return useQuery({
    queryKey: ["active-ads"],
    queryFn: () =>
      (
        api as unknown as {
          listActiveAds: (args: Record<string, never>) => Promise<{
            ads: HouseAdItem[];
          }>;
        }
      ).listActiveAds({}),
    staleTime: 60 * 1000,
    retry: false,
  });
}

function recordAdEvent(
  action: "recordAdImpression" | "recordAdClick",
  adId: number,
) {
  void (
    api as unknown as {
      [K in typeof action]: (args: { adId: number }) => Promise<unknown>;
    }
  )[action]({ adId }).catch(() => undefined);
}

function HouseAd({ slots }: { slots: string[] }) {
  const { data } = useActiveAds();
  const ads = (data?.ads ?? []).filter((a) => slots.includes(a.slot));
  const adIds = ads.map((a) => a.id).join(",");
  useEffect(() => {
    if (ads.length === 0) return;
    for (const ad of ads) {
      if (adImpressionSeen.has(ad.id)) continue;
      adImpressionSeen.add(ad.id);
      recordAdEvent("recordAdImpression", ad.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adIds]);
  if (ads.length === 0) return null;
  return (
    <div className="my-4" role="complementary" aria-label="Advertisement">
      {ads.map((ad) => (
        <div key={ad.id} className="mb-3 last:mb-0">
          <p className="mb-1 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--dim)]">
            Advertisement
          </p>
          {ad.imageUrl ? (
            <a
              href={ad.targetUrl ?? undefined}
              target="_blank"
              rel="noopener sponsored"
              onClick={() => recordAdEvent("recordAdClick", ad.id)}
            >
              <img
                src={ad.imageUrl}
                alt={ad.name}
                loading="lazy"
                onError={(e) => {
                  // Never show a broken-image icon: hide the whole ad.
                  const box = e.currentTarget.closest("div");
                  if (box) (box as HTMLElement).style.display = "none";
                }}
                className="mx-auto block max-w-full"
              />
            </a>
          ) : ad.code ? (
            <div
              dangerouslySetInnerHTML={{ __html: ad.code }}
              onClick={() => recordAdEvent("recordAdClick", ad.id)}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Reader({
  article,
  more,
  onClose,
  onOpen,
  onToggle,
  onRelated,
  footer,
}: {
  article: Article;
  more: Article[];
  onClose: () => void;
  onOpen: (a: Article) => void;
  onToggle: (a: Article) => void;
  onRelated: (items: Article[]) => void;
  footer: React.ReactNode;
}) {
  const { t, lang, text, ready } = useUi();
  const shown = text(article);
  const extra = EXTRA_STRINGS[lang];

  // The full story: the publisher's own article text, fetched and
  // cached server-side (and translated into the reader's language when
  // the story's own language differs). While it loads, the wire
  // summary stands in; when the publisher page cannot be read, the
  // summary stays, with a note and the link to the story at its source.
  const body = useQuery({
    queryKey: ["article-body", article.id, lang],
    queryFn: () =>
      api.getArticleBody({ articleId: article.id, lang, clientId: getClientId() }),
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
  const fullParagraphs =
    body.data?.status === "ok" ? body.data.paragraphs : null;
  const relatedAll = body.data?.related ?? [];
  // Related coverage and "More to read" obey the same rule as every
  // other list on the page: in English a story whose translation has
  // not arrived yet is not shown at all; in any other language it
  // shows in its original words until translated.
  const related = relatedAll.filter((a) => ready(a));
  // "More to read" comes from the page's own list, which can overlap
  // the server's related picks (e.g. in a single-publisher filtered
  // view both are the same stories): never show a story twice.
  const moreShown = more
    .filter((a) => ready(a) && !relatedAll.some((r) => r.id === a.id))
    .slice(0, 4);

  // Related stories arrive from the server, outside the page's lists:
  // register them with the app so opening one works and the headline
  // translation pass covers them like any other story on screen.
  useEffect(() => {
    if (relatedAll.length > 0) onRelated(relatedAll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body.data]);

  const relatedHeading = related.some((a) => a.source === article.source)
    ? fill(extra.moreFromSource, {
        source: sourceLabel(article.source, lang),
      })
    : article.topic
      ? extra.moreOnTopic
      : t.moreToRead;
  const [fontStep, setFontStep] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("news-portal-font-step"));
      return Number.isInteger(saved) &&
        saved >= 0 &&
        saved < READER_FONT_SIZES.length
        ? saved
        : 1;
    } catch {
      return 1;
    }
  });

  const changeFontStep = (next: number) => {
    const clamped = Math.min(
      READER_FONT_SIZES.length - 1,
      Math.max(0, next),
    );
    setFontStep(clamped);
    try {
      localStorage.setItem("news-portal-font-step", String(clamped));
    } catch {
      /* private mode: the size lasts for this visit only */
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  // A story opened from "More to read" starts at its own top, not wherever
  // the previous story was scrolled to.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [article.id]);

  // An opened story owns the document head: the story's own headline
  // and summary become the title, description and Open Graph/Twitter
  // tags, the canonical URL is the shareable headline URL
  // (/news/<slug>-<id>) with its hreflang set, and a NewsArticle
  // JSON-LD block names the publisher as the story's creator and
  // points back to the original report.
  // When the reader closes, the app restores the view's head.
  useEffect(() => {
    applyPageMeta({
      title: `${article.title} — The Bangladesh Times`,
      description: article.description || article.title,
      params: {
        story: article.id,
        storyTitle: article.title,
        storySlug: article.slug ?? null,
        lang,
      },
      ogType: "article",
      image: article.imageUrl,
      publishedAt: article.publishedAt,
      sectionLabel: article.topic ?? article.section,
    });
    setJsonLd("article", articleJsonLd(article));
    return () => removeJsonLd("article");
  }, [article, lang]);

  return (
    <div
      ref={scrollRef}
      className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)]"
    >
      <div className="mx-auto max-w-3xl px-4 pb-16 pt-safe sm:px-6">
        <div className="flex items-center justify-between border-b-2 border-[var(--text)] py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text)]"
            aria-label={t.backAria}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <path d="M12 19l-7-7 7-7" />
            </svg>
            {t.back}
          </button>
          <div className="flex items-center gap-1">
            <div
              className="mr-1 flex items-center border border-[var(--border)]"
              role="group"
              aria-label={t.textSize}
            >
              <button
                type="button"
                onClick={() => changeFontStep(fontStep - 1)}
                disabled={fontStep === 0}
                aria-label={t.textSmaller}
                className="flex h-9 w-9 items-center justify-center text-sm font-bold text-[var(--text)] disabled:opacity-40"
              >
                A−
              </button>
              <button
                type="button"
                onClick={() => changeFontStep(fontStep + 1)}
                disabled={fontStep === READER_FONT_SIZES.length - 1}
                aria-label={t.textBigger}
                className="flex h-9 w-9 items-center justify-center text-base font-bold text-[var(--text)] disabled:opacity-40"
              >
                A+
              </button>
            </div>
            <ShareButton article={article} />
            <BookmarkButton article={article} onToggle={onToggle} />
          </div>
        </div>

        {/* House ad: article top */}
        <HouseAd slots={["article-top", "story-top"]} />

        <div className="pt-6">
          <Kicker article={article} />
          <h1 className="font-news mt-2 text-3xl font-black leading-tight text-[var(--text)] sm:text-4xl">
            {shown.title}
          </h1>
          <p className="mt-3 border-b border-[var(--border)] pb-4 text-sm text-[var(--dim)]">
            {shown.author ? <>{t.by} {shown.author} · </> : null}
            <span className="font-semibold text-[var(--text)]">{sourceLabel(article.source, lang)}</span>
            {" · "}
            {fullDateTime(article.publishedAt, lang)}
          </p>
        </div>

        <StoryImage
          src={article.imageUrl}
          alt={shown.title}
          className="mt-5 aspect-[16/9] w-full object-cover"
        />
        {article.imageUrl ? (
          <p className="mt-2 text-xs text-[var(--dim)]">
            {fill(extra.photoCredit, {
              source: sourceLabel(article.source, lang),
            })}
          </p>
        ) : null}

        {fullParagraphs ? (
          <div className="mt-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--accent-2)]">
              {fill(extra.fullStoryFrom, {
                source: sourceLabel(article.source, lang),
              })}
            </p>
            {/* C7 (Batch C): the body below may be the story's
                original words, not a translation — the server says
                which language it is in (bodyLanguage), and the
                reader says so instead of passing it off silently. */}
            {body.data?.bodyLanguage &&
            body.data.bodyLanguage !== lang ? (
              <p className="mt-3 text-sm italic leading-relaxed text-[var(--dim)]">
                {fill(extra.bodyShownInOriginal, {
                  language:
                    (LANG_NAMES as Record<string, string>)[
                      body.data.bodyLanguage
                    ] ?? body.data.bodyLanguage,
                  target: LANG_NAMES[lang],
                })}
              </p>
            ) : null}
            <div
              className="font-news leading-relaxed text-[var(--text)]"
              style={{ fontSize: READER_FONT_SIZES[fontStep] }}
            >
              {fullParagraphs.map((paragraph, i) => (
                <p key={i} className={i === 0 ? "mt-3" : "mt-4"}>
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <>
            {shown.description ? (
              <p
                className="font-news mt-6 leading-relaxed text-[var(--text)]"
                style={{ fontSize: READER_FONT_SIZES[fontStep] }}
              >
                {shown.description}
              </p>
            ) : (
              <p
                className="font-news mt-6 italic leading-relaxed text-[var(--dim)]"
                style={{ fontSize: READER_FONT_SIZES[fontStep] }}
              >
                {t.noSummary}
              </p>
            )}
            {body.isPending ? (
              <p className="mt-4 text-sm italic text-[var(--dim)]" role="status">
                {extra.bodyLoading}
              </p>
            ) : body.data?.status === "unavailable" ? (
              <div className="mt-5">
                {/* C7 (Batch C): this note existed in every language
                    but was never rendered — the reader showed only
                    the summary and the source link, with no word
                    about why the full text was missing. */}
                <p className="text-sm leading-relaxed text-[var(--dim)]">
                  {fill(extra.bodyUnavailable, {
                    source: sourceLabel(article.source, lang),
                  })}
                </p>
                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex min-h-9 items-center border border-[var(--text)] px-3.5 text-xs font-bold uppercase tracking-wider text-[var(--text)]"
                >
                  {fill(t.readFullAt, {
                    source: sourceLabel(article.source, lang),
                  })}
                </a>
              </div>
            ) : null}
          </>
        )}

        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-8 flex min-h-12 items-center justify-center bg-[var(--text)] px-5 text-sm font-bold uppercase tracking-wider text-[var(--bg)]"
        >
          {fill(t.readFullAt, { source: sourceLabel(article.source, lang) })}
        </a>

        {/* House ad: article middle (inside the story) */}
        <HouseAd slots={["story-middle"]} />

        <CommentsSection articleId={article.id} />

        {related.length > 0 ? (
          <section className="mt-10 border-t-2 border-[var(--text)] pt-4" aria-label={relatedHeading}>
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--text)]">
              {relatedHeading}
            </h2>
            <div>
              {related.map((a) => (
                <HeadlineRow key={a.id} article={a} onOpen={onOpen} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : null}

        {moreShown.length > 0 ? (
          <section className="mt-10 border-t-2 border-[var(--text)] pt-4" aria-label={t.moreToRead}>
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--text)]">
              {t.moreToRead}
            </h2>
            <div>
              {moreShown.map((a) => (
                <HeadlineRow key={a.id} article={a} onOpen={onOpen} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : null}

        {/* House ad: article bottom */}
        <HouseAd slots={["article-bottom"]} />
      </div>
      {/* The page footer lives underneath this fixed overlay, so the
          reader renders the same footer at the bottom of its scroll. */}
      {footer}
    </div>
  );
}

function PhotoLightbox({
  photos,
  index,
  onClose,
  onNavigate,
  onRead,
}: {
  photos: Article[];
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onRead: (a: Article) => void;
}) {
  const { t, lang, text } = useUi();
  const photo = photos[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") {
        onNavigate(Math.min(photos.length - 1, index + 1));
      }
      if (e.key === "ArrowLeft") {
        onNavigate(Math.max(0, index - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [index, photos.length, onClose, onNavigate]);

  if (!photo) return null;
  const shown = text(photo);

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={shown.title}
    >
      <div className="mx-auto flex min-h-full max-w-5xl flex-col px-4 pb-10 pt-safe sm:px-6">
        <div className="flex items-center justify-between py-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">
            {fill(t.photoOf, { n: index + 1, total: photos.length })}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closePhoto}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6L6 18" />
              <path d="M6 6l12 12" />
            </svg>
          </button>
        </div>

        <StoryImage
          src={photo.imageUrl}
          alt={shown.title}
          className="max-h-[62vh] w-full object-contain"
        />
        {photo.imageUrl ? (
          <p className="pt-2 text-xs text-white/50">
            {fill(EXTRA_STRINGS[lang].photoCredit, {
              source: sourceLabel(photo.source, lang),
            })}
          </p>
        ) : null}

        <div className="mx-auto w-full max-w-3xl pt-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">
            {sectionLabel(t, photo.section)}
          </p>
          <h2 className="font-news mt-1 text-2xl font-bold leading-tight sm:text-3xl">
            {shown.title}
          </h2>
          {shown.description ? (
            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-white/75">
              {shown.description}
            </p>
          ) : null}
          <p className="mt-3 text-xs tracking-wide text-white/60">
            <span className="font-semibold text-white">{sourceLabel(photo.source, lang)}</span>
            {"  ·  "}
            {fullDateTime(photo.publishedAt, lang)}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate(index - 1)}
                disabled={index === 0}
                aria-label={t.photoPrev}
                className="min-h-11 border border-white/40 px-4 text-sm font-semibold disabled:opacity-40"
              >
                {t.photoPrev}
              </button>
              <button
                type="button"
                onClick={() => onNavigate(index + 1)}
                disabled={index >= photos.length - 1}
                aria-label={t.photoNext}
                className="min-h-11 border border-white/40 px-4 text-sm font-semibold disabled:opacity-40"
              >
                {t.photoNext}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onRead(photo)}
              className="min-h-11 bg-white px-5 text-sm font-bold uppercase tracking-wider text-black"
            >
              {t.readTheStory}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


/* ------------------------- site footer (shared) ------------------------- */

/* ------------------------- push notifications ------------------------- */
// Reader opt-in for browser push notifications (Web Push / VAPID).
// Renders nothing at all when push is not supported by this browser
// or the VAPID keys are not set on the server — the admin Push page
// reports that state instead of this button faking anything. The
// subscription (endpoint + keys, no name or email) is stored by
// savePushSubscription so the admin can send breaking-news pushes.

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type PushUiState = "loading" | "off" | "on" | "denied" | "unsupported";

function PushSubscribeButton() {
  const { lang } = useUi();
  const [state, setState] = useState<PushUiState>("loading");
  const [busy, setBusy] = useState(false);
  const [vapidKey, setVapidKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setState("denied");
        return;
      }
      try {
        const key = await api.getPushVapidKey({});
        if (cancelled) return;
        if (!key.configured || !key.publicKey) {
          setState("unsupported");
          return;
        }
        setVapidKey(key.publicKey);
        const reg = await navigator.serviceWorker.getRegistration();
        const existing = await reg?.pushManager.getSubscription();
        if (!cancelled) setState(existing ? "on" : "off");
      } catch {
        if (!cancelled) setState("unsupported");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!vapidKey) return;
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("The browser did not return a subscription.");
      }
      await api.savePushSubscription({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      });
      setState("on");
    } catch {
      setError(
        lang === "bn"
          ? "নোটিফিকেশন চালু করা যায়নি — ব্রাউজার সেটিংস থেকে অনুমতি দিন।"
          : "Could not turn notifications on — allow them in your browser settings.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api.removePushSubscription({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setError(
        lang === "bn"
          ? "নোটিফিকেশন বন্ধ করা যায়নি।"
          : "Could not turn notifications off.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading" || state === "unsupported") return null;
  if (state === "denied") {
    return (
      <p className="mt-4 text-center text-xs text-[var(--dim)]">
        {lang === "bn"
          ? "ব্রাউজারে নোটিফিকেশন বন্ধ আছে — চালু করতে ব্রাউজার সেটিংস দেখুন।"
          : "Notifications are blocked in your browser — check your browser settings to allow them."}
      </p>
    );
  }
  return (
    <div className="mt-4 text-center">
      <button
        type="button"
        onClick={() => void (state === "on" ? disable() : enable())}
        disabled={busy}
        className="rounded-full border border-[var(--border)] px-4 py-1.5 text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent-2)] disabled:opacity-50"
      >
        {busy
          ? lang === "bn"
            ? "অপেক্ষা করুন…"
            : "Please wait…"
          : state === "on"
            ? lang === "bn"
              ? "🔔 নোটিফিকেশন চালু আছে — বন্ধ করুন"
              : "🔔 Notifications on — turn off"
            : lang === "bn"
              ? "🔔 ব্রেকিং নিউজের নোটিফিকেশন চালু করুন"
              : "🔔 Turn on breaking-news notifications"}
      </button>
      {error && (
        <p className="mt-2 text-xs text-[#dd080c]">{error}</p>
      )}
    </div>
  );
}

// The page footer, shared by the homepage and the story reader. The
// reader is a fixed full-screen overlay, so the footer underneath the
// page is hidden while a story is open — the reader renders this same
// footer at the bottom of its own scroll area instead, so every footer
// link, the source logos and the developer credit are reachable from
// inside a story too.
// Official Facebook Page of The Bangladesh Times (recreated Dec 2026
// as thebangladeshtimesglobal after the original Page vanished). The
// footer button always links here unless the admin set a different
// Facebook URL in Admin → Settings — that field is currently empty,
// so without this fallback the button would never render at all.
const FACEBOOK_PAGE_URL =
  "https://www.facebook.com/thebangladeshtimesglobal";

// The official Facebook "f" logo mark (Meta's f glyph, simple-icons
// path), drawn white on Facebook blue inside the footer button.
function FacebookLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
      />
    </svg>
  );
}

function SiteFooter({
  onOpenPage,
  onOpenSeo,
  onOpenDeveloper,
  page,
  seoOpen,
  lastUpdated,
  total,
  showEditionCount,
  socialLinks,
}: {
  onOpenPage: (key: PageKey) => void;
  onOpenSeo: () => void;
  onOpenDeveloper: () => void;
  page: PageKey | null;
  seoOpen: boolean;
  lastUpdated: string | null;
  total: number;
  showEditionCount: boolean;
  // Social links set in Admin → Settings; only the ones the admin
  // filled in render, so an empty setting shows nothing.
  socialLinks?: {
    facebook: string | null;
    x: string | null;
    youtube: string | null;
    instagram: string | null;
  } | null;
}) {
  const { t, lang } = useUi();
  const extra = EXTRA_STRINGS[lang];
  // Facebook always shows — the admin URL when set, the official Page
  // URL as fallback. The other socials only render when the admin
  // filled them in, as before.
  const facebookUrl = socialLinks?.facebook || FACEBOOK_PAGE_URL;
  const socials = (
    [
      ["X", socialLinks?.x],
      ["YouTube", socialLinks?.youtube],
      ["Instagram", socialLinks?.instagram],
    ] as const
  ).filter(([, href]) => !!href) as [string, string][];
  return (
  <footer className="border-t-2 border-[var(--text)]">
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* House ad: footer (above the footer, on every page) */}
      <HouseAd slots={["footer"]} />
      {/* Facebook follow button: official "f" logo on Facebook blue,
          always visible in the footer on every page; opens the Page
          in a new tab. The other social pills (if the admin set any)
          sit underneath it, unchanged. */}
      <div className="mb-4 flex flex-col items-center gap-2">
        <a
          href={facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Follow The Bangladesh Times on Facebook"
          className="inline-flex items-center gap-2 rounded-full bg-[#1877F2] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#166fe5]"
        >
          <FacebookLogo className="h-4 w-4" />
          Facebook
        </a>
        {socials.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {socials.map(([label, href]) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--accent-2)] hover:underline"
              >
                {label}
              </a>
            ))}
          </div>
        ) : null}
      </div>
      <p>
        <span className="sr-only">The Bangladesh Times</span>
        <img
          src={wordmarkColor}
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="brand-panel mx-auto block h-auto w-full max-w-xs"
        />
      </p>
      <p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-[var(--dim)]">
        {t.footerAbout}
      </p>
      <nav
        className="mt-5 flex flex-wrap justify-center gap-x-1 gap-y-1"
        aria-label={extra.pageAbout}
      >
        {(
          [
            ["about", EXTRA_STRINGS[lang].pageAbout],
            ["faq", EXTRA_STRINGS[lang].pageFaq],
            ["privacy", EXTRA_STRINGS[lang].pagePrivacy],
            ["contact", EXTRA_STRINGS[lang].pageContact],
            ["terms", EXTRA_STRINGS[lang].pageTerms],
            ["disclaimer", EXTRA_STRINGS[lang].pageDisclaimer],
            ["cookies", EXTRA_STRINGS[lang].pageCookies],
            ["sitemap", EXTRA_STRINGS[lang].pageSitemap],
          ] as [PageKey, string][]
        ).map(([key, label], i) => (
          <span key={key} className="inline-flex items-center">
            {i > 0 ? (
              <span aria-hidden="true" className="mx-1.5 text-[var(--border)]">
                ·
              </span>
            ) : null}
            {/* Real links to the clean trust-page URLs (/about, /faq,
                …): crawlers and readers can follow them directly, and
                opening one in a new tab loads the same page. The click
                is still handled in-app so the reader never reloads. */}
            <a
              href={`/${key}`}
              onClick={(e) => {
                e.preventDefault();
                onOpenPage(key);
              }}
              aria-current={page === key ? "page" : undefined}
              className={`rounded-full px-2 py-1 text-sm font-semibold transition-colors hover:text-[var(--accent-2)] ${
                page === key ? "text-[var(--accent-2)] underline underline-offset-4" : "text-[var(--text)]"
              }`}
            >
              {label}
            </a>
          </span>
        ))}
        <span className="inline-flex items-center">
          <span aria-hidden="true" className="mx-1.5 text-[var(--border)]">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenSeo}
            aria-current={seoOpen ? "page" : undefined}
            className={`rounded-full px-2 py-1 text-sm font-semibold transition-colors hover:text-[var(--accent-2)] ${
              seoOpen ? "text-[var(--accent-2)] underline underline-offset-4" : "text-[var(--text)]"
            }`}
          >
            {extra.seoTitle}
          </button>
        </span>

      </nav>
      <PushSubscribeButton />
      <p className="mt-4 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--dim)]">
        {extra.footerFrom}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
        {FOOTER_SOURCES.map((s) => (
          <a
            key={s.name}
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={s.name}
            title={s.name}
            className={`flex min-h-14 flex-col items-center justify-center rounded-lg bg-white px-1.5 py-1.5 shadow-sm ring-1 ring-black/10 transition-transform hover:scale-105 ${
              s.wide ? "w-[124px]" : "w-[76px]"
            }`}
          >
            <img
              src={s.logo}
              alt={s.name}
              loading="lazy"
              onError={(e) => {
                // Never show a broken-image icon: hide the whole tile.
                const tile = e.currentTarget.closest("a");
                if (tile) (tile as HTMLElement).style.display = "none";
              }}
              className={s.wide ? "h-5 w-auto max-w-full" : "h-7 w-7 object-contain"}
            />
            <span className="mt-1.5 text-center text-[10px] font-semibold leading-tight text-slate-700">
              {s.name}
            </span>
          </a>
        ))}
      </div>
      {lastUpdated ? (
        <p className="mt-4 text-center text-xs text-[var(--dim)]">
          {t.lastUpdatedLabel} {fullDateTime(lastUpdated, lang)}
          {showEditionCount
            ? ` ${fill(t.editionCount, {
                count: total.toLocaleString(localeOf(lang)),
              })}`
            : ""}
        </p>
      ) : null}
      <p className="mt-3 text-center text-xs text-[var(--dim)]">
        © {new Date().getFullYear()} The Bangladesh Times
      </p>
      <p className="mt-2 text-center text-xs text-[var(--dim)]">
        Developed by{" "}
        <button
          type="button"
          onClick={() => onOpenDeveloper()}
          aria-haspopup="dialog"
          className="font-semibold text-[var(--accent-2)] underline underline-offset-2 hover:text-[var(--accent)]"
        >
          Tahsinullah Riyad
        </button>
      </p>
    </div>
  </footer>
  );
}

/* ------------------------- developer card (footer) ------------------------- */

// Developer card shown when the "Developed by Tahsinullah Riyad"
// credit in the footer is tapped.
//
// Contents are only verified facts: name, role (Full-Stack Developer,
// MERN), and email. No projects are listed, per the owner's instruction.
// No photo, bio, phone or social links are invented.
//
// PHOTO: the developer's own photo, supplied 2026-12-05. The full
// portrait framing is kept (head, shoulders and flowers background),
// resized to 480x640 — NOT a tight square face crop, which the owner
// said showed only his face. The card renders it in a larger rounded
// portrait frame so the shoulders and background stay visible.
const DEVELOPER_PHOTO_URL: string | null = developerPhoto;

// Footer "Including stories from" — each publisher's logo on top with
// the channel's name in small text underneath (per the owner's
// 2026-12-05 correction; this supersedes the earlier logos-only rule).
// Each logo is the publisher's own mark. BBC uses the real BBC blocks
// logo (black blocks, white BBC letters) from the BBC's own site, as a
// wide tile; BBC Bangla is the same blocks plus বাংলা in BBC red, as
// on bbc.com/bengali. The Daily Star mark is its official site wordmark
// (SVG), also a wide tile. If a logo ever fails to load, its tile hides
// itself instead of showing a broken-image icon.
const FOOTER_SOURCES: {
  name: string;
  href: string;
  logo: string;
  wide?: boolean;
}[] = [
  { name: "BBC News", href: "https://www.bbc.co.uk/news", logo: bbcLogo, wide: true },
  { name: "Al Jazeera", href: "https://www.aljazeera.com", logo: alJazeeraLogo },
  { name: "The New York Times", href: "https://www.nytimes.com", logo: nytLogo },
  { name: "Prothom Alo", href: "https://www.prothomalo.com", logo: prothomAloLogo },
  { name: "The Daily Star", href: "https://www.thedailystar.net", logo: dailyStarLogo, wide: true },
  { name: "Dhaka Tribune", href: "https://www.dhakatribune.com/", logo: dhakaTribuneLogo },
  { name: "BBC Bangla", href: "https://www.bbc.com/bengali", logo: bbcBanglaLogo, wide: true },
];

function DeveloperCard({ onClose }: { onClose: () => void }) {
  // If the photo ever fails to load, fall back to the "TR" initials
  // instead of showing a broken-image icon.
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Developed by Tahsinullah Riyad"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-xl bg-[var(--surface)] text-[var(--text)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-1.5" aria-hidden="true">
          <span className="flex-1 bg-[var(--accent-2)]" />
          <span className="flex-[2] bg-[var(--accent)]" />
          <span className="flex-1 bg-[var(--accent-2)]" />
        </div>
        <div className="relative px-6 pb-6 pt-5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--dim)] transition-colors hover:bg-[var(--space-surface-alt)] hover:text-[var(--text)]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6L6 18" />
              <path d="M6 6l12 12" />
            </svg>
          </button>
          <div className="flex flex-col items-center text-center">
            {DEVELOPER_PHOTO_URL && !photoFailed ? (
              <img
                src={DEVELOPER_PHOTO_URL}
                alt="Tahsinullah Riyad"
                onError={() => setPhotoFailed(true)}
                className="h-44 w-36 rounded-2xl bg-[var(--space-surface-alt)] object-cover object-[50%_15%] ring-2 ring-[var(--accent-2)]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent-2)] text-2xl font-black text-white ring-2 ring-[var(--accent-2)]"
              >
                TR
              </span>
            )}
            <h2 className="mt-4 text-xl font-bold leading-tight">
              Tahsinullah Riyad
            </h2>
            <p className="mt-1 text-sm font-semibold text-[var(--accent-2)]">
              Full-Stack Developer (MERN)
            </p>
            <a
              href="mailto:tahsinullahriyad@gmail.com"
              className="mt-3 break-all text-sm font-semibold text-[var(--text)] underline underline-offset-2 hover:text-[var(--accent)]"
            >
              tahsinullahriyad@gmail.com
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------- app ----------------------------------- */

export function App() {
  const queryClient = useQueryClient();
  // C4 (Batch C): this browser's reader id — Saved stories and
  // Recently Read are per-reader now, so every list/bookmark/
  // history call carries it (same id reactions and comments
  // already use).
  const clientId = useMemo(getClientId, []);
  // Interface language: a ?lang= in the shared URL wins on arrival,
  // then the remembered choice, then English on a first visit.
  const [lang, setLang] = useState<LangCode>(() => {
    const fromUrl = INITIAL_PARAMS.get("lang");
    if (isLangCode(fromUrl)) return fromUrl;
    try {
      const saved = localStorage.getItem("news-portal-lang");
      return isLangCode(saved) ? saved : "en";
    } catch {
      return "en";
    }
  });
  // C3 (Batch C): stringsFor merges English underneath, so a key
  // missing from a translation degrades to English instead of
  // crashing the render in that language.
  const t = stringsFor(lang);

  // Live international clock for the hero dateline: ticks every second
  // and the dateline renders it in UTC only — no Dhaka clock in the hero.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const changeLang = (next: LangCode) => {
    setLang(next);
    try {
      localStorage.setItem("news-portal-lang", next);
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // The reader's own TBT monogram is the tab / app icon. The files
  // live at the site root (/favicon.ico, /favicon-48x48.png,
  // /favicon.png, /apple-touch-icon.png) and are linked in
  // index.html too, so the icon works before the app's JavaScript
  // runs. This only re-asserts the 512px PNG link — it must target
  // that link by href, never the first link[rel='icon'] (that is
  // now the .ico, and overwriting it would undo the favicon link
  // Google Search reads). It must never point the icon at a hashed
  // bundle asset or an empty placeholder again.
  useEffect(() => {
    const icon =
      document.querySelector<HTMLLinkElement>(
        "link[rel='icon'][href='/favicon.png']",
      ) ?? document.createElement("link");
    icon.rel = "icon";
    icon.type = "image/png";
    icon.href = "/favicon.png";
    document.head.appendChild(icon);
    const touch =
      document.querySelector<HTMLLinkElement>(
        "link[rel='apple-touch-icon']",
      ) ?? document.createElement("link");
    touch.rel = "apple-touch-icon";
    touch.href = "/apple-touch-icon.png";
    document.head.appendChild(touch);
  }, []);


  const [tab, setTab] = useState<TabKey>(() => initialTab());
  // A trust page (About, Privacy, …) opened from the footer replaces
  // the news body until the reader goes back or picks a section.
  const [page, setPage] = useState<PageKey | null>(() => initialPage());
  // The developer card opened from the "Developed by" credit in the
  // footer. Content lives in DeveloperCard (verified facts only).
  const [developerOpen, setDeveloperOpen] = useState(false);
  // The sitemap & robots.txt viewer, opened from the footer like a
  // trust page but fed by the getSitemap / getRobotsTxt actions.
  const [seoOpen, setSeoOpen] = useState<boolean>(
    () => INITIAL_PARAMS.get("page") === "seo",
  );
  const [searchInput, setSearchInput] = useState(
    () => INITIAL_PARAMS.get("q") ?? "",
  );
  const [submittedQuery, setSubmittedQuery] = useState(
    () => INITIAL_PARAMS.get("q") ?? "",
  );
  const [readerId, setReaderId] = useState<number | null>(() =>
    initialStoryId(),
  );
  const [searchHint, setSearchHint] = useState<string | null>(null);
  const [archiveDate, setArchiveDate] = useState<string>(() => dhakaDateString());
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  // Live blog paging: starts at the full first page of the 12-hour
  // window and grows by a page each time the reader asks for older
  // updates, until the whole window is on screen.
  const [liveLimit, setLiveLimit] = useState(60);

  // Site mode (server-side, Admin → Maintenance): fetched on load so
  // every visitor sees the same mode. Until it answers the site
  // renders as Normal; the server enforces the mode regardless.
  const siteSettings = useQuery({
    queryKey: ["site-settings"],
    // getSiteSettings is a public admin-ops action; the typed Api
    // proxy does not carry the admin module's actions, so call it
    // through the same untyped cast the admin pages use.
    queryFn: () =>
      (
        api as unknown as {
          getSiteSettings: (args: Record<string, never>) => Promise<{
            siteName: string;
            maintenanceMode: boolean;
            maintenanceMessage: string | null;
            siteMode: SiteMode;
            seoTitle: string;
            seoDescription: string;
            seoOgImage: string;
            logoUrl: string | null;
            socialLinks: {
              facebook: string | null;
              x: string | null;
              youtube: string | null;
              instagram: string | null;
            };
            homepage: {
              featuredArticleId: number | null;
              breakingArticleId: number | null;
              heroCount: number;
              sections: {
                key: string;
                title: string;
                enabled: boolean;
              }[];
            };
            // H21: GA4 Measurement ID when a valid G-… ID is saved in
            // Settings; null means GA4 is not configured and no GA4
            // script loads.
            ga4MeasurementId: string | null;
          }>;
        }
      ).getSiteSettings({}),
    // Site modes are switched in the admin panel: an open public tab
    // must pick the switch up on its own, within ~30 seconds, without
    // a reload. Without this poll the settings were fetched once on
    // load (staleTime 60s, no refetch) — so switching to Maintenance
    // in admin changed nothing on a public tab that was already open.
    // That was the mode-switch bug: the write worked, the read never
    // re-ran.
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
    retry: false,
  });
  const siteMode: SiteMode = siteSettings.data?.siteMode ?? "normal";
  // H21 — GA4 wiring: when a valid Measurement ID (G-…) is saved in
  // Admin → Settings, load the GA4 gtag.js script for exactly that ID
  // and configure it. No ID (or an invalid one) means no GA4 script
  // loads at all — the admin panel then honestly reports GA4 as not
  // configured. This is separate from the GTM container already in
  // index.html (GTM-K4LH4MZH), which is left untouched. The script is
  // injected once per ID; the 30s settings poll re-running this
  // effect must not inject it again.
  const ga4Id = siteSettings.data?.ga4MeasurementId ?? null;
  useEffect(() => {
    if (!ga4Id || !/^G-[A-Z0-9]{4,}$/.test(ga4Id)) return;
    if (document.querySelector(`script[data-ga4-id="${ga4Id}"]`)) return;
    const w = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
    };
    w.dataLayer = w.dataLayer ?? [];
    if (typeof w.gtag !== "function") {
      w.gtag = (...args: unknown[]) => {
        (w.dataLayer ?? []).push(args);
      };
    }
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${ga4Id}`;
    script.setAttribute("data-ga4-id", ga4Id);
    document.head.appendChild(script);
    w.gtag("js", new Date());
    w.gtag("config", ga4Id);
  }, [ga4Id]);
  // Breaking stories the admin flagged in the panel (listBreaking):
  // they lead the breaking banner; when none are flagged the banner
  // falls back to the freshest wires as before.
  const breaking = useQuery({
    queryKey: ["breaking"],
    queryFn: () =>
      (
        api as unknown as {
          listBreaking: (args: { limit: number }) => Promise<{
            articles: Article[];
          }>;
        }
      ).listBreaking({ limit: 10 }),
    staleTime: 60 * 1000,
    retry: false,
  });

  const searching = submittedQuery.trim().length >= 2;
  const isSaved = tab === "saved";
  const isHistory = tab === "history";
  const isPhotos = tab === "photos";
  const isArchive = tab === "archive";
  const isLive = tab === "live";
  const isSectionTab =
    !searching &&
    !isSaved &&
    !isHistory &&
    !isPhotos &&
    !isArchive &&
    !isLive &&
    tab !== "front";
  const filtersActive = sourceFilter !== null || topicFilter !== null;

  // Refresh the wires on open when the cache is stale (server decides).
  useEffect(() => {
    let cancelled = false;
    api
      .refreshFeed({ force: false })
      .then(() => {
        if (!cancelled) {
          queryClient.invalidateQueries({ queryKey: ["articles"] });
          queryClient.invalidateQueries({ queryKey: ["headlines"] });
          queryClient.invalidateQueries({ queryKey: ["trending"] });
          queryClient.invalidateQueries({ queryKey: ["top5"] });
          queryClient.invalidateQueries({ queryKey: ["live"] });
          queryClient.invalidateQueries({ queryKey: ["photos"] });
          queryClient.invalidateQueries({ queryKey: ["filter-options"] });
        }
      })
      .catch(() => {
        /* the cached edition still renders */
      });
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  const headlines = useQuery({
    queryKey: ["headlines"],
    queryFn: () => api.listArticles({ section: "front", limit: 12, clientId }),
    // Re-read every minute so new stories reach an open front page
    // without a reload (reads the cache only — the feed fetch itself
    // still runs on the 15-minute schedule; see the note on refresh).
    refetchInterval: 60_000,
  });

  const trending = useQuery({
    queryKey: ["trending"],
    queryFn: () => api.listTrending({ limit: 10, clientId }),
    refetchInterval: 60_000,
  });

  const top5 = useQuery({
    queryKey: ["top5"],
    // Ten candidates for five slots: in English the digest only
    // prints stories that already read completely in English, so the
    // extra candidates fill the five slots while some of the day's
    // most-read stories are still being translated. In any other
    // language every candidate prints (in its original words until
    // translated).
    queryFn: () => api.listTopStories({ limit: 10, clientId }),
    refetchInterval: 60_000,
  });

  const main = useQuery({
    queryKey: [
      "articles",
      searching ? "search" : tab,
      submittedQuery,
      archiveDate,
      sourceFilter,
      topicFilter,
      liveLimit,
    ],
    queryFn: async () => {
      if (searching) {
        return api.searchArticles({
          query: submittedQuery.trim(),
          limit: 40,
          source: sourceFilter ?? undefined,
          topic: topicFilter ?? undefined,
          clientId,
        });
      }
      if (isSaved) return api.listBookmarks({ clientId });
      if (isHistory) return api.listRecentlyRead({ limit: 30, clientId });
      if (isPhotos) return api.listPhotos({ limit: 18, clientId });
      if (isLive) return api.listLiveUpdates({ limit: liveLimit, clientId });
      if (isArchive)
        return api.listArticlesByDate({ date: archiveDate, limit: 120, clientId });
      return api.listArticles({
        section: tab as SectionKey,
        limit: tab === "front" ? 80 : 60,
        source: sourceFilter ?? undefined,
        topic: topicFilter ?? undefined,
        clientId,
      });
    },
    // The live blog polls the wire cache while it is on screen, so new
    // stories appear without the reader touching anything. The front
    // page and section tabs re-read every minute too, so a new story
    // reaches an open page within a minute of arriving in the cache.
    // (The cache itself is filled by the 15-minute feed refresh — a
    // 1-minute feed fetch is not safe: 51 feeds take ~17s per run and
    // already 429 at 15 minutes, and cron-job.org times out at 30s.)
    refetchInterval:
      !searching && !isSaved && !isHistory && !isPhotos && !isArchive
        ? 60_000
        : false,
  });

  const filterOptions = useQuery({
    queryKey: [
      "filter-options",
      searching ? "front" : isSectionTab ? tab : "front",
      lang,
      submittedQuery,
      sourceFilter,
      topicFilter,
    ],
    queryFn: () =>
      api.listFilterOptions({
        section: (searching || !isSectionTab
          ? "front"
          : tab) as SectionKey,
        lang,
        query: searching ? submittedQuery.trim() : undefined,
        source: sourceFilter ?? undefined,
        topic: topicFilter ?? undefined,
      }),
    enabled: searching || isSectionTab,
    staleTime: 5 * 60 * 1000,
  });

  // While the Live Blog is open, the 60-second poll also asks the
  // server to refresh the wires when the cache has gone stale, so
  // genuinely new stories reach the timeline within minutes instead of
  // waiting for the hourly run.
  useEffect(() => {
    if (!isLive || searching) return;
    const id = window.setInterval(() => {
      api
        .refreshFeed({ force: false })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["articles"] });
          queryClient.invalidateQueries({ queryKey: ["headlines"] });
        })
        .catch(() => {
          /* the cached timeline still renders */
        });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [isLive, searching, queryClient]);

  const photosFront = useQuery({
    queryKey: ["photos", "front"],
    queryFn: () => api.listPhotos({ limit: 6, clientId }),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 60_000,
  });

  const refresh = useMutation({
    mutationFn: async () => api.refreshFeed({ force: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      queryClient.invalidateQueries({ queryKey: ["headlines"] });
      queryClient.invalidateQueries({ queryKey: ["trending"] });
      queryClient.invalidateQueries({ queryKey: ["top5"] });
      queryClient.invalidateQueries({ queryKey: ["photos"] });
      queryClient.invalidateQueries({ queryKey: ["filter-options"] });
    },
    // A refresh that does not complete shows no message; whatever
    // stories are already on the page stay exactly as they are.
    onError: () => undefined,
  });

  const bookmark = useMutation({
    mutationFn: async (article: Article) =>
      api.toggleBookmark({ articleId: article.id, clientId }),
    // Flip the icon instantly: the server round-trip used to be the
    // only thing that moved the bookmark, so a tap felt dead until
    // the refetch landed. Optimistically flip `bookmarked` in every
    // cached list (plus the deep-linked story's own cache and the
    // related-stories map), then let the server result confirm it.
    // On failure the previous state is restored, so the icon never
    // lies about what is actually saved.
    onMutate: async (article) => {
      const next = !article.bookmarked;
      const listKeys = ["articles", "headlines", "trending", "top5", "photos"];
      const isBookmarkCache = (q: { queryKey: readonly unknown[] }) =>
        listKeys.includes(String(q.queryKey[0])) ||
        q.queryKey[0] === "article-by-id";
      await queryClient.cancelQueries({ predicate: isBookmarkCache });
      const previous = queryClient.getQueriesData({
        predicate: isBookmarkCache,
      });
      const flipList = (old: unknown) => {
        if (!old || typeof old !== "object") return old;
        const list = (old as { articles?: unknown }).articles;
        if (!Array.isArray(list)) return old;
        return {
          ...(old as Record<string, unknown>),
          articles: list.map((a) =>
            (a as Article).id === article.id
              ? { ...(a as Article), bookmarked: next }
              : a,
          ),
        };
      };
      queryClient.setQueriesData(
        { predicate: (q) => listKeys.includes(String(q.queryKey[0])) },
        flipList,
      );
      queryClient.setQueriesData(
        { queryKey: ["article-by-id", article.id] },
        (old: unknown) => {
          if (!old || typeof old !== "object") return old;
          const a = (old as { article?: Article }).article;
          if (!a || a.id !== article.id) return old;
          return {
            ...(old as Record<string, unknown>),
            article: { ...a, bookmarked: next },
          };
        },
      );
      // A story that arrived through a shared ?story= link lives in
      // the related-stories map, not in any list — flip it there too
      // so the reader's Save icon moves instantly for shared links.
      setExtraArticles((prev) => {
        const current = prev.get(article.id);
        if (!current) return prev;
        const nextMap = new Map(prev);
        nextMap.set(article.id, { ...current, bookmarked: next });
        return nextMap;
      });
      return { previous };
    },
    onError: (_err, _article, context) => {
      if (!context) return;
      for (const [key, data] of context.previous) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      queryClient.invalidateQueries({ queryKey: ["headlines"] });
      queryClient.invalidateQueries({ queryKey: ["trending"] });
      queryClient.invalidateQueries({ queryKey: ["top5"] });
      queryClient.invalidateQueries({ queryKey: ["photos"] });
    },
  });

  const recordView = useMutation({
    mutationFn: async (articleId: number) =>
      api.recordView({ articleId, clientId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trending"] });
      queryClient.invalidateQueries({ queryKey: ["top5"] });
      // The story just opened now belongs at the top of Recently Read.
      queryClient.invalidateQueries({
        queryKey: ["articles", "history"],
      });
    },
    // A missed count is not worth interrupting the reader over.
    onError: () => undefined,
  });

  const clearHistory = useMutation({
    mutationFn: async () => api.clearReadHistory({ clientId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
    onError: () => undefined,
  });

  const onToggle = (article: Article) => bookmark.mutate(article);
  const openArticle = (article: Article) => {
    setReaderId(article.id);
    recordView.mutate(article.id);
  };
  const openPhoto = (article: Article) => {
    const idx = visibleArticles.findIndex((a) => a.id === article.id);
    setPhotoIndex(idx >= 0 ? idx : 0);
  };

  // Stories the reader's related-coverage section surfaces: they are
  // not part of any list on the page, so they register here to stay
  // openable and to join the headline translation pass.
  const [extraArticles, setExtraArticles] = useState<Map<number, Article>>(
    () => new Map(),
  );
  const registerRelated = (items: Article[]) => {
    setExtraArticles((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const a of items) {
        if (!next.has(a.id)) {
          next.set(a.id, a);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const articles = main.data?.articles ?? [];
  const allKnown = useMemo(() => {
    const map = new Map<number, Article>();
    for (const a of headlines.data?.articles ?? []) map.set(a.id, a);
    for (const a of trending.data?.articles ?? []) map.set(a.id, a);
    for (const a of top5.data?.articles ?? []) map.set(a.id, a);
    for (const a of photosFront.data?.articles ?? []) map.set(a.id, a);
    for (const a of articles) map.set(a.id, a);
    for (const a of extraArticles.values()) map.set(a.id, a);
    return map;
  }, [articles, headlines.data, trending.data, top5.data, photosFront.data, extraArticles]);
  const readerArticle = readerId != null ? (allKnown.get(readerId) ?? null) : null;
  const readerMore = readerArticle
    ? articles.filter((a) => a.id !== readerArticle.id).slice(0, 4)
    : [];

  // A story that arrived through a shared or indexed ?story= link is
  // usually not part of any list on the page: fetch it by id, register
  // it with the known-stories map so the reader can open it, and count
  // the view like any other open.
  const deepLinkId = initialStoryId();
  const deepLink = useQuery({
    queryKey: ["article-by-id", deepLinkId],
    queryFn: () =>
      api.getArticleById({ articleId: deepLinkId ?? 0, clientId }),
    enabled: deepLinkId != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const deepLinkCounted = useRef(false);
  useEffect(() => {
    const found = deepLink.data?.article;
    if (!found) return;
    registerRelated([found]);
    if (!deepLinkCounted.current) {
      deepLinkCounted.current = true;
      recordView.mutate(found.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLink.data]);

  // Keep the address bar describing the current view — section, trust
  // page, search, story and language — so every view is shareable and
  // its canonical URL (seo.ts) is the one in the bar.
  useEffect(() => {
    const params: UrlParams = { lang };
    if (readerId != null) {
      params.story = readerId;
      // The headline is known once the reader article is loaded:
      // the address bar then shows the headline URL. Until then the
      // bar keeps the path the reader arrived on (/news/... or /).
      if (readerArticle) {
        params.storyTitle = readerArticle.title;
        params.storySlug = readerArticle.slug ?? null;
      }
    }
    if (seoOpen) params.page = "seo";
    else if (page) params.page = page;
    else if (searching) params.q = submittedQuery.trim();
    else if (tab !== "front") params.section = tab;
    try {
      window.history.replaceState(null, "", localUrl(params));
    } catch {
      /* history is unavailable in some embedded contexts */
    }
  }, [tab, page, seoOpen, searching, submittedQuery, readerId, lang]);

  // Keep the document head describing the current view — its own
  // title, description, canonical URL, hreflang set and Open Graph /
  // Twitter cards. While a story is open the Reader owns the head (it
  // adds the NewsArticle JSON-LD); when it closes, this effect runs
  // again and restores the view's head.
  useEffect(() => {
    if (readerArticle) return;
    const extra = EXTRA_STRINGS[lang];
    let viewKey: string;
    let params: UrlParams = { lang };
    if (seoOpen) {
      viewKey = "seo";
      params = { ...params, page: "seo" };
    } else if (page) {
      viewKey = page;
      params = { ...params, page };
    } else if (searching) {
      viewKey = "search";
      params = { ...params, q: submittedQuery.trim() };
    } else {
      viewKey = tab;
      if (tab !== "front") params = { ...params, section: tab };
    }
    const view = SEO_VIEWS[viewKey] ?? SEO_VIEWS.front;
    if (!view) return;
    if (lang === "en") {
      applyPageMeta({
        title: view.title,
        description: view.description,
        params,
      });
    } else {
      // Other languages get their own localized title and the portal's
      // localized description; the per-view English description stays
      // on the English edition the hreflang set points back to.
      const label = seoOpen
        ? extra.seoTitle
        : page
          ? pageTitle(extra, page)
          : searching
            ? t.searchLabel
            : (t.nav[viewKey as keyof typeof t.nav] ?? view.title);
      applyPageMeta({
        title: `${label} — The Bangladesh Times`,
        description: t.footerAbout,
        params,
      });
    }
  }, [tab, page, seoOpen, searching, submittedQuery, lang, readerArticle, t]);

  // Story translations for the chosen language: fetched in batches for
  // the stories on screen (the server caches each one, so this is a
  // one-time cost per story per language) and kept in a map the whole
  // page reads through the Ui context.
  const [txMap, setTxMap] = useState<Map<string, ArticleText>>(new Map());
  const txRequested = useRef<Set<string>>(new Set());
  // Whether translations are configured on this deployment at all
  // (OPENAI_API_KEY on the server). Unknown until the first check
  // lands (null) — while unknown the strict English rule below
  // still applies, so a configured deployment never flashes
  // original-language text. When the check says not configured, no
  // translation can ever arrive: English stops hiding untranslated
  // stories and shows them in their original words, exactly like
  // every other language, and no translation request is made.
  const [translationConfigured, setTranslationConfigured] = useState<
    boolean | null
  >(null);
  useEffect(() => {
    let cancelled = false;
    api
      .getFeedStatus({})
      .then((res) => {
        if (!cancelled) setTranslationConfigured(res.translationConfigured);
      })
      .catch(() => {
        /* the check failed: stay unknown and keep the strict rule */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // A story "reads ready" in the chosen language. English is the
  // strict edition: only when it was published in English or its
  // English translation has already arrived — unless translations
  // are not configured on this deployment at all, in which case
  // every story is ready in its original words (nothing can ever
  // arrive to hide behind). In every other language a story is
  // always ready — it shows in its original words until its
  // translation arrives, so switching language can never empty
  // the site.
  const isReady = (a: Article) =>
    lang !== "en" ||
    translationConfigured === false ||
    a.language === lang ||
    txMap.has(`${lang}:${a.id}`);

  // Until a story reads ready (English edition only — see above) it
  // is not shown anywhere on the page: every rendered list below
  // draws from this filtered set, while the raw `articles` still
  // feeds the translation pass, so a hidden story's translation is
  // requested and the story appears the moment it completes. In any
  // other language this filter passes everything through, and the
  // translation pass upgrades stories to their real translation as
  // it completes.
  const visibleArticles = useMemo(
    () => articles.filter(isReady),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articles, lang, txMap],
  );

  // The lead story is a high-visibility slot: in English only stories
  // that already read completely in English can lead the page; in
  // any other language every story may lead (in its original words
  // until translated).
  // Homepage config from Admin → Homepage (getSiteSettings): the
  // featured story leads the hero when set, the section order drives
  // the front-page previews, and the hero count sizes the top grid —
  // but only once the admin has actually saved the config (a saved
  // section list is present); until then the built-in layout applies
  // unchanged, so an untouched panel never reshapes the front page.
  // Original articles carry offset ids in public lists (+1,000,000,000),
  // so a featured original matches on its real id too.
  const homepageConfig = siteSettings.data?.homepage ?? null;
  const homepageSaved = (homepageConfig?.sections.length ?? 0) > 0;
  const hero = useMemo(() => {
    const featuredId = homepageConfig?.featuredArticleId ?? null;
    if (featuredId !== null) {
      const featured = visibleArticles.find(
        (a) => a.id === featuredId || a.id - 1_000_000_000 === featuredId,
      );
      if (featured) return featured;
    }
    return (
      visibleArticles.find((a) => a.imageUrl) ?? visibleArticles[0] ?? null
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleArticles, homepageConfig?.featuredArticleId]);
  const rest = useMemo(
    () =>
      hero
        ? visibleArticles.filter((a) => a.id !== hero.id)
        : visibleArticles,
    [visibleArticles, hero],
  );
  const latestRail = rest.slice(0, 8);
  const gridStories = homepageSaved
    ? rest.slice(0, Math.max(1, (homepageConfig?.heroCount ?? 5) - 1))
    : rest.slice(0, 9);
  const previewOrder = useMemo(() => {
    if (!homepageSaved) return PREVIEW_ORDER;
    const saved = (homepageConfig?.sections ?? [])
      .filter((s) => s.enabled)
      .map((s) => s.key)
      .filter(
        (k): k is SectionKey =>
          (PREVIEW_ORDER as string[]).includes(k) ||
          k in (t.sections as Record<string, string>),
      );
    if (saved.length === 0) return PREVIEW_ORDER;
    // Sections the admin never listed (e.g. added later) keep showing,
    // after the admin's order.
    return [...saved, ...PREVIEW_ORDER.filter((k) => !saved.includes(k))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homepageSaved, homepageConfig?.sections]);
  const bySection = useMemo(() => {
    const map = new Map<string, Article[]>();
    for (const a of visibleArticles) {
      const list = map.get(a.section) ?? [];
      list.push(a);
      map.set(a.section, list);
    }
    return map;
  }, [visibleArticles]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (q.length === 1) {
      setSearchHint(t.searchHint);
      return;
    }
    setSearchHint(null);
    // A new search starts from the full result set: filters left over
    // from the previous view never silently narrow it.
    setSourceFilter(null);
    setTopicFilter(null);
    setSubmittedQuery(searchInput);
  };
  const clearSearch = () => {
    setSearchInput("");
    setSubmittedQuery("");
    setSearchHint(null);
  };
  const pickTab = (key: TabKey) => {
    setTab(key);
    setPage(null);
    setSeoOpen(false);
    setPhotoIndex(null);
    setSourceFilter(null);
    setTopicFilter(null);
    setLiveLimit(60);
    clearSearch();
  };
  const openPage = (key: PageKey) => {
    setPage(key);
    setSeoOpen(false);
    setReaderId(null);
    setPhotoIndex(null);
    window.scrollTo({ top: 0 });
  };
  const openSeo = () => {
    setSeoOpen(true);
    setPage(null);
    setReaderId(null);
    setPhotoIndex(null);
    window.scrollTo({ top: 0 });
  };
  const clearFilters = () => {
    setSourceFilter(null);
    setTopicFilter(null);
  };

  const tickerItems = headlines.data?.articles ?? [];
  // The breaking banner rotates through the freshest wires: stories
  // from the last 3 hours when there are enough of them, otherwise the
  // newest handful overall — up to 10 headlines, one every 10 seconds.
  // Stories the admin flagged as breaking in the panel lead the
  // banner (listBreaking, which also puts the homepage's chosen
  // breaking story first); the freshest wires fill the rest.
  const breakingItems = useMemo(() => {
    // The banner is a high-visibility slot: in English only stories
    // that already read completely in English may appear in it; in
    // any other language every story may appear (in its original
    // words until translated), so the banner is never empty.
    const ready = tickerItems.filter(isReady);
    const flagged = (breaking.data?.articles ?? []).filter(isReady);
    const combined = [
      ...flagged,
      ...ready.filter((a) => !flagged.some((f) => f.id === a.id)),
    ];
    const fresh = combined.filter(
      (a) => Date.now() - new Date(a.publishedAt).getTime() <= 3 * 60 * 60 * 1000,
    );
    return (fresh.length >= 2 ? fresh : combined).slice(0, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickerItems, breaking.data, lang, txMap]);

  // The headline ticker obeys the same rule as every other list: in
  // English a headline whose translation is still on its way does not
  // appear; in any other language it appears in its original words
  // until translated, so the ticker is never empty.
  const tickerShown = tickerItems.filter(isReady);

  // (The translation map itself is declared above, with the hero, so
  // the high-visibility slots can be gated on it.)
  useEffect(() => {
    // Translations are not configured on this deployment: there is
    // nothing to request, and the stories already show in their
    // original words (see isReady above) — requesting would only
    // fail every time.
    if (translationConfigured === false) return;
    const ordered: Article[] = [];
    const seen = new Set<number>();
    for (const a of [
      ...articles,
      ...(headlines.data?.articles ?? []),
      ...(top5.data?.articles ?? []),
      ...(trending.data?.articles ?? []),
      ...(photosFront.data?.articles ?? []),
      ...extraArticles.values(),
    ]) {
      if (!seen.has(a.id)) {
        seen.add(a.id);
        ordered.push(a);
      }
    }
    const fresh = ordered
      .filter(
        (a) =>
          a.language !== lang &&
          !txMap.has(`${lang}:${a.id}`) &&
          !txRequested.current.has(`${lang}:${a.id}`),
      )
      .slice(0, 96)
      .map((a) => a.id);
    if (fresh.length === 0) return;
    // Small batches, three at a time: the stories at the top of the page
    // convert within a second or two instead of waiting on one big batch.
    const chunks: number[][] = [];
    for (let i = 0; i < fresh.length; i += 12) {
      chunks.push(fresh.slice(i, i + 12));
    }
    const runChunk = async (chunk: number[]) => {
      // Ids are marked only when their batch actually launches, and a
      // batch's results are applied even when this effect run has since
      // been superseded by a newer one. The previous version marked
      // every id up front and dropped in-flight results on cleanup:
      // the first finished batch re-rendered the page, the cleanup
      // discarded the batches still in flight, and their stories —
      // marked as requested but never retried — stayed hidden for the
      // rest of the visit.
      const ids = chunk.filter(
        (id) => !txRequested.current.has(`${lang}:${id}`),
      );
      if (ids.length === 0) return;
      for (const id of ids) txRequested.current.add(`${lang}:${id}`);
      try {
        const res = await api.translateArticles({ lang, ids });
        if (res.translations.length === 0) {
          // Nothing came back: un-mark the batch so the next pass (a
          // language switch, a refresh, new data) asks again instead of
          // leaving the stories hidden forever.
          for (const id of ids) txRequested.current.delete(`${lang}:${id}`);
          return;
        }
        const returned = new Set(res.translations.map((tr) => tr.id));
        for (const id of ids) {
          if (!returned.has(id)) txRequested.current.delete(`${lang}:${id}`);
        }
        setTxMap((prev) => {
          const next = new Map(prev);
          for (const tr of res.translations) {
            next.set(`${lang}:${tr.id}`, {
              title: tr.title,
              description: tr.description,
              topic: tr.topic,
              author: null,
            });
          }
          return next;
        });
      } catch {
        // Translation failed: in English the stories stay hidden
        // (never the original text), and un-marking the batch lets
        // the next language switch or refresh retry it. In any other
        // language the stories are already showing in their original
        // words, so the retry only upgrades them to a real
        // translation when it succeeds.
        for (const id of ids) txRequested.current.delete(`${lang}:${id}`);
      }
    };
    void (async () => {
      for (let i = 0; i < chunks.length; i += 3) {
        await Promise.all(chunks.slice(i, i + 3).map(runChunk));
      }
    })();
  }, [lang, articles, headlines.data, top5.data, trending.data, photosFront.data, extraArticles, txMap, translationConfigured]);

  const uiValue = useMemo<UiValue>(
    () => ({
      lang,
      t,
      text: (a) => {
        if (a.language === lang) {
          return {
            title: a.title,
            description: a.description,
            topic: a.topic,
            author: a.author,
          };
        }
        const translated = txMap.get(`${lang}:${a.id}`);
        if (translated) {
          // Bylines are not part of the translation cache: a byline
          // stands as printed, except that a Bangla-script byline
          // never prints outside the Bangla edition.
          const author =
            a.author && lang !== "bn" && containsBangla(a.author)
              ? null
              : a.author;
          // C8 (Batch C): a translation row whose title or
          // description came back empty used to blank the story's
          // summary entirely, even though the original words exist
          // — in every language except English, fall back per field
          // to the original text (English keeps the strict rule:
          // never the original words in the wrong language).
          if (lang === "en") return { ...translated, author };
          return {
            title: translated.title || a.title,
            description: translated.description || a.description,
            topic: translated.topic ?? a.topic,
            author,
          };
        }
        // No translation yet. In English the story is filtered out
        // of every list before it can render, and this fallback is
        // empty text as a second line of defence — never the original
        // words in the wrong language, and no placeholder either.
        // That strict rule does not apply when translations are not
        // configured at all: then the original words are all there
        // is, and the story shows in them (see isReady above).
        // In every other language the story shows in its original
        // words (almost always English) until its translation
        // arrives — a language switch must never empty the site.
        // A Bangla-script byline never prints outside the Bangla
        // edition, same as in the translated branch.
        if (lang === "en" && translationConfigured !== false) {
          return { title: "", description: "", topic: null, author: null };
        }
        return {
          title: a.title,
          description: a.description,
          topic: a.topic,
          author:
            a.author && lang !== "bn" && containsBangla(a.author)
              ? null
              : a.author,
        };
      },
      // English: only stories published in English or already
      // translated into English may show — unless translations are
      // not configured at all, in which case every story shows in
      // its original words. Every other language: every story
      // shows, in its original words until translated.
      ready: (a) =>
        lang !== "en" ||
        translationConfigured === false ||
        a.language === lang ||
        txMap.has(`${lang}:${a.id}`),
      source: (name) => sourceLabel(name, lang),
      siteMode,
    }),
    [lang, t, txMap, siteMode, translationConfigured],
  );

  // Maintenance mode: the public site is replaced entirely by the
  // red maintenance notice — no news, no footer, no reader. (All
  // hooks above have run, so this early return is safe.)
  if (siteMode === "maintenance") {
    return (
      <UiContext.Provider value={uiValue}>
        <MaintenanceScreen />
      </UiContext.Provider>
    );
  }

  return (
    <UiContext.Provider value={uiValue}>
    <div
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      dir={RTL_LANGS.has(lang) ? "rtl" : "ltr"}
      lang={lang}
    >
      {/* Site-mode banner: red, names the active mode (Under Attack /
          Frozen). Maintenance never reaches here — see above. */}
      <SiteModeBanner mode={siteMode} lang={lang} />
      {/* Supporter toast: names the newest real SupportKori supporter
          for a few seconds, then dismisses itself. */}
      <SupporterToast />
      {/* Breaking news banner */}
      {breakingItems.length > 0 ? (
        <BreakingBanner items={breakingItems} onOpen={openArticle} />
      ) : null}

      {/* Dateline bar */}
      <div className="border-b border-[var(--border)] pt-safe">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-xs text-[var(--dim)] sm:px-6">
          <p className="tabular-nums">
            {liveUtcDateTime(lang, now)} · {t.dhakaEdition}
          </p>
          <p className="flex flex-wrap items-center gap-2">
            {main.data?.lastUpdated ? (
              <span className="mr-1">
                {t.updated} {timeAgo(main.data.lastUpdated, t)}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending || siteMode === "freeze"}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-2)]/60 bg-[var(--surface)] py-1 pl-1 pr-3 text-xs font-semibold text-[var(--text)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-all hover:border-[var(--accent-2)] hover:text-[var(--accent-2)] disabled:opacity-60"
              aria-label={t.refreshAria}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-2)] text-white">
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={refresh.isPending ? "animate-spin" : ""}
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
              </span>
              {refresh.isPending ? t.updating : t.refresh}
            </button>
            <ThemeToggle />
            <LanguageMenu lang={lang} onChange={changeLang} />
          </p>
        </div>
      </div>

      {/* The prayer times no longer sit at the top of the page: they
          live down in The Morning Briefing section (PrayerStrip is
          rendered inside NewsletterSignup), alongside the briefing. */}

      {/* Masthead — the reader's own "The Bangladesh Times" wordmark,
          colours and letterforms untouched; on a light panel in dark
          mode so the deep green keeps its contrast. The logo URL set in
          Admin → Settings replaces the bundled wordmark when one is set. */}
      <header className="mx-auto max-w-6xl px-4 sm:px-6">
        <h1 className="pb-2 pt-5">
          <span className="sr-only">The Bangladesh Times</span>
          <img
            src={siteSettings.data?.logoUrl ?? wordmarkColor}
            alt=""
            fetchPriority="high"
            width={1152}
            height={154}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="brand-panel mx-auto block h-auto w-full max-w-xl"
          />
        </h1>
        <p className="pb-3 text-center text-xs uppercase tracking-[0.25em] text-[var(--dim)]">
          {t.tagline}
        </p>
        {/* The wordmark's own colours, drawn as a rule: green · red · green. */}
        <div
          aria-hidden="true"
          className="mb-4 flex h-[3px] overflow-hidden rounded-full"
        >
          <span className="flex-1 bg-[var(--accent-2)]" />
          <span className="flex-[2] bg-[var(--accent)]" />
          <span className="flex-1 bg-[var(--accent-2)]" />
        </div>
      </header>

      {/* Headline ticker */}
      {tickerShown.length > 0 ? (
        <div
          className="overflow-hidden border-y-2 border-[var(--text)] bg-[var(--surface)]"
          aria-label={t.latestHeadlines}
        >
          <div className="ticker-track flex w-max items-center gap-10 py-3 pl-4">
            {[...tickerShown, ...tickerShown].map((a, i) => (
              <span
                key={`${a.id}-${i}`}
                className="flex items-center gap-3 whitespace-nowrap text-base sm:text-lg"
                aria-hidden={i >= tickerShown.length}
              >
                <span className="font-bold tabular-nums text-[var(--accent)]">
                  {clockTime(a.publishedAt, lang)}
                </span>
                <span className="font-news font-bold leading-snug">{uiValue.text(a).title}</span>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                />
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Markets ticker */}
      <MarketsTicker />

      {/* Section nav + search */}
      <div className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]">
        <nav
          className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-2 sm:px-4"
          aria-label={t.sectionsAria}
        >
          {NAV.map((item) => {
            const active = !searching && !page && tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => pickTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center whitespace-nowrap px-3 py-2.5 text-sm ${
                  active
                    ? "font-bold text-[var(--accent)] underline decoration-2 underline-offset-8"
                    : "font-medium text-[var(--text)]"
                }`}
              >
                {item.key === "live" ? (
                  <span
                    className="live-dot mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                    aria-hidden="true"
                  />
                ) : null}
                {t.nav[item.key]}
              </button>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
        {page ? (
          <InfoPage page={page} onBack={() => setPage(null)} />
        ) : seoOpen ? (
          <SeoFilesPage onBack={() => setSeoOpen(false)} />
        ) : (
          <>
        <form
          onSubmit={submitSearch}
          className="flex items-center gap-2 pt-4"
          role="search"
        >
          <label htmlFor="news-search" className="sr-only">
            {t.searchLabel}
          </label>
          <input
            id="news-search"
            type="search"
            {...FIELDS.searchArticles.query}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="min-h-11 flex-1 border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--text)] placeholder:text-[var(--dim)]"
          />
          <button
            type="submit"
            className="min-h-11 bg-[var(--text)] px-4 text-sm font-bold uppercase tracking-wider text-[var(--bg)]"
          >
            {t.search}
          </button>
          {searching ? (
            <button
              type="button"
              onClick={clearSearch}
              className="min-h-11 border border-[var(--border)] px-3 text-sm font-semibold"
            >
              {t.clear}
            </button>
          ) : null}
        </form>

        {searchHint ? (
          <p className="mt-2 text-sm text-[var(--dim)]">{searchHint}</p>
        ) : null}


        {/* Body states */}
        {main.isPending ? (
          <div className="py-20 text-center" role="status">
            <p className="font-news text-2xl italic text-[var(--dim)]">
              {t.loadingTitle}
            </p>
            <p className="mt-2 text-sm text-[var(--dim)]">{t.loadingSub}</p>
          </div>
        ) : visibleArticles.length === 0 ? (
          <div className="py-20 text-center">
            <p className="font-news text-2xl font-bold">
              {filtersActive
                ? t.emptyFilterTitle
                : searching
                  ? fill(t.emptySearchTitle, { query: submittedQuery.trim() })
                  : isSaved
                    ? t.emptySavedTitle
                    : isHistory
                      ? t.emptyHistoryTitle
                      : isPhotos
                        ? t.emptyPhotosTitle
                        : isLive
                          ? t.emptyLiveTitle
                          : isArchive
                            ? t.emptyArchiveTitle
                            : t.emptyDefaultTitle}
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--dim)]">
              {filtersActive
                ? t.emptyFilterSub
                : searching
                  ? t.emptySearchSub
                  : isSaved
                    ? t.emptySavedSub
                    : isHistory
                      ? t.emptyHistorySub
                      : isPhotos
                        ? t.emptyPhotosSub
                        : isLive
                          ? t.emptyLiveSub
                          : isArchive
                            ? t.emptyArchiveSub
                            : t.emptyDefaultSub}
            </p>
            {filtersActive ? (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 min-h-11 bg-[var(--text)] px-5 text-sm font-bold uppercase tracking-wider text-[var(--bg)]"
              >
                {t.clearFilters}
              </button>
            ) : !searching && !isSaved && !isHistory && !isPhotos && !isArchive && !isLive ? (
              <button
                type="button"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
                className="mt-4 min-h-11 bg-[var(--text)] px-5 text-sm font-bold uppercase tracking-wider text-[var(--bg)] disabled:opacity-50"
              >
                {refresh.isPending ? t.updating : t.refreshWires}
              </button>
            ) : null}
          </div>
        ) : searching ? (
          <section className="pt-6" aria-label={fill(t.resultsFor, { query: submittedQuery.trim() })}>
            <h2 className="font-news text-2xl font-black">
              {fill(t.resultsFor, { query: submittedQuery.trim() })}
            </h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {fill(t.resultsSub, {
                count: visibleArticles.length,
                word:
                  visibleArticles.length === 1 ? t.storyWord : t.storiesWord,
              })}
            </p>
            <FilterBar
              sources={filterOptions.data?.sources ?? []}
              topics={filterOptions.data?.topics ?? []}
              source={sourceFilter}
              topic={topicFilter}
              onSource={setSourceFilter}
              onTopic={setTopicFilter}
            />
            <div className="mt-2">
              {visibleArticles.map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : isLive ? (
          <section className="pt-6" aria-label={t.liveBlog}>
            <div className="flex flex-wrap items-center gap-3 border-b-2 border-[var(--text)] pb-2">
              <span
                className="live-dot inline-block h-3 w-3 shrink-0 rounded-full bg-[var(--accent)]"
                aria-hidden="true"
              />
              <h2 className="font-news text-3xl font-black">{t.liveBlog}</h2>
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                {t.rollingCoverage}
              </span>
            </div>
            <p className="mt-2 text-sm text-[var(--dim)]">
              {fill(t.liveIntro, {
                count: main.data?.total ?? articles.length,
                word:
                  (main.data?.total ?? articles.length) === 1
                    ? t.updateWord
                    : t.updatesWord,
              })}
            </p>
            <ol className="mt-2">
              {visibleArticles.map((a) => (
                <li
                  key={a.id}
                  className="flex gap-3 border-b border-[var(--border)] py-4 last:border-b-0 sm:gap-4"
                >
                  <div className="w-[4.5rem] shrink-0 pt-0.5 text-right sm:w-24">
                    <p className="text-sm font-bold text-[var(--accent)]">
                      {clockTime(a.publishedAt, lang)}
                    </p>
                    <p className="text-[11px] leading-tight text-[var(--dim)]">
                      {timeAgo(a.publishedAt, t)}
                    </p>
                  </div>
                  <div className="relative min-w-0 flex-1 border-l border-[var(--border)] pl-3 sm:pl-4">
                    <span
                      className="absolute -left-[5px] top-2 h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => openArticle(a)}
                      className="block w-full text-left"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--dim)]">
                        {sectionLabel(t, a.section)} · {sourceLabel(a.source, lang)}
                      </p>
                      <h3 className="font-news mt-0.5 text-lg font-bold leading-snug text-[var(--text)]">
                        {uiValue.text(a).title}
                      </h3>
                      {uiValue.text(a).description ? (
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">
                          {uiValue.text(a).description}
                        </p>
                      ) : null}
                    </button>
                    <div className="mt-1 flex items-center justify-end">
                      <ShareButton article={a} />
                      <BookmarkButton article={a} onToggle={onToggle} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {(main.data?.total ?? 0) > articles.length && liveLimit < 1500 ? (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => setLiveLimit((n) => Math.min(1500, n + 60))}
                  className="min-h-11 border border-[var(--text)] px-5 text-sm font-bold uppercase tracking-wider"
                >
                  {EXTRA_STRINGS[lang].showOlder}
                </button>
              </div>
            ) : null}
          </section>
        ) : isSaved ? (
          <section className="pt-6" aria-label={t.nav.saved}>
            <h2 className="font-news border-b-2 border-[var(--text)] pb-2 text-3xl font-black">
              {t.nav.saved}
            </h2>
            <div>
              {visibleArticles.map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : isHistory ? (
          <section className="pt-6" aria-label={t.nav.history}>
            <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-[var(--text)] pb-2">
              <h2 className="font-news text-3xl font-black">{t.nav.history}</h2>
              <button
                type="button"
                onClick={() => clearHistory.mutate()}
                disabled={clearHistory.isPending}
                className="min-h-9 border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
                aria-label={t.clearHistoryAria}
              >
                {clearHistory.isPending ? t.clearing : t.clearHistoryBtn}
              </button>
            </div>
            <p className="mt-2 text-sm text-[var(--dim)]">{t.historyIntro}</p>
            <div>
              {visibleArticles.map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : isPhotos ? (
          <section className="pt-6" aria-label={t.photoOfDay}>
            <h2 className="font-news border-b-2 border-[var(--text)] pb-2 text-3xl font-black">
              {t.photoOfDay}
            </h2>
            <p className="mt-2 text-sm text-[var(--dim)]">{t.photosIntro}</p>
            {(() => {
              const [leadPhoto, ...otherPhotos] = visibleArticles;
              if (!leadPhoto) return null;
              return (
                <>
                  <figure className="mt-4">
                    <button
                      type="button"
                      onClick={() => openPhoto(leadPhoto)}
                      className="block w-full text-left"
                      aria-label={fill(t.viewPhoto, { title: uiValue.text(leadPhoto).title })}
                    >
                      <StoryImage
                        src={leadPhoto.imageUrl}
                        alt={uiValue.text(leadPhoto).title}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </button>
                    <figcaption className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] py-3">
                      <div className="min-w-0">
                        <p className="font-news text-lg font-bold leading-snug">
                          {uiValue.text(leadPhoto).title}
                        </p>
                        <p className="mt-0.5 text-xs tracking-wide text-[var(--dim)]">
                          <span className="font-semibold text-[var(--accent)]">
                            {sourceLabel(leadPhoto.source, lang)}
                          </span>
                          {"  ·  "}
                          {timeAgo(leadPhoto.publishedAt, t)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <ShareButton article={leadPhoto} />
                        <BookmarkButton article={leadPhoto} onToggle={onToggle} />
                      </div>
                    </figcaption>
                  </figure>
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {otherPhotos.map((a) => (
                      <figure key={a.id}>
                        <button
                          type="button"
                          onClick={() => openPhoto(a)}
                          className="block w-full text-left"
                          aria-label={fill(t.viewPhoto, { title: uiValue.text(a).title })}
                        >
                          <StoryImage
                            src={a.imageUrl}
                            alt=""
                            className="aspect-[4/3] w-full object-cover"
                          />
                          <span className="font-news mt-1.5 line-clamp-2 block text-sm font-bold leading-snug">
                            {uiValue.text(a).title}
                          </span>
                          <span className="mt-0.5 block text-[11px] tracking-wide text-[var(--dim)]">
                            {sourceLabel(a.source, lang)} · {timeAgo(a.publishedAt, t)}
                          </span>
                        </button>
                      </figure>
                    ))}
                  </div>
                </>
              );
            })()}
          </section>
        ) : isArchive ? (
          <section className="pt-6" aria-label={t.nav.archive}>
            <h2 className="font-news border-b-2 border-[var(--text)] pb-2 text-3xl font-black">
              {t.nav.archive}
            </h2>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="archive-date"
                  className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--dim)]"
                >
                  {t.pickDay}
                </label>
                <input
                  id="archive-date"
                  type="date"
                  value={archiveDate}
                  // C8 (Batch C): the picker stopped at 60 days back
                  // while the archive itself keeps the newest 50,000
                  // stories with no day limit — a year back now.
                  min={dhakaDateString(-365)}
                  max={dhakaDateString()}
                  onChange={(e) => {
                    if (e.target.value) setArchiveDate(e.target.value);
                  }}
                  className="mt-1 block min-h-11 border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--text)]"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setArchiveDate(dhakaDateString())}
                  className="min-h-11 border border-[var(--border)] px-3 text-sm font-semibold"
                >
                  {t.today}
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveDate(dhakaDateString(-1))}
                  className="min-h-11 border border-[var(--border)] px-3 text-sm font-semibold"
                >
                  {t.yesterday}
                </button>
              </div>
            </div>
            <p className="mt-3 text-sm text-[var(--dim)]">
              {fill(t.archiveIntro, {
                date: longDhakaDate(archiveDate, lang),
                count: main.data?.total ?? articles.length,
                word:
                  (main.data?.total ?? articles.length) === 1
                    ? t.storyWord
                    : t.storiesWord,
              })}
            </p>
            <div>
              {visibleArticles.map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
          </section>
        ) : tab === "front" ? (
          <>
            {/* House ad: homepage top */}
            <HouseAd slots={["homepage-top"]} />
            {/* Front page: hero + latest rail */}
            <div className="grid gap-8 pt-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                {hero ? (
                  <article>
                    <button type="button" onClick={() => openArticle(hero)} className="block w-full text-left">
                      <StoryImage
                        src={hero.imageUrl}
                        alt=""
                        className="aspect-[16/9] w-full object-cover"
                      />
                      <div className="mt-4">
                        <Kicker article={hero} />
                      </div>
                      <h2 className="font-news mt-1 text-3xl font-black leading-tight sm:text-[2.6rem] sm:leading-[1.1]">
                        {uiValue.text(hero).title}
                      </h2>
                      {uiValue.text(hero).description ? (
                        <p className="font-news mt-3 text-lg leading-relaxed text-[var(--dim)]">
                          {uiValue.text(hero).description}
                        </p>
                      ) : null}
                    </button>
                    <div className="mt-3 flex items-center justify-between border-b border-[var(--border)] pb-4">
                      <Meta article={hero} />
                      <div className="flex items-center">
                        <ShareButton article={hero} />
                        <BookmarkButton article={hero} onToggle={onToggle} />
                      </div>
                    </div>
                  </article>
                ) : null}

                {/* Top stories grid with an in-feed ad */}
                <div className="mt-6 grid gap-x-6 sm:grid-cols-2">
                  {gridStories.slice(0, 4).map((a) => (
                    <StoryCard key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
                  ))}
                  {/* House ad: homepage middle / between sections */}
                  <div className="sm:col-span-2">
                    <HouseAd slots={["homepage-middle", "between-sections"]} />
                  </div>
                  {gridStories.slice(4).map((a) => (
                    <StoryCard key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
                  ))}
                </div>
              </div>

              {/* Latest rail */}
              <aside className="lg:border-l lg:border-[var(--border)] lg:pl-6" aria-label={t.theLatest}>
                <h2 className="border-b-2 border-[var(--text)] pb-2 text-xs font-bold uppercase tracking-[0.2em]">
                  {t.theLatest}
                </h2>
                <div>
                  {latestRail.map((a) => (
                    <div key={a.id} className="border-b border-[var(--border)] py-3 last:border-b-0">
                      <p className="text-xs font-bold text-[var(--accent)]">
                        {clockTime(a.publishedAt, lang)} · {sourceLabel(a.source, lang)}
                      </p>
                      <button type="button" onClick={() => openArticle(a)} className="mt-0.5 text-left">
                        <span className="font-news text-[17px] font-bold leading-snug">
                          {uiValue.text(a).title}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
                {/* House ad: sidebar */}
                <HouseAd slots={["sidebar"]} />
              </aside>
            </div>

            {/* Today's Top 5 digest — gated to stories that already read
                completely in the chosen language */}
            {(top5.data?.articles ?? []).filter((a) => uiValue.ready(a)).slice(0, 5).length > 0 ? (
              <section
                className="mt-10 border-2 border-[var(--text)] bg-[var(--surface)] p-5"
                aria-label={t.top5Title}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-news text-2xl font-black">{t.top5Title}</h2>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--dim)]">
                    {t.top5Kicker}
                  </p>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">{t.top5Intro}</p>
                <ol className="mt-3 divide-y divide-[var(--border)]">
                  {(top5.data?.articles ?? []).filter((a) => uiValue.ready(a)).slice(0, 5).map((a, i) => (
                    <li key={a.id} className="flex items-start gap-3 py-3">
                      <span
                        className="font-news w-9 shrink-0 text-4xl font-black leading-none text-[var(--accent-2)]"
                        aria-hidden="true"
                      >
                        {i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => openArticle(a)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <h3 className="font-news text-lg font-bold leading-snug text-[var(--text)]">
                          {uiValue.text(a).title}
                        </h3>
                        {uiValue.text(a).description ? (
                          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">
                            {uiValue.text(a).description}
                          </p>
                        ) : null}
                        <p className="mt-1 text-xs tracking-wide text-[var(--dim)]">
                          <span className="font-semibold text-[var(--accent)]">
                            {sourceLabel(a.source, lang)}
                          </span>
                          {"  ·  "}
                          {timeAgo(a.publishedAt, t)}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-start">
                        <BookmarkButton article={a} onToggle={onToggle} />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {/* Section previews — order from Admin → Homepage when the
                admin saved one, otherwise the built-in order. */}
            {previewOrder.map((key) => {
              const items = bySection.get(key) ?? [];
              if (items.length < 3) return null;
              const [lead, ...headlinesOnly] = items;
              if (!lead) return null;
              return (
                <section key={key} className="mt-10 border-t-2 border-[var(--text)] pt-4" aria-label={sectionLabel(t, key)}>
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-news text-2xl font-black">{sectionLabel(t, key)}</h2>
                    <button
                      type="button"
                      onClick={() => pickTab(key)}
                      className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]"
                    >
                      {fill(t.moreLink, { section: sectionLabel(t, key) })}
                    </button>
                  </div>
                  <div className="mt-3 grid gap-x-8 lg:grid-cols-2">
                    <article>
                      <button type="button" onClick={() => openArticle(lead)} className="block text-left">
                        <StoryImage src={lead.imageUrl} alt="" className="aspect-[16/9] w-full object-cover" />
                        <h3 className="font-news mt-2 text-2xl font-bold leading-tight">{uiValue.text(lead).title}</h3>
                        {uiValue.text(lead).description ? (
                          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">
                            {uiValue.text(lead).description}
                          </p>
                        ) : null}
                      </button>
                      <div className="mt-2">
                        <Meta article={lead} />
                      </div>
                    </article>
                    <div>
                      {headlinesOnly.slice(0, 4).map((a) => (
                        <HeadlineRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
                      ))}
                    </div>
                  </div>
                </section>
              );
            })}

            {/* Photo of the Day — never the lead story itself: the
                front page's first story (and the hero actually shown)
                are excluded, and in English the slot is gated to
                stories that already read completely in English. */}
            {(() => {
              const leadPhoto = (photosFront.data?.articles ?? []).find(
                (a) =>
                  a.id !== articles[0]?.id &&
                  a.id !== hero?.id &&
                  uiValue.ready(a),
              );
              if (!leadPhoto) return null;
              return (
                <section
                  className="mt-10 border-t-2 border-[var(--text)] pt-4"
                  aria-label={t.photoOfDay}
                >
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-news text-2xl font-black">{t.photoOfDay}</h2>
                    <button
                      type="button"
                      onClick={() => pickTab("photos")}
                      className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]"
                    >
                      {t.galleryLink}
                    </button>
                  </div>
                  <figure className="mt-3">
                    <button
                      type="button"
                      onClick={() => pickTab("photos")}
                      className="block w-full text-left"
                      aria-label={fill(t.viewPhoto, { title: uiValue.text(leadPhoto).title })}
                    >
                      <StoryImage
                        src={leadPhoto.imageUrl}
                        alt={uiValue.text(leadPhoto).title}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </button>
                    <figcaption className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] py-3">
                      <div className="min-w-0">
                        <p className="font-news text-lg font-bold leading-snug">
                          {uiValue.text(leadPhoto).title}
                        </p>
                        <p className="mt-0.5 text-xs tracking-wide text-[var(--dim)]">
                          <span className="font-semibold text-[var(--accent)]">
                            {sourceLabel(leadPhoto.source, lang)}
                          </span>
                          {"  ·  "}
                          {timeAgo(leadPhoto.publishedAt, t)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <ShareButton article={leadPhoto} />
                        <BookmarkButton article={leadPhoto} onToggle={onToggle} />
                      </div>
                    </figcaption>
                  </figure>
                </section>
              );
            })()}

            {/* Most Read — same translation gate as the Top 5 */}
            {(trending.data?.articles ?? []).filter((a) => uiValue.ready(a)).length > 0 ? (
              <section className="mt-10 border-t-2 border-[var(--text)] pt-4" aria-label={t.mostRead}>
                <h2 className="font-news text-2xl font-black">{t.mostRead}</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">{t.mostReadIntro}</p>
                <ol className="mt-2 grid gap-x-8 lg:grid-cols-2">
                  {(trending.data?.articles ?? []).filter((a) => uiValue.ready(a)).map((a, i) => (
                    <li
                      key={a.id}
                      className="flex items-start gap-3 border-b border-[var(--border)] py-3"
                    >
                      <span
                        className="font-news w-8 shrink-0 text-3xl font-black leading-none text-[var(--accent-2)]"
                        aria-hidden="true"
                      >
                        {i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => openArticle(a)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <h3 className="font-news text-[17px] font-bold leading-snug text-[var(--text)]">
                          {uiValue.text(a).title}
                        </h3>
                        <p className="mt-1 text-xs tracking-wide text-[var(--dim)]">
                          <span className="font-semibold text-[var(--accent)]">
                            {sourceLabel(a.source, lang)}
                          </span>
                          {"  ·  "}
                          {timeAgo(a.publishedAt, t)}
                          {a.views > 0
                            ? `  ·  ${a.views} ${a.views === 1 ? t.readWord : t.readsWord}`
                            : ""}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-start">
                        <ShareButton article={a} />
                        <BookmarkButton article={a} onToggle={onToggle} />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </>
        ) : (
          /* Section page */
          <section className="pt-6" aria-label={sectionLabel(t, tab)}>
            <h2 className="font-news border-b-2 border-[var(--text)] pb-2 text-3xl font-black sm:text-4xl">
              {sectionLabel(t, tab)}
            </h2>
            <FilterBar
              sources={filterOptions.data?.sources ?? []}
              topics={filterOptions.data?.topics ?? []}
              source={sourceFilter}
              topic={topicFilter}
              onSource={setSourceFilter}
              onTopic={setTopicFilter}
            />
            {filtersActive ? (
              <p className="mt-3 text-sm text-[var(--dim)]">
                {visibleArticles.length}{" "}
                {visibleArticles.length === 1 ? t.storyWord : t.storiesWord}
                {sourceFilter ? (
                  <>
                    {" "}
                    {t.fromWord}{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {sourceFilter}
                    </span>
                  </>
                ) : null}
                {topicFilter ? (
                  <>
                    {" "}
                    {t.onWord}{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {topicFilter}
                    </span>
                  </>
                ) : null}
                .
              </p>
            ) : null}
            {hero ? (
              <article className="border-b border-[var(--border)] py-5">
                <button type="button" onClick={() => openArticle(hero)} className="block w-full text-left">
                  <StoryImage src={hero.imageUrl} alt="" className="aspect-[16/9] w-full object-cover" />
                  <h3 className="font-news mt-3 text-2xl font-black leading-tight sm:text-3xl">
                    {uiValue.text(hero).title}
                  </h3>
                  {uiValue.text(hero).description ? (
                    <p className="mt-2 max-w-3xl text-base leading-relaxed text-[var(--dim)]">
                      {uiValue.text(hero).description}
                    </p>
                  ) : null}
                </button>
                <div className="mt-2 flex items-center justify-between">
                  <Meta article={hero} />
                  <div className="flex items-center">
                    <ShareButton article={hero} />
                    <BookmarkButton article={hero} onToggle={onToggle} />
                  </div>
                </div>
              </article>
            ) : null}
            <div>
              {rest.slice(0, 5).map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
            <div>
              {rest.slice(5).map((a) => (
                <ThumbRow key={a.id} article={a} onOpen={openArticle} onToggle={onToggle} />
              ))}
            </div>
          </section>
        )}

        {!searching && !main.isPending && !main.isError ? (
          <NewsletterSignup />
        ) : null}
          </>
        )}
      </main>

      {/* Footer */}
      <SiteFooter
        onOpenPage={openPage}
        onOpenSeo={openSeo}
        onOpenDeveloper={() => setDeveloperOpen(true)}
        page={page}
        seoOpen={seoOpen}
        lastUpdated={main.data?.lastUpdated ?? null}
        total={main.data?.total ?? 0}
        showEditionCount={
          !searching && !isSaved && !isHistory && !isLive && !filtersActive
        }
        socialLinks={siteSettings.data?.socialLinks ?? null}
      />



      {readerArticle && isReady(readerArticle) ? (
        <Reader
          article={readerArticle}
          more={readerMore}
          onClose={() => setReaderId(null)}
          onOpen={openArticle}
          onToggle={onToggle}
          onRelated={registerRelated}
          footer={
            <SiteFooter
              onOpenPage={openPage}
              onOpenSeo={openSeo}
              onOpenDeveloper={() => setDeveloperOpen(true)}
              page={page}
              seoOpen={seoOpen}
              lastUpdated={main.data?.lastUpdated ?? null}
              total={main.data?.total ?? 0}
              showEditionCount={
                !searching && !isSaved && !isHistory && !isLive && !filtersActive
              }
              socialLinks={siteSettings.data?.socialLinks ?? null}
            />
          }
        />
      ) : null}

      {isPhotos && photoIndex != null ? (
        <PhotoLightbox
          photos={visibleArticles}
          index={Math.min(photoIndex, Math.max(0, visibleArticles.length - 1))}
          onClose={() => setPhotoIndex(null)}
          onNavigate={setPhotoIndex}
          onRead={(a) => {
            setPhotoIndex(null);
            openArticle(a);
          }}
        />
      ) : null}

      {developerOpen ? (
        <DeveloperCard onClose={() => setDeveloperOpen(false)} />
      ) : null}
    </div>
    </UiContext.Provider>
  );
}
