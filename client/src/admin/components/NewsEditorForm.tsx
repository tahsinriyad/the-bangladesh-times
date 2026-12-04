// News editor form — bilingual original-story editor (worker C).
// Used by the NewsEditor page (client/src/admin/pages/NewsEditor.tsx).
// One set of fields edits one language at a time: the Bangla/English
// switcher swaps which language's title / summary / body is on screen,
// and both versions are kept in state so nothing is lost by switching.
// The linked-translation selector pairs this story with its same-story
// version in the other language (candidates from adminListArticles,
// the linked story's title resolved via adminGetArticle when needed).
//
// RSS stories are READ-ONLY here: every content field is disabled and
// only the four flags (featured / breaking / hidden / archived) can
// change, via adminSetArticleFlag — the same rule NewsList enforces.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy. When worker
// A lands, remove the cast and use `api.adminCreateOriginal(...)`
// etc. directly. The save payload sends both the schema's field names
// (title / summary / body / imageUrl / author / seoTitle /
// seoDescription / linkedId / scheduledAt) and the NewsEditor page's
// per-language split (titleEn / titleBn / bodyEn / bodyBn /
// summaryEn / summaryBn), so whichever shape the server action
// accepts is covered.
//
// Gaps the server must still settle (not faked here):
// - `topic` has no column on `original_articles` (only the RSS
//   `articles` table has one); the form sends `topic` in the payload
//   and leaves the mapping to the server (e.g. a tag).
// - `approved` is a workflow status used by this form and the
//   NewsEditor/NewsList pages, but the DB status enum in
//   server/src/schema.ts lists only draft / pending / published /
//   scheduled / archived / trashed; the server must accept or map it.
// - `featured` / `breaking` have no columns on `original_articles`
//   either; the form sends them with the save payload exactly like
//   NewsEditor/NewsList do, and the server persists them (overrides
//   table or columns).

import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../api";

export type NewsEditorFormStatus =
  | "draft"
  | "pending"
  | "approved"
  | "published"
  | "archived"
  | "scheduled";

export type NewsEditorFormLang = "en" | "bn";

/** A story as the form understands it. Fields are optional so the form
 *  accepts rows from adminGetArticle (original shape), adminListArticles
 *  (list shape) and the NewsEditor page's OriginalArticle alike. */
export interface NewsEditorFormArticle {
  id: number;
  kind?: "rss" | "original";
  title?: string | null;
  titleEn?: string | null;
  titleBn?: string | null;
  summary?: string | null;
  summaryEn?: string | null;
  summaryBn?: string | null;
  body?: string | null;
  bodyEn?: string | null;
  bodyBn?: string | null;
  section?: string | null;
  topic?: string | null;
  language?: string | null;
  status?: string | null;
  author?: string | null;
  authorName?: string | null;
  imageUrl?: string | null;
  slug?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  linkedId?: number | null;
  /** ISO string (adminGetArticle) or epoch ms (DB timestamp_ms). */
  scheduledAt?: string | number | null;
  featured?: boolean | null;
  breaking?: boolean | null;
  hidden?: boolean | null;
  archived?: boolean | null;
}

export interface LinkCandidate {
  id: number;
  title: string;
  language?: string | null;
}

export interface AssigneeOption {
  id: string;
  name: string;
  email?: string;
}

interface NewsEditorFormApi {
  adminGetArticle: (args: {
    token: string;
    id: number;
  }) => Promise<{ article: NewsEditorFormArticle }>;
  adminCreateOriginal: (args: {
    token: string;
    [key: string]: unknown;
  }) => Promise<{ article?: NewsEditorFormArticle; id?: number }>;
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    [key: string]: unknown;
  }) => Promise<{ article?: NewsEditorFormArticle }>;
  adminListArticles: (args: {
    token: string;
    kind?: "all" | "rss" | "original";
    search?: string;
    page?: number;
  }) => Promise<{
    articles: { id: number; title: string; language?: string | null }[];
    total?: number;
  }>;
  adminSetArticleFlag: (args: {
    token: string;
    articleId: number;
    flag: "hidden" | "featured" | "breaking" | "archived";
    value: boolean;
  }) => Promise<{ ok?: boolean }>;
  adminAssignStory: (args: {
    token: string;
    articleId: number;
    assignee: string;
    note?: string;
  }) => Promise<{ ok?: boolean }>;
  adminInternalNotes: (args: {
    token: string;
    articleId: number;
    note?: string;
  }) => Promise<{ notes?: string; note?: string }>;
}

