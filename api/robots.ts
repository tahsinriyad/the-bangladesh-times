// GET /robots.txt — served by Vercel at the site root (rewrite in
// vercel.json). The content is the portal's own robots policy, the
// same text the getRobotsTxt action returns inside the Muse runtime:
// every crawler welcome, the personal Saved / Recently Read views
// disallowed, and the sitemap named on the canonical domain.

import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";

export default function handler(_req: VercelReq, res: VercelRes) {
  const text = [
    "# robots.txt for The Bangladesh Times",
    "# Every crawler is welcome across the whole portal. The Saved",
    "# and Recently Read views are personal and carry nothing to",
    "# index, so their query forms are disallowed.",
    "User-agent: *",
    "Allow: /",
    "Disallow: /?section=saved",
    "Disallow: /?section=history",
    "",
    `Sitemap: ${siteOrigin()}/sitemap.xml`,
    "",
  ].join("\n");
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=3600");
  res.status(200).send(text);
}
