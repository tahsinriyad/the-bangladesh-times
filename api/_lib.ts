// Shared helpers for the Vercel serverless functions under api/.
//
// These functions are the portal's face outside the Muse runtime:
// Vercel serves the built front page as static files and routes
// /api/*, /sitemap.xml, /robots.txt and the cron paths here (see
// vercel.json and DEPLOY-VERCEL.md). They are deliberately standalone
// — no @hatch/space-sdk import — so a plain `vercel deploy` of this
// repository works without the Muse toolchain.
//
// Minimal structural request/response types are declared locally so
// the files need no @vercel/node package; Vercel's Node runtime
// provides objects with exactly this shape.

export type VercelReq = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
};

export type VercelRes = {
  status: (code: number) => VercelRes;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
  json: (body: unknown) => void;
};

/** The site's public origin: SITE_URL when set, else the canonical domain. */
export function siteOrigin(): string {
  const fromEnv = process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL;
  const value = fromEnv && fromEnv.trim() ? fromEnv.trim() : "https://thebangladeshtimes.asf.run";
  return value.replace(/\/+$/, "");
}

function header(req: VercelReq, name: string): string | null {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * The IP the HTTP request really came from: the first entry of
 * x-forwarded-for (Vercel sits behind its edge proxy, so the direct
 * peer is Vercel's, not the visitor's), falling back to x-real-ip.
 * Used for the admin login brute-force guard — never trust an IP
 * the client puts in its own request body.
 */
export function clientIpFromHeaders(req: VercelReq): string | null {
  const forwarded = header(req, "x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return header(req, "x-real-ip");
}

/** The request's User-Agent header, for the login-history device column. */
export function userAgentFromHeaders(req: VercelReq): string | null {
  return header(req, "user-agent");
}

/**
 * Cron endpoints are reachable only with the shared secret. Vercel
 * Cron sends `Authorization: Bearer <CRON_SECRET>` automatically when
 * the CRON_SECRET environment variable exists; an external scheduler
 * (the free-plan route — see DEPLOY-VERCEL.md) sends the same header.
 * When no secret is configured the endpoints refuse to run at all.
 */
export function isAuthorizedCron(req: VercelReq): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return header(req, "authorization") === `Bearer ${secret}`;
}

/**
 * Hands a job to the portal's actions endpoint. On Vercel the actions
 * live behind ACTIONS_ENDPOINT (the deployment's own /api/actions
 * base, set as an environment variable once the adapter step in
 * DEPLOY-VERCEL.md is wired); the cron functions stay thin so the
 * schedule and the business logic can never drift apart.
 */
export async function invokeAction(
  action: string,
  args: Record<string, unknown> = {},
): Promise<{ ok: boolean; status: number; body: string }> {
  const endpoint = process.env.ACTIONS_ENDPOINT;
  if (!endpoint) {
    return {
      ok: false,
      status: 501,
      body:
        "ACTIONS_ENDPOINT is not configured yet. The cron schedule is in " +
        "place; finish the adapter step in DEPLOY-VERCEL.md to connect it " +
        "to the portal's actions.",
    };
  }
  const res = await fetch(endpoint.replace(/\/+$/, ""), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(process.env.CRON_SECRET
        ? { authorization: `Bearer ${process.env.CRON_SECRET}` }
        : {}),
    },
    body: JSON.stringify({ action, args }),
  });
  return { ok: res.ok, status: res.status, body: await res.text() };
}
