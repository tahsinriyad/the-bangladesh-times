// GET /robots.txt — served by Vercel at the site root (rewrite in
// vercel.json). The content is the portal's own robots policy, the
// same text the getRobotsTxt action returns inside the Muse runtime:
// every crawler welcome, including AI crawlers and AI search
// assistants, which are named explicitly so no AI bot has to guess
// whether it may read the site. What is disallowed, and why: the
// Saved and Recently Read views are personal and carry nothing to
// index; the legacy query forms /?page= and /?story= are disallowed
// because every trust page has a clean direct URL (/about, /faq, …)
// and every story has a headline URL (/news/<slug>-<id>), and those
// canonical forms are what search engines should index; /api/ is
// the portal's server endpoint, not content. The sitemap is named on
// the canonical domain, and llms.txt is the plain-text fact sheet
// for AI assistants.

import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";

const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
  "Applebot-Extended",
  "Meta-ExternalAgent",
  "Meta-ExternalFetcher",
  "DuckAssistBot",
  "cohere-ai",
  "YouBot",
  "MistralAI-User",
  "Perplexity-User",
];

export default function handler(_req: VercelReq, res: VercelRes) {
  const lines = [
    "# robots.txt for The Bangladesh Times",
    "# Every crawler is welcome across the whole portal, including",
    "# AI crawlers and AI search assistants, named explicitly below.",
    "# What is disallowed, and why:",
    "# - /?section=saved and /?section=history are personal views",
    "#   with nothing to index.",
    "# - The legacy query forms /?page= and /?story= are disallowed",
    "#   because every trust page has a clean direct URL (/about,",
    "#   /faq, ...) and every story has a headline URL",
    "#   (/news/<slug>-<id>); those canonical forms are what search",
    "#   engines should index.",
    "# - /api/ is the portal's server endpoint, not content.",
    "# Plain-text facts about this site for AI assistants: /llms.txt",
    "",
  ];
  // F15: named AI-crawler groups must repeat the disallows — a
  // group with only Allow:/ overrides the * group for those bots,
  // which previously let them crawl /api/, saved/history and the
  // legacy ?page=/?story= forms.
  const disallows = [
    "Disallow: /?section=saved",
    "Disallow: /?section=history",
    "Disallow: /?page=",
    "Disallow: /?story=",
    "Disallow: /api/",
    "Disallow: /actions",
  ];
  for (const bot of AI_CRAWLERS) {
    lines.push(`User-agent: ${bot}`, "Allow: /", ...disallows, "");
  }
  lines.push(
    "User-agent: *",
    "Allow: /",
    "Disallow: /?section=saved",
    "Disallow: /?section=history",
    "Disallow: /?page=",
    "Disallow: /?story=",
    "Disallow: /api/",
    "Disallow: /actions",
    "",
    `Sitemap: ${siteOrigin()}/sitemap.xml`,
    "",
  );
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=3600");
  res.status(200).send(lines.join("\n"));
}
