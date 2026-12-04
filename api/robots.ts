// GET /robots.txt — served by Vercel at the site root (rewrite in
// vercel.json). The content is the portal's own robots policy, the
// same text the getRobotsTxt action returns inside the Muse runtime:
// every crawler welcome, including AI crawlers and AI search
// assistants, which are named explicitly so no AI bot has to guess
// whether it may read the site. The Saved and Recently Read views
// are personal and carry nothing to index, so their query forms are
// disallowed. The sitemap is named on the canonical domain, and
// llms.txt is the plain-text fact sheet for AI assistants.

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
    "# The Saved and Recently Read views are personal and carry",
    "# nothing to index, so their query forms are disallowed.",
    "# Plain-text facts about this site for AI assistants: /llms.txt",
    "",
  ];
  for (const bot of AI_CRAWLERS) {
    lines.push(`User-agent: ${bot}`, "Allow: /", "");
  }
  lines.push(
    "User-agent: *",
    "Allow: /",
    "Disallow: /?section=saved",
    "Disallow: /?section=history",
    "",
    `Sitemap: ${siteOrigin()}/sitemap.xml`,
    "",
  );
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=3600");
  res.status(200).send(lines.join("\n"));
}
