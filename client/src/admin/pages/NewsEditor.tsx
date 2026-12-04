// News editor — original stories only (worker C).
// Bangla + English bodies, language linking via `linked_id`, full status
// workflow (draft / pending / approved / published / archived / scheduled),
// featured + breaking flags, SEO fields, internal notes, assignment and a
// revision-history view. RSS stories are never edited here.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so the
// admin actions below are typed here from ADMIN-PLAN.md with the spec's
// exact names, cast over the existing `api` proxy. When worker A lands,
// remove the cast and use `api.adminGetArticle(...)` etc. directly.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import MediaPicker from "../components/MediaPicker";
import Bilingual from "./Bilingual";

export type OriginalStatus =
  | "draft"
  | "pending"
  | "approved"
  | "published"
  | "archived"
  | "scheduled";

export interface OriginalArticle {
  id: number;
  titleEn?: string | null;
  titleBn?: string | null;
  title?: string | null;
  bodyEn?: string | null;
  bodyBn?: string | null;
  body?: string | null;
  language: string;
  linkedId?: number | null;
  section?: string | null;
  status: OriginalStatus | string;
  featured?: boolean;
  breaking?: boolean;
  slug?: string | null;
  featuredImage?: string | null;
  imageUrl?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  author?: string | null;
  scheduledAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ArticleRevisionRow {
  id: number;
  articleId?: number;
  title?: string | null;
  body?: string | null;
  status?: string | null;
  note?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
}

export interface AssignmentRow {
  id: number;
  articleId?: number;
  assignee?: string | null;
  assignedBy?: string | null;
  note?: string | null;
  createdAt?: string | null;
}

interface NewsEditorApi {
  adminGetArticle: (args: {
    token: string;
    id: number;
  }) => Promise<{ article: OriginalArticle }>;
  adminCreateOriginal: (args: {
    token: string;
    [key: string]: unknown;
  }) => Promise<{ article?: OriginalArticle; id?: number }>;
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    [key: string]: unknown;
  }) => Promise<{ article?: OriginalArticle }>;
  adminListRevisions: (args: {
    token: string;
    articleId: number;
  }) => Promise<{ revisions: ArticleRevisionRow[] }>;
  adminAssignStory: (args: {
    token: string;
    articleId: number;
    assignee: string;
    note?: string;
  }) => Promise<{ ok?: boolean }>;
  adminListAssignments: (args: {
    token: string;
    articleId?: number;
  }) => Promise<{ assignments: AssignmentRow[] }>;
  adminInternalNotes: (args: {
    token: string;
    articleId: number;
    note?: string;
  }) => Promise<{ notes?: string; note?: string }>;
  adminListArticles: (args: {
    token: string;
    kind: "original";
    status?: string;
    search?: string;
  }) => Promise<{
    articles: { id: number; title: string; language?: string | null }[];
  }>;
}

