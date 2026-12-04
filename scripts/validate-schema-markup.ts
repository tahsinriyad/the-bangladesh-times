// Temporary validation for the schema-markup change (not shipped):
// runs the real exported storyJsonLd from api/prerender.ts over one
// wire story and one original article, parses every JSON-LD block,
// and checks the required fields per Google's Article docs.
import { storyJsonLd } from "../api/prerender.ts";
import { readFileSync } from "node:fs";

function extractLd(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  )) {
    out.push(JSON.parse(m[1]));
  }
  return out;
}

function check(name: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) process.exitCode = 1;
}

// 1. Homepage block in the rebuilt dist shell.
const home = readFileSync("./client/dist/index.html", "utf8");
const homeBlocks = extractLd(home);
check("homepage has exactly 1 JSON-LD block", homeBlocks.length === 1, `got ${homeBlocks.length}`);
const graph = (homeBlocks[0] as any)["@graph"] as any[];
const org = graph.find((b) => b["@type"] === "NewsMediaOrganization");
check("Org block present", !!org);
check("Org founder is Tahsinullah Riyad, Founder & Editor",
  org?.founder?.name === "Tahsinullah Riyad" && org?.founder?.jobTitle === "Founder & Editor");
check("Org contactPoint email is newsroom address", org?.contactPoint?.email === "info@thebangladeshtimes.asf.run");
check("Org logo is the 512 monogram", org?.logo?.url === "https://thebangladeshtimes.asf.run/favicon.png" && org?.logo?.width === 512);
check("Org has no invented sameAs", !("sameAs" in (org ?? {})));
check("Org block has no 'undefined' text", !JSON.stringify(homeBlocks[0]).includes("undefined"));

// 2. Wire story through the real storyJsonLd.
const wire = JSON.parse(
  storyJsonLd({
    id: 1542,
    url: "https://www.espn.com/college-football/story/_/id/50676748/x",
    title: "Can Sark solve his Georgia problem?",
    description: "Conference championship weekend is here.",
    source: "ESPN",
    section: "sports",
    language: "en",
    author: "Bill Connelly",
    imageUrl: "https://a.espncdn.com/photo.jpg",
    publishedAt: "2026-12-04T21:52:05.000Z",
    updatedAt: "2026-12-05T02:10:00.000Z",
    isOriginal: false,
    portalUrl: "https://thebangladeshtimes.asf.run/?story=1542",
  } as never)
    .replace(/^<script type="application\/ld\+json">\s*/, "")
    .replace(/\s*<\/script>[\s\S]*$/, ""),
);
check("wire: @type NewsArticle", wire["@type"] === "NewsArticle");
check("wire: dateModified is real updated_at, not publishedAt",
  wire.dateModified === "2026-12-05T02:10:00.000Z" && wire.dateModified !== wire.datePublished);
check("wire: isAccessibleForFree true", wire.isAccessibleForFree === true);
check("wire: author is the originating publisher org",
  wire.author?.["@type"] === "Organization" && wire.author?.name === "ESPN");
check("wire: author is NOT Tahsinullah Riyad", JSON.stringify(wire.author ?? {}).indexOf("Riyad") === -1);
check("wire: publisher is TBT with logo", wire.publisher?.name === "The Bangladesh Times" && wire.publisher?.logo?.url?.endsWith("/favicon.png"));
check("wire: isBasedOn points at the original report", wire.isBasedOn === "https://www.espn.com/college-football/story/_/id/50676748/x");
check("wire: mainEntityOfPage is the portal URL", wire.mainEntityOfPage === "https://thebangladeshtimes.asf.run/?story=1542");
check("wire: no paywall fields", !("isAccessibleForFree" in wire && wire.isAccessibleForFree === false) && !JSON.stringify(wire).includes("paywall"));
check("wire: no undefined/placeholder text", !JSON.stringify(wire).includes("undefined"));

// 3. Original article (relative image, own reporting).
const orig = JSON.parse(
  storyJsonLd({
    id: "original-7",
    url: "https://thebangladeshtimes.asf.run/?story=original-7",
    title: "Khulna's new turf opens for bookings",
    description: "A summary of the original report.",
    source: "The Bangladesh Times",
    section: "sports",
    language: "en",
    author: "The Bangladesh Times newsroom",
    imageUrl: "/uploads/khulna-turf.jpg",
    publishedAt: "2026-12-05T00:00:00.000Z",
    updatedAt: "2026-12-05T01:30:00.000Z",
    isOriginal: true,
    portalUrl: "https://thebangladeshtimes.asf.run/?story=original-7",
  } as never)
    .replace(/^<script type="application\/ld\+json">\s*/, "")
    .replace(/\s*<\/script>[\s\S]*$/, ""),
);
check("orig: author is Person Tahsinullah Riyad, Founder & Editor",
  orig.author?.["@type"] === "Person" && orig.author?.name === "Tahsinullah Riyad" && orig.author?.jobTitle === "Founder & Editor");
check("orig: dateModified is real updated_at", orig.dateModified === "2026-12-05T01:30:00.000Z");
check("orig: isAccessibleForFree true", orig.isAccessibleForFree === true);
check("orig: no isBasedOn (it IS our own reporting)", !("isBasedOn" in orig));
check("orig: relative image made absolute", orig.image?.[0] === "https://thebangladeshtimes.asf.run/uploads/khulna-turf.jpg");
check("orig: publisher is TBT with logo", orig.publisher?.name === "The Bangladesh Times" && !!orig.publisher?.logo?.url);

// 4. dateModified omitted (never copied) when no updated value exists.
const noUpd = JSON.parse(
  storyJsonLd({
    id: 9, url: "https://example.com/x", title: "T", description: "D",
    source: "BBC", section: "world", language: "en", author: null,
    imageUrl: null, publishedAt: "2026-12-05T00:00:00.000Z",
    updatedAt: null, isOriginal: false,
    portalUrl: "https://thebangladeshtimes.asf.run/?story=9",
  } as never)
    .replace(/^<script type="application\/ld\+json">\s*/, "")
    .replace(/\s*<\/script>[\s\S]*$/, ""),
);
check("no-updatedAt: dateModified omitted, not copied from publishedAt", !("dateModified" in noUpd));
check("no-updatedAt: author falls back to publisher org", noUpd.author?.name === "BBC");

console.log("done");