const admin = api as unknown as NewsEditorFormApi;

export const NEWS_EDITOR_SECTIONS = [
  "National",
  "Politics",
  "World",
  "Business",
  "Sports",
  "Entertainment",
  "Technology",
  "Opinion",
  "Education",
  "Health",
  "Lifestyle",
];

const STATUS_OPTIONS: { value: NewsEditorFormStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
  { value: "scheduled", label: "Scheduled" },
  { value: "archived", label: "Archived" },
];

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] disabled:opacity-60 dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";
const cardCls =
  "space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** "2026-12-05T10:30:00.000Z" / epoch ms -> "2026-12-05T10:30" for
 *  datetime-local inputs. */
function toDateTimeLocal(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const d =
    typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16);
}

export interface NewsEditorFormProps {
  /** Admin session token (localStorage `tbt-admin-token`). */
  token: string;
  /** Null / omitted = create a new original story. */
  initialArticle?: NewsEditorFormArticle | null;
  /** "rss" renders the read-only + flags-only mode. Defaults to
   *  initialArticle.kind, else "original". */
  kind?: "rss" | "original";
  /** Internal note already saved for this story (loaded by the page). */
  initialNote?: string;
  /** Assignee choices for the selector; when empty, a free-text
   *  input is shown instead. */
  assignees?: AssigneeOption[];
  /** Section choices; defaults to NEWS_EDITOR_SECTIONS. */
  sections?: string[];
  /** Topic suggestions shown as a datalist; the field stays free-text. */
  topics?: string[];
  /** Pre-loaded link candidates; when omitted the form loads them
   *  itself via adminListArticles. */
  linkCandidates?: LinkCandidate[];
  /** Media-picker slot: a render prop so the picker can feed the
   *  selected URL back into this form's image field, e.g.
   *  `mediaPicker={(url, onSelect) => <MediaPicker onSelect={onSelect} />}`.
   *  Use with onPickMedia when the picker opens as a modal. */
  mediaPicker?: (
    currentUrl: string,
    onSelect: (url: string) => void,
  ) => ReactNode;
  /** Called when the "Browse media…" button is pressed. */
  onPickMedia?: () => void;
  /** Called after a successful save, with the story id. */
  onSaved?: (articleId: number) => void;
  /** Called when the user cancels / goes back. */
  onCancel?: () => void;
}