const admin = api as unknown as NewsEditorApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const SECTIONS = [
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

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export interface NewsEditorProps {
  /** Null = create a new original story. */
  articleId?: number | null;
  onBack?: () => void;
  onSaved?: () => void;
}

export default function NewsEditor({
  articleId = null,
  onBack,
  onSaved,
}: NewsEditorProps) {
  const isNew = articleId === null;
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [titleEn, setTitleEn] = useState("");
  const [titleBn, setTitleBn] = useState("");
  const [bodyEn, setBodyEn] = useState("");
  const [bodyBn, setBodyBn] = useState("");
  const [language, setLanguage] = useState("en");
  const [linkedId, setLinkedId] = useState<number | "">("");
  const [section, setSection] = useState("National");
  const [status, setStatus] = useState<OriginalStatus>("draft");
  const [scheduledAt, setScheduledAt] = useState("");
  const [featured, setFeatured] = useState(false);
  const [breaking, setBreaking] = useState(false);
  const [slug, setSlug] = useState("");
  const [featuredImage, setFeaturedImage] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [author, setAuthor] = useState("");
  // Sector C wiring (lead): MediaPicker (C5) for the featured image /
  // inserting images into the body, and the Bilingual manager (C4).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"featured" | "body">(
    "featured",
  );
  const [showBilingual, setShowBilingual] = useState(false);

  const [notes, setNotes] = useState("");
  const [notesSaved, setNotesSaved] = useState("");
  const [assignee, setAssignee] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [revisions, setRevisions] = useState<ArticleRevisionRow[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [linkCandidates, setLinkCandidates] = useState<
    { id: number; title: string; language?: string | null }[]
  >([]);

  const load = useCallback(async () => {
    if (articleId === null) return;
    setLoading(true);
    setError(null);
    try {
      const [res, revRes, assignRes, notesRes] = await Promise.all([
        admin.adminGetArticle({ token: getToken(), id: articleId }),
        admin
          .adminListRevisions({ token: getToken(), articleId })
          .catch(() => ({ revisions: [] })),
        admin
          .adminListAssignments({ token: getToken(), articleId })
          .catch(() => ({ assignments: [] })),
        admin
          .adminInternalNotes({ token: getToken(), articleId })
          .catch(() => ({ notes: "", note: "" })),
      ]);
      const a = res.article;
      setTitleEn(a.titleEn ?? a.title ?? "");
      setTitleBn(a.titleBn ?? "");
      setBodyEn(a.bodyEn ?? a.body ?? "");
      setBodyBn(a.bodyBn ?? "");
      setLanguage(a.language ?? "en");
      setLinkedId(a.linkedId ?? "");
      setSection(a.section ?? "National");
      setStatus((a.status as OriginalStatus) ?? "draft");
      setScheduledAt(
        a.scheduledAt ? a.scheduledAt.slice(0, 16) : "",
      );
      setFeatured(a.featured ?? false);
      setBreaking(a.breaking ?? false);
      setSlug(a.slug ?? "");
      setFeaturedImage(a.imageUrl ?? a.featuredImage ?? "");
      setSeoTitle(a.seoTitle ?? "");
      setSeoDescription(a.seoDescription ?? "");
      setAuthor(a.author ?? "");
      setRevisions(revRes.revisions ?? []);
      setAssignments(assignRes.assignments ?? []);
      const n = notesRes.notes ?? notesRes.note ?? "";
      setNotes(n);
      setNotesSaved(n);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load article.");
    } finally {
      setLoading(false);
    }
  }, [articleId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Candidates for language linking: other originals in the other language.
  useEffect(() => {
    if (isNew) return;
    void admin
      .adminListArticles({
        token: getToken(),
        kind: "original",
        status: "published",
      })
      .then((res) => {
        setLinkCandidates(
          (res.articles ?? []).filter((c) => c.id !== articleId),
        );
      })
      .catch(() => setLinkCandidates([]));
  }, [isNew, articleId]);

  function payload(nextStatus: OriginalStatus): Record<string, unknown> {
    return {
      titleEn: titleEn.trim(),
      titleBn: titleBn.trim() || undefined,
      bodyEn,
      bodyBn: bodyBn || undefined,
      language,
      linkedId: linkedId === "" ? null : linkedId,
      section,
      status: nextStatus,
      scheduledAt:
        nextStatus === "scheduled" && scheduledAt
          ? new Date(scheduledAt).toISOString()
          : null,
      featured,
      breaking,
      slug: slug.trim() || undefined,
      // Server field is `imageUrl` (original_articles.image_url) —
      // the editor calls it "featured image" in the UI.
      imageUrl: featuredImage.trim() || undefined,
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      author: author.trim() || undefined,
    };
  }

  async function save(nextStatus: OriginalStatus) {
    if (!titleEn.trim() && !titleBn.trim()) {
      setError("Add at least an English or Bangla title.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (isNew) {
        const res = await admin.adminCreateOriginal({
          token: getToken(),
          ...payload(nextStatus),
        });
        setNotice(
          `Story created as ${nextStatus} (id ${res.id ?? res.article?.id ?? "?"})`,
        );
      } else {
        await admin.adminUpdateOriginal({
          token: getToken(),
          id: articleId,
          ...payload(nextStatus),
        });
        setStatus(nextStatus);
        setNotice(`Saved as ${nextStatus}.`);
        await load();
      }
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function saveNotes() {
    if (articleId === null) return;
    setError(null);
    try {
      await admin.adminInternalNotes({
        token: getToken(),
        articleId,
        note: notes,
      });
      setNotesSaved(notes);
      setNotice("Internal note saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save note.");
    }
  }

  async function assign() {
    if (articleId === null || !assignee.trim()) return;
    setError(null);
    try {
      await admin.adminAssignStory({
        token: getToken(),
        articleId,
        assignee: assignee.trim(),
        note: assignNote.trim() || undefined,
      });
      setAssignee("");
      setAssignNote("");
      const res = await admin.adminListAssignments({
        token: getToken(),
        articleId,
      });
      setAssignments(res.assignments ?? []);
      setNotice("Story assigned.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign story.");
    }
  }

  if (loading) {
    return <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>;
  }

  // Bilingual linking manager (C4) opened inline from the editor.
  if (showBilingual) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowBilingual(false)}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          ← Back to Editor
        </button>
        <Bilingual />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          {isNew ? "New Original Story" : `Edit Original #${articleId}`}
        </h1>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
          >
            ← Back to News
          </button>
        )}
      </div>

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
          {/* Titles */}
          <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <label className={labelCls}>
              Title (English)
              <input
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className={`${inputCls} mt-1`}
                placeholder="English headline"
              />
            </label>
            <label className={labelCls}>
              Title (Bangla)
              <input
                value={titleBn}
                onChange={(e) => setTitleBn(e.target.value)}
                className={`${inputCls} mt-1`}
                placeholder="বাংলা শিরোনাম"
              />
            </label>
            <label className={labelCls}>
              Slug (URL)
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className={`${inputCls} mt-1 font-mono`}
                placeholder="auto-generated if empty"
              />
            </label>
          </div>

          {/* Featured image — MediaPicker (C5) */}
          <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold">Featured image</h2>
            {featuredImage ? (
              <div className="space-y-2">
                <img
                  src={featuredImage}
                  alt="Featured"
                  className="max-h-56 w-full rounded object-cover"
                />
                <p className="truncate font-mono text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  {featuredImage}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                No featured image chosen.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerMode("featured");
                  setPickerOpen(true);
                }}
                className="rounded bg-[#095220] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
              >
                Choose image…
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickerMode("body");
                  setPickerOpen(true);
                }}
                className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
              >
                Insert image into English body…
              </button>
              {featuredImage && (
                <button
                  type="button"
                  onClick={() => setFeaturedImage("")}
                  className="rounded border border-[#dd080c] px-3 py-1.5 text-sm font-semibold text-[#dd080c]"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {/* Bodies */}
          <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <label className={labelCls}>
              Body (English)
              <textarea
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                rows={12}
                className={`${inputCls} mt-1`}
                placeholder="Write the story in English…"
              />
            </label>
            <label className={labelCls}>
              Body (Bangla)
              <textarea
                value={bodyBn}
                onChange={(e) => setBodyBn(e.target.value)}
                rows={12}
                className={`${inputCls} mt-1`}
                placeholder="বাংলায় গল্পটি লিখুন…"
              />
            </label>
          </div>

          {/* SEO */}
          <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold">SEO</h2>
            <label className={labelCls}>
              SEO title
              <input
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                className={`${inputCls} mt-1`}
                placeholder="Defaults to the headline"
              />
            </label>
            <label className={labelCls}>
              SEO description
              <textarea
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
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
          <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold">Publish</h2>
            <p className="text-xs">
              Current status:{" "}
              <span className="font-semibold capitalize">{status}</span>
            </p>
            <label className={labelCls}>
              Primary language
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className={`${inputCls} mt-1`}
              >
                <option value="en">English</option>
                <option value="bn">Bangla</option>
              </select>
            </label>
            <label className={labelCls}>
              Section
              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className={`${inputCls} mt-1`}
              >
                {SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Author
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className={`${inputCls} mt-1`}
                placeholder="Reporter name"
              />
            </label>
            <label className={labelCls}>
              Link to translation (linked story)
              <select
                value={linkedId === "" ? "" : String(linkedId)}
                onChange={(e) =>
                  setLinkedId(e.target.value === "" ? "" : Number(e.target.value))
                }
                className={`${inputCls} mt-1`}
              >
                <option value="">No linked story</option>
                {linkCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} — {c.title} ({c.language ?? "?"})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setShowBilingual(true)}
              className="self-start text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
            >
              Open bilingual manager →
            </button>
            <div className="flex flex-wrap gap-2">
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                />
                Featured
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={breaking}
                  onChange={(e) => setBreaking(e.target.checked)}
                />
                Breaking
              </label>
            </div>
            <label className={labelCls}>
              Schedule publish time
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className={`${inputCls} mt-1`}
              />
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void save("draft")}
                className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold disabled:opacity-50 dark:border-[#38352f]"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void save("pending")}
                className="rounded bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Submit for Review
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void save("approved")}
                className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void save("published")}
                className="rounded bg-[#095220] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#0a6b2a]"
              >
                Publish Now
              </button>
              <button
                type="button"
                disabled={saving || !scheduledAt}
                title={scheduledAt ? undefined : "Pick a schedule time first"}
                onClick={() => void save("scheduled")}
                className="rounded bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Schedule
              </button>
              <button
                type="button"
                disabled={saving || isNew}
                onClick={() => void save("archived")}
                className="rounded border border-[#dd080c] px-3 py-1.5 text-sm font-semibold text-[#dd080c] disabled:opacity-50"
              >
                Archive
              </button>
            </div>
          </div>

          {/* Assignment */}
          {!isNew && (
            <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <h2 className="text-sm font-bold">Assignment</h2>
              {assignments.length === 0 ? (
                <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  Not assigned to anyone yet.
                </p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {assignments.map((a) => (
                    <li key={a.id} className="rounded bg-[#f3f1ea] px-2 py-1 dark:bg-[#22201c]">
                      <span className="font-semibold">{a.assignee}</span>
                      {a.note ? ` — ${a.note}` : ""}
                      {a.createdAt
                        ? ` (${new Date(a.createdAt).toLocaleDateString()})`
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
              <input
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                placeholder="Assign to (name or email)"
                className={inputCls}
              />
              <input
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                placeholder="Note for the assignee (optional)"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => void assign()}
                disabled={!assignee.trim()}
                className="rounded bg-[#095220] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Assign
              </button>
            </div>
          )}

          {/* Internal notes */}
          {!isNew && (
            <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <h2 className="text-sm font-bold">Internal Notes</h2>
              <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                Staff only — never shown on the public site.
              </p>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                className={inputCls}
                placeholder="Notes for the newsroom…"
              />
              <button
                type="button"
                onClick={() => void saveNotes()}
                disabled={notes === notesSaved}
                className="rounded bg-[#095220] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Save Note
              </button>
            </div>
          )}

          {/* Revision history */}
          {!isNew && (
            <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <button
                type="button"
                onClick={() => setShowRevisions((v) => !v)}
                className="text-sm font-bold text-[#095220] underline dark:text-[#2f9e5f]"
              >
                {showRevisions ? "Hide revision history" : "Show revision history"}{" "}
                ({revisions.length})
              </button>
              {showRevisions &&
                (revisions.length === 0 ? (
                  <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                    No revisions recorded yet.
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {revisions.map((r) => (
                      <li
                        key={r.id}
                        className="rounded bg-[#f3f1ea] px-2 py-1.5 dark:bg-[#22201c]"
                      >
                        <span className="font-semibold">
                          Revision #{r.id}
                        </span>{" "}
                        {r.status ? `· ${r.status}` : ""}
                        {r.createdBy ? ` · by ${r.createdBy}` : ""}
                        {r.createdAt
                          ? ` · ${new Date(r.createdAt).toLocaleString()}`
                          : ""}
                        {r.note ? <span className="block">{r.note}</span> : null}
                        {r.title ? (
                          <span className="block truncate font-semibold">
                            {r.title}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          )}
        </div>
      </div>

      <MediaPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(url, item) => {
          if (pickerMode === "featured") {
            setFeaturedImage(url);
          } else {
            // Insert into the English body as a markdown image.
            setBodyEn((prev) =>
              `${prev}${prev && !prev.endsWith("\n") ? "\n\n" : prev ? "\n" : ""}![${item.alt ?? "image"}](${url})\n`,
            );
          }
        }}
      />
    </div>
  );
}
