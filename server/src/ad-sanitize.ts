// Ad HTML sanitiser for The Bangladesh Times house ads.
//
// House ads are the owner's own content, but the ad `code` field is
// rendered on the PUBLIC site with dangerouslySetInnerHTML — so any
// raw HTML a non-Super Admin saves there is stored XSS against every
// reader. This module is the single place that decides what ad HTML
// may contain, and it is applied both when an ad is saved
// (adminSaveAd) and when ads are served to the public site
// (listActiveAds), so a malicious row written before this fix — or
// through any other path — is neutralised at serve time too.
//
// Policy (H17):
//   - Only a Super Admin may save custom HTML at all; everyone else
//     gets an error from adminSaveAd when they submit non-empty code.
//   - Even a Super Admin's HTML is sanitised: an allowlist of safe
//     formatting tags and attributes. No <script>, <iframe>,
//     <object>, <embed>, <form>, <style>, <svg>, event-handler
//     attributes (on*), javascript:/data: URLs, or style attributes
//     — ever. A Super Admin who needs a richer creative can still use
//     links, images and text formatting, which is all a house ad
//     needs.
//   - No third-party ad network is involved: this only ever touches
//     the owner's own house ads.
//
// Dependency-free on purpose: the server bundle has no HTML parser,
// and a small allowlist rewriter is auditable in one read.

/** Tags that may appear in ad HTML. Everything else is unwrapped
 *  (children kept) — except the dangerous-content tags below, whose
 *  contents are dropped entirely. */
const ALLOWED_TAGS: Record<string, string[]> = {
  a: ["href", "title", "target", "rel", "class"],
  b: [],
  strong: [],
  i: [],
  em: [],
  u: [],
  s: [],
  small: [],
  span: ["class"],
  div: ["class"],
  p: ["class"],
  br: [],
  img: ["src", "alt", "title", "width", "height", "loading", "class"],
  ul: ["class"],
  ol: ["class"],
  li: ["class"],
};

/** Tags whose contents must never reach the page (active content or
 *  places scripts hide): the tag and everything inside it is dropped. */
const DROP_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
  "title",
  "textarea",
  "noembed",
  "noframes",
  "xmp",
  "plaintext",
]);

/** Void (self-closing) elements: never get a closing tag emitted. */
const VOID_TAGS = new Set(["br", "img"]);

/** Is this URL safe to use as an ad link / image source? Only
 *  http(s) and site-relative paths. javascript:, data:, vbscript:
 *  and protocol-relative URLs are never safe here. */
export function isSafeAdUrl(url: string | null | undefined): boolean {
  if (url === null || url === undefined) return true;
  const value = url.trim();
  if (value === "") return true;
  if (/^https?:\/\//i.test(value)) return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  return false;
}

/** Returns the URL when it is safe, otherwise null — for the public
 *  read path, where an unsafe stored URL is dropped rather than
 *  served. */
export function safeAdUrl(url: string | null | undefined): string | null {
  if (url === null || url === undefined) return null;
  const value = url.trim();
  if (value === "") return null;
  return isSafeAdUrl(value) ? value : null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Sanitises ad HTML to the allowlist above. Input that is not a
 *  string becomes "". */
export function sanitizeAdHtml(input: unknown): string {
  if (typeof input !== "string") return "";
  // Strip HTML comments first: they can hide conditional markup and
  // carry no ad content.
  let html = input.replace(/<!--[\s\S]*?-->/g, "");
  let out = "";
  let i = 0;
  // Depth of dropped-content tags we are currently inside (script,
  // iframe, ...): text inside is discarded until the matching close.
  let dropDepth = 0;
  // Open allowlisted tags, for closing-tag matching only — output is
  // still well-formed enough for innerHTML even if input is sloppy.
  const open: string[] = [];

  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      if (dropDepth === 0) out += escapeHtml(html.slice(i));
      break;
    }
    if (lt > i && dropDepth === 0) out += escapeHtml(html.slice(i, lt));
    const gt = html.indexOf(">", lt + 1);
    if (gt === -1) {
      // A trailing "<" with no close is literal text.
      if (dropDepth === 0) out += escapeHtml(html.slice(lt));
      break;
    }
    const rawTag = html.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (rawTag === "") continue;
    const isClose = rawTag.startsWith("/");
    const nameMatch = /^\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(rawTag);
    if (!nameMatch) continue;
    const tag = (nameMatch[1] ?? "").toLowerCase();

    if (DROP_CONTENT_TAGS.has(tag)) {
      if (isClose) {
        if (dropDepth > 0) dropDepth--;
      } else if (!rawTag.endsWith("/")) {
        dropDepth++;
      }
      continue;
    }
    if (dropDepth > 0) continue;

    const allowedAttrs = ALLOWED_TAGS[tag];
    if (allowedAttrs === undefined) {
      // Disallowed but harmless tag (form, button, video, ...):
      // unwrap — drop the tag, keep its children. A stray close tag
      // for one is dropped the same way.
      if (isClose) {
        const idx = open.lastIndexOf(tag);
        if (idx >= 0) open.splice(idx, 1);
      }
      continue;
    }
    if (isClose) {
      if (VOID_TAGS.has(tag)) continue;
      const idx = open.lastIndexOf(tag);
      if (idx >= 0) {
        // Close everything opened after it first (sloppy input).
        for (let k = open.length - 1; k >= idx; k--) {
          out += `</${open[k]}>`;
        }
        open.length = idx;
      }
      continue;
    }
    // Opening tag: keep only allowlisted attributes, with URL
    // attributes restricted to safe schemes.
    const attrs: string[] = [];
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(rawTag)) !== null) {
      const attrName = (m[1] ?? "").toLowerCase();
      if (!allowedAttrs.includes(attrName)) continue;
      const value = m[2] ?? m[3] ?? m[4] ?? "";
      if (attrName === "href" || attrName === "src") {
        if (!isSafeAdUrl(value)) continue;
      }
      if (attrName === "target" && value !== "_blank" && value !== "_self") {
        continue;
      }
      attrs.push(`${attrName}="${escapeAttr(value)}"`);
    }
    // Links that open a new tab always get rel="noopener" so the new
    // page cannot reach window.opener.
    if (tag === "a") {
      const hasTargetBlank = attrs.some((a) => a.startsWith('target="_blank"'));
      const relIdx = attrs.findIndex((a) => a.startsWith("rel="));
      if (hasTargetBlank) {
        if (relIdx >= 0) {
          const relValue = attrs[relIdx] ?? "";
          if (!/noopener/.test(relValue)) {
            attrs[relIdx] = 'rel="noopener"';
          }
        } else {
          attrs.push('rel="noopener"');
        }
      }
    }
    const selfClosing = rawTag.endsWith("/") || VOID_TAGS.has(tag);
    out += `<${tag}${attrs.length > 0 ? ` ${attrs.join(" ")}` : ""}${selfClosing ? " /" : ""}>`;
    if (!selfClosing) open.push(tag);
  }
  // Close anything left open so the fragment is balanced.
  for (let k = open.length - 1; k >= 0; k--) {
    out += `</${open[k]}>`;
  }
  return out;
}