export default function NewsEditorForm({
  token,
  initialArticle = null,
  kind,
  initialNote = "",
  assignees = [],
  sections = NEWS_EDITOR_SECTIONS,
  topics = [],
  linkCandidates,
  mediaPicker,
  onPickMedia,
  onSaved,
  onCancel,
}: NewsEditorFormProps) {
  const isNew = initialArticle === null;
  const articleId = initialArticle?.id ?? null;
  const storyKind: "rss" | "original" =
    kind ?? initialArticle?.kind ?? "original";
  const readOnly = storyKind === "rss";

  const initialLang: NewsEditorFormLang =
    initialArticle?.language === "bn" ? "bn" : "en";

  // Per-language content: the switcher only changes which version is
  // on screen; both versions are kept so switching loses nothing.
  const [editingLang, setEditingLang] =
    useState<NewsEditorFormLang>(initialLang);
  const [titleEn, setTitleEn] = useState(
    initialArticle?.titleEn ?? (initialLang === "en" ? initialArticle?.title ?? "" : ""),
  );
  const [titleBn, setTitleBn] = useState(
    initialArticle?.titleBn ?? (initialLang === "bn" ? initialArticle?.title ?? "" : ""),
  );
  const [summaryEn, setSummaryEn] = useState(
    initialArticle?.summaryEn ??
      (initialLang === "en" ? initialArticle?.summary ?? "" : ""),
  );
  const [summaryBn, setSummaryBn] = useState(
    initialArticle?.summaryBn ??
      (initialLang === "bn" ? initialArticle?.summary ?? "" : ""),
  );
  const [bodyEn, setBodyEn] = useState(
    initialArticle?.bodyEn ?? (initialLang === "en" ? initialArticle?.body ?? "" : ""),
  );
  const [bodyBn, setBodyBn] = useState(
    initialArticle?.bodyBn ?? (initialLang === "bn" ? initialArticle?.body ?? "" : ""),
  );

  const [section, setSection] = useState(
    initialArticle?.section ?? sections[0] ?? "National",
  );
  const [topic, setTopic] = useState(initialArticle?.topic ?? "");
  const [author, setAuthor] = useState(
    initialArticle?.author ?? initialArticle?.authorName ?? "",
  );
  const [imageUrl, setImageUrl] = useState(initialArticle?.imageUrl ?? "");
  const [slug, setSlug] = useState(initialArticle?.slug ?? "");
  const [seoTitle, setSeoTitle] = useState(
    initialArticle?.seoTitle ?? "",
  );
  const [seoDescription, setSeoDescription] = useState(
    initialArticle?.seoDescription ?? "",
  );
  const [linkedId, setLinkedId] = useState<number | "">(
    initialArticle?.linkedId ?? "",
  );
  const [status, setStatus] = useState<NewsEditorFormStatus>(
    (initialArticle?.status as NewsEditorFormStatus) ?? "draft",
  );
  const [scheduledAt, setScheduledAt] = useState(
    toDateTimeLocal(initialArticle?.scheduledAt),
  );
  const [featured, setFeatured] = useState(
    initialArticle?.featured ?? false,
  );
  const [breaking, setBreaking] = useState(
    initialArticle?.breaking ?? false,
  );
  const [hidden, setHidden] = useState(initialArticle?.hidden ?? false);
  const [archivedFlag, setArchivedFlag] = useState(
    initialArticle?.archived ?? initialArticle?.status === "archived",
  );

  const [note, setNote] = useState(initialNote);
  const [savedNote, setSavedNote] = useState(initialNote);
  const [assignee, setAssignee] = useState("");
  const [assignNote, setAssignNote] = useState("");

  const [candidates, setCandidates] = useState<LinkCandidate[]>(
    linkCandidates ?? [],
  );
  const [linkedTitle, setLinkedTitle] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [flagBusy, setFlagBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeTitle = editingLang === "en" ? titleEn : titleBn;
  const activeSummary = editingLang === "en" ? summaryEn : summaryBn;
  const activeBody = editingLang === "en" ? bodyEn : bodyBn;
  const setActiveTitle =
    editingLang === "en" ? setTitleEn : setTitleBn;
  const setActiveSummary =
    editingLang === "en" ? setSummaryEn : setSummaryBn;
  const setActiveBody = editingLang === "en" ? setBodyEn : setBodyBn;

  // Link candidates: other originals in the other language, excluding
  // this story. The parent may pass linkCandidates instead.
  useEffect(() => {
    if (linkCandidates !== undefined || readOnly) return;
    let cancelled = false;
    void admin
      .adminListArticles({ token, kind: "original", page: 1 })
      .then((res) => {
        if (cancelled) return;
        setCandidates(
          (res.articles ?? [])
            .filter((c) => c.id !== articleId)
            .filter((c) => (c.language ?? "en") !== editingLang)
            .map((c) => ({
              id: c.id,
              title: c.title,
              language: c.language ?? null,
            })),
        );
      })
      .catch(() => {
        if (!cancelled) setCandidates([]);
      });
    return () => {
      cancelled = true;
    };
  }, [linkCandidates, readOnly, token, articleId, editingLang]);

  // Resolve the linked story's title for display when it is not in
  // the candidate list (e.g. it is a draft, or candidates came from
  // the parent without it).
  useEffect(() => {
    if (linkedId === "" || readOnly) {
      setLinkedTitle(null);
      return;
    }
    const found = candidates.find((c) => c.id === linkedId);
    if (found) {
      setLinkedTitle(found.title);
      return;
    }
    let cancelled = false;
    void admin
      .adminGetArticle({ token, id: linkedId })
      .then((res) => {
        if (cancelled) return;
        const a = res.article;
        setLinkedTitle(a.titleEn ?? a.titleBn ?? a.title ?? null);
      })
      .catch(() => {
        if (!cancelled) setLinkedTitle(null);
      });
    return () => {
      cancelled = true;
    };
  }, [linkedId, candidates, token, readOnly]);

  function payload(nextStatus: NewsEditorFormStatus): Record<string, unknown> {
    return {
      // Schema field names (server/src/schema.ts: original_articles).
      title: activeTitle.trim(),
      summary: activeSummary.trim(),
      body: activeBody,
      language: editingLang,
      linkedId: linkedId === "" ? null : linkedId,
      section,
      topic: topic.trim() || undefined,
      status: nextStatus,
      scheduledAt:
        nextStatus === "scheduled" && scheduledAt
          ? new Date(scheduledAt).toISOString()
          : null,
      featured,
      breaking,
      slug: slug.trim() || undefined,
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      author: author.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      // Per-language split, as the NewsEditor page sends it.
      titleEn: titleEn.trim(),
      titleBn: titleBn.trim() || undefined,
      summaryEn: summaryEn.trim(),
      summaryBn: summaryBn.trim() || undefined,
      bodyEn,
      bodyBn: bodyBn || undefined,
    };
  }

  async function save(nextStatus: NewsEditorFormStatus) {
    if (readOnly) return;
    if (!titleEn.trim() && !titleBn.trim()) {
      setError("Add at least an English or Bangla title.");
      return;
    }
    if (nextStatus === "scheduled" && !scheduledAt) {
      setError("Pick a scheduled date and time before scheduling.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const sideErrors: string[] = [];
    try {
      let id: number;
      if (isNew) {
        const res = await admin.adminCreateOriginal({
          token,
          ...payload(nextStatus),
        });
        const createdId = res.id ?? res.article?.id ?? null;
        if (createdId === null) {
          throw new Error(
            "Story was created but the server returned no id.",
          );
        }
        id = createdId;
      } else {
        if (articleId === null) {
          throw new Error("No article id to update.");
        }
        await admin.adminUpdateOriginal({
          token,
          id: articleId,
          ...payload(nextStatus),
        });
        setStatus(nextStatus);
        id = articleId;
      }
      // Internal note and assignment are separate actions; a failure
      // here must not pretend the story itself failed to save.
      if (note !== savedNote) {
        try {
          await admin.adminInternalNotes({ token, articleId: id, note });
          setSavedNote(note);
        } catch {
          sideErrors.push("internal note was not saved");
        }
      }
      if (assignee.trim()) {
        try {
          await admin.adminAssignStory({
            token,
            articleId: id,
            assignee: assignee.trim(),
            note: assignNote.trim() || undefined,
          });
          setAssignee("");
          setAssignNote("");
        } catch {
          sideErrors.push("assignment was not saved");
        }
      }
      setNotice(
        isNew
          ? `Story created as ${nextStatus} (id ${id}).`
          : `Saved as ${nextStatus}.` +
              (sideErrors.length > 0
                ? ` But the ${sideErrors.join(" and ")}.`
                : ""),
      );
      onSaved?.(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  /** RSS mode only: one flag at a time, optimistic, reverted on error. */
  async function toggleRssFlag(
    flag: "hidden" | "featured" | "breaking" | "archived",
    value: boolean,
  ) {
    if (articleId === null) return;
    const previous = { hidden, featured, breaking, archived: archivedFlag };
    if (flag === "hidden") setHidden(value);
    if (flag === "featured") setFeatured(value);
    if (flag === "breaking") setBreaking(value);
    if (flag === "archived") setArchivedFlag(value);
    setFlagBusy(flag);
    setError(null);
    try {
      await admin.adminSetArticleFlag({
        token,
        articleId,
        flag,
        value,
      });
      setNotice(`RSS flag "${flag}" ${value ? "set" : "cleared"}.`);
    } catch (err) {
      setHidden(previous.hidden);
      setFeatured(previous.featured);
      setBreaking(previous.breaking);
      setArchivedFlag(previous.archived);
      setError(
        err instanceof Error ? err.message : `Could not change ${flag}.`,
      );
    } finally {
      setFlagBusy(null);
    }
  }

  const showImagePreview =
    /^https?:\/\//i.test(imageUrl.trim()) ||
    imageUrl.trim().startsWith("data:image/");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          {readOnly
            ? `RSS Story #${articleId ?? ""}`
            : isNew
              ? "New Original Story"
              : `Edit Original #${articleId}`}
        </h1>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
          >
            ← Back to News
          </button>
        )}
      </div>

      {readOnly && (
        <div
          role="alert"
          className="rounded border border-amber-600 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <p className="font-bold">RSS story — read-only.</p>
          <p>
            This story came from an RSS feed and cannot be edited here.
            Only the flags below (Featured, Breaking, Hidden, Archived)
            can change.
          </p>
        </div>
      )}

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

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Language switcher + content */}
          <div className={cardCls}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={labelCls}>Story language</span>
              <div
                role="tablist"
                aria-label="Story language"
                className="inline-flex overflow-hidden rounded border border-[#d8d5cc] dark:border-[#38352f]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={editingLang === "en"}
                  disabled={readOnly}
                  onClick={() => setEditingLang("en")}
                  className={`px-3 py-1.5 text-sm font-semibold disabled:opacity-60 ${
                    editingLang === "en"
                      ? "bg-[#095220] text-white"
                      : "bg-white text-[#111111] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editingLang === "bn"}
                  disabled={readOnly}
                  onClick={() => setEditingLang("bn")}
                  className={`px-3 py-1.5 text-sm font-semibold disabled:opacity-60 ${
                    editingLang === "bn"
                      ? "bg-[#095220] text-white"
                      : "bg-white text-[#111111] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
                  }`}
                >
                  বাংলা
                </button>
              </div>
            </div>
            <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
              {editingLang === "en"
                ? "Editing the English version. Switch to বাংলা to edit the Bangla version — both are kept."
                : "বাংলা সংস্করণ সম্পাদনা করছেন। English-এ গেলে ইংরেজি সংস্করণ দেখাবে — দুটোই সংরক্ষিত থাকে।"}
            </p>
            <label className={labelCls}>
              Title ({editingLang === "en" ? "English" : "Bangla"})
              <input
                value={activeTitle}
                onChange={(e) => setActiveTitle(e.target.value)}
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
                placeholder={
                  editingLang === "en" ? "English headline" : "বাংলা শিরোনাম"
                }
              />
            </label>
            <label className={labelCls}>
              Summary ({editingLang === "en" ? "English" : "Bangla"})
              <textarea
                value={activeSummary}
                onChange={(e) => setActiveSummary(e.target.value)}
                disabled={readOnly || saving}
                rows={3}
                className={`${inputCls} mt-1`}
                placeholder={
                  editingLang === "en"
                    ? "Short summary shown in lists and search…"
                    : "সংক্ষিপ্ত সারাংশ…"
                }
              />
            </label>
            <label className={labelCls}>
              Body ({editingLang === "en" ? "English" : "Bangla"})
              <textarea
                value={activeBody}
                onChange={(e) => setActiveBody(e.target.value)}
                disabled={readOnly || saving}
                rows={14}
                className={`${inputCls} mt-1`}
                placeholder={
                  editingLang === "en"
                    ? "Write the story in English…"
                    : "বাংলায় গল্পটি লিখুন…"
                }
              />
            </label>
          </div>

          {/* Image */}
          <div className={cardCls}>
            <h2 className="text-sm font-bold">Image</h2>
            <label className={labelCls}>
              Image URL
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                disabled={readOnly || saving}
                className={`${inputCls} mt-1 font-mono`}
                placeholder="https://…"
              />
            </label>
            {showImagePreview && (
              <img
                src={imageUrl.trim()}
                alt="Story image preview"
                className="max-h-64 w-full rounded object-cover"
              />
            )}
            {onPickMedia && (
              <button
                type="button"
                onClick={onPickMedia}
                disabled={readOnly || saving}
                className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold disabled:opacity-50 dark:border-[#38352f]"
              >
                Browse media…
              </button>
            )}
            {mediaPicker
              ? mediaPicker(imageUrl, setImageUrl)
              : null}
            {!onPickMedia && !mediaPicker && (
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Paste an image URL, or pick one from Media.
              </p>
            )}
          </div>

          {/* SEO */}
          <div className={cardCls}>
            <h2 className="text-sm font-bold">SEO</h2>
            <label className={labelCls}>
              Slug (URL)
              <span className="flex gap-2">
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  disabled={readOnly || saving}
                  className={`${inputCls} mt-1 font-mono`}
                  placeholder="auto-generated if empty"
                />
                <button
                  type="button"
                  disabled={readOnly || saving || !activeTitle.trim()}
                  onClick={() => setSlug(slugify(activeTitle))}
                  title="Fill the slug from the current title"
                  className="mt-1 shrink-0 rounded border border-[#d8d5cc] px-2 py-1 text-xs font-semibold disabled:opacity-50 dark:border-[#38352f]"
                >
                  Generate
                </button>
              </span>
            </label>
            <label className={labelCls}>
              Meta title
              <input
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
                placeholder="Defaults to the headline"
              />
            </label>
            <label className={labelCls}>
              Meta description
              <textarea
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                disabled={readOnly || saving}
                rows={3}
                maxLength={160}
                className={`${inputCls} mt-1`}
                placeholder="Up to 160 characters"
              />
            </label>
            <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
              {seoDescription.length}/160 characters.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {/* Publish */}
          <div className={cardCls}>
            <h2 className="text-sm font-bold">Publish</h2>
            <p className="text-xs">
              Current status:{" "}
              <span className="font-semibold capitalize">{status}</span>
            </p>
            <label className={labelCls}>
              Status
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as NewsEditorFormStatus)
                }
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {status === "scheduled" && (
              <label className={labelCls}>
                Scheduled date &amp; time
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  disabled={readOnly || saving}
                  className={`${inputCls} mt-1`}
                />
              </label>
            )}
            <label className={labelCls}>
              Section
              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
              >
                {sections.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Topic
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={readOnly || saving}
                list={topics.length > 0 ? "news-editor-topics" : undefined}
                className={`${inputCls} mt-1`}
                placeholder="e.g. Cricket, Election, Weather"
              />
            </label>
            {topics.length > 0 && (
              <datalist id="news-editor-topics">
                {topics.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            )}
            <label className={labelCls}>
              Author
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
                placeholder="Reporter name"
              />
            </label>
            <label className={labelCls}>
              Linked translation — same story in{" "}
              {editingLang === "en" ? "Bangla" : "English"}
              <select
                value={linkedId === "" ? "" : String(linkedId)}
                onChange={(e) =>
                  setLinkedId(
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
                disabled={readOnly || saving}
                className={`${inputCls} mt-1`}
              >
                <option value="">No linked story</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} — {c.title} ({c.language ?? "?"})
                  </option>
                ))}
                {linkedId !== "" &&
                  !candidates.some((c) => c.id === linkedId) && (
                    <option value={linkedId}>
                      #{linkedId}
                      {linkedTitle ? ` — ${linkedTitle}` : " — linked story"}
                    </option>
                  )}
              </select>
            </label>
            {linkedId !== "" && linkedTitle && (
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Linked to #{linkedId} — {linkedTitle}
              </p>
            )}
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={featured}
                  disabled={saving || (readOnly && flagBusy !== null)}
                  onChange={(e) =>
                    readOnly
                      ? void toggleRssFlag("featured", e.target.checked)
                      : setFeatured(e.target.checked)
                  }
                />
                Featured
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={breaking}
                  disabled={saving || (readOnly && flagBusy !== null)}
                  onChange={(e) =>
                    readOnly
                      ? void toggleRssFlag("breaking", e.target.checked)
                      : setBreaking(e.target.checked)
                  }
                />
                Breaking
              </label>
            </div>
            {readOnly && (
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={hidden}
                    disabled={flagBusy !== null}
                    onChange={(e) =>
                      void toggleRssFlag("hidden", e.target.checked)
                    }
                  />
                  Hidden
                </label>
                <label className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={archivedFlag}
                    disabled={flagBusy !== null}
                    onChange={(e) =>
                      void toggleRssFlag("archived", e.target.checked)
                    }
                  />
                  Archived
                </label>
              </div>
            )}
            {readOnly && (
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Flag changes save immediately.
              </p>
            )}
            {!readOnly && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save(status)}
                  className="rounded bg-[#095220] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#0a6b2a]"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save("pending")}
                  className="rounded bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Submit for approval
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save("published")}
                  className="rounded bg-[#dd080c] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Publish
                </button>
              </div>
            )}
          </div>

          {/* Assignment */}
          {!readOnly && (
            <div className={cardCls}>
              <h2 className="text-sm font-bold">Assignee</h2>
              {assignees.length > 0 ? (
                <label className={labelCls}>
                  Assign to
                  <select
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    disabled={saving}
                    className={`${inputCls} mt-1`}
                  >
                    <option value="">Unassigned</option>
                    {assignees.map((a) => (
                      <option key={a.id} value={a.name}>
                        {a.name}
                        {a.email ? ` (${a.email})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className={labelCls}>
                  Assign to (name or email)
                  <input
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    disabled={saving}
                    className={`${inputCls} mt-1`}
                    placeholder="Reporter name or email"
                  />
                </label>
              )}
              <label className={labelCls}>
                Note for the assignee (optional)
                <input
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  disabled={saving}
                  className={`${inputCls} mt-1`}
                  placeholder="e.g. Needs a photo before publishing"
                />
              </label>
              {isNew && (
                <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  The assignment is saved together with the story once it
                  is created.
                </p>
              )}
            </div>
          )}

          {/* Internal note */}
          {!readOnly && (
            <div className={cardCls}>
              <h2 className="text-sm font-bold">Internal Note</h2>
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Staff only — never shown on the public site.
              </p>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={saving}
                rows={4}
                className={inputCls}
                placeholder="Notes for the newsroom…"
              />
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                {note === savedNote
                  ? "Note saved."
                  : "Note will be saved with the story."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
