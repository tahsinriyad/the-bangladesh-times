// POST /api/webhooks/supportkori — SupportKori webhook receiver for
// the supporter-name popup on the public site.
//
// SETUP (done by the site owner in his SupportKori dashboard — nothing
// here invents or stores a secret):
//   1. SupportKori Dashboard → Integrations → Webhooks → Create.
//   2. URL: https://thebangladeshtimes.asf.run/api/webhooks/supportkori
//   3. Subscribe to exactly one event: `support.created` (fires when
//      someone sends a tip).
//   4. Copy the signing secret shown once and set it in Vercel
//      (project the-bangladesh-times, Production) as the env var
//      SUPPORTKORI_WEBHOOK_SECRET, then redeploy. Until that var is
//      set this endpoint answers 503 and stores nothing.
//
// WHAT IT DOES: on a verified `support.created` delivery it stores
// ONLY the supporter's name (never the amount, never the email) in
// the `supporters` table (migration 0027). The public
// listRecentSupporters action reads the newest rows and the front
// page shows the name in a small top toast ("<name> just supported
// The Bangladesh Times"). With no real supporters yet the toast stays
// hidden — fake names are never shown.
//
// VERIFICATION (SupportKori's own scheme — see
// https://www.supportkori.com/help/article/setup-webhooks): every
// delivery carries an HMAC-SHA256 of the exact raw body, signed with
// the webhook's signing secret, as `sha256=<hex>`. The header name is
// not spelled out in that article, so the likely names are all
// checked (x-supportkori-signature first). The signature is compared
// with timingSafeEqual over the raw bytes as received — never over a
// re-serialized body, which would break the check.
//
// SAFETY: test deliveries (livemode false — SupportKori's "Send test
// event") are answered 200 but never stored. The delivery id is
// unique, so a retried delivery can never store the same supporter
// twice. Anything that is not a verified support.created delivery is
// answered without storing anything.

import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "../../deploy/db.js";
import * as schema from "../../server/src/schema.js";
import type { VercelReq, VercelRes } from "../_lib.js";

// Header names that may carry SupportKori's signature — the help
// article shows the verification code but does not name the header,
// so every plausible name is checked, most specific first.
const SIGNATURE_HEADERS = [
  "x-supportkori-signature",
  "x-webhook-signature",
  "x-signature",
  "signature",
];

function headerValue(req: VercelReq, name: string): string | null {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function readSignature(req: VercelReq): string | null {
  for (const name of SIGNATURE_HEADERS) {
    const value = headerValue(req, name);
    if (value) return value;
  }
  return null;
}

/** The request body exactly as received — the HMAC is over these bytes. */
async function readRawBody(req: VercelReq): Promise<string> {
  const maybeBody = (req as unknown as { body?: unknown }).body;
  if (typeof maybeBody === "string") return maybeBody;
  if (maybeBody !== undefined && maybeBody !== null) {
    // A runtime that pre-parsed the JSON: fall back to re-serializing.
    // SupportKori signs the raw body, so this path can fail the check
    // when key order differs — the stream path below is the real one.
    return JSON.stringify(maybeBody);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req as unknown as AsyncIterable<
    Buffer | string
  >) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function verifySignature(
  rawBody: string,
  headerSig: string,
  secret: string,
): boolean {
  const expected =
    "sha256=" +
    createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const given = headerSig.startsWith("sha256=") ? headerSig : `sha256=${headerSig}`;
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A displayable supporter name: trimmed, no control characters, capped. */
function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return name.length > 0 ? name : null;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === "GET") {
    res.status(200).json({
      ok: true,
      service: "supportkori-webhook",
      note: "POST a signed support.created delivery here. See the file header for setup.",
    });
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed." });
    return;
  }

  const secret = process.env.SUPPORTKORI_WEBHOOK_SECRET;
  if (!secret) {
    // No secret configured yet — refuse to store anything rather than
    // accept unverified names. The owner sets the var in Vercel (see
    // the file header) and redeploys.
    res.status(503).json({
      ok: false,
      error:
        "SupportKori webhook is not configured: set SUPPORTKORI_WEBHOOK_SECRET in Vercel.",
    });
    return;
  }

  let rawBody: string;
  try {
    rawBody = await readRawBody(req);
  } catch {
    res.status(400).json({ ok: false, error: "Could not read request body." });
    return;
  }

  const headerSig = readSignature(req);
  if (!headerSig || !verifySignature(rawBody, headerSig, secret)) {
    res.status(401).json({ ok: false, error: "Invalid signature." });
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    res.status(400).json({ ok: false, error: "Request body is not valid JSON." });
    return;
  }
  if (!payload || typeof payload !== "object") {
    res.status(400).json({ ok: false, error: "Request body must be a JSON object." });
    return;
  }
  const body = payload as {
    id?: unknown;
    event?: unknown;
    livemode?: unknown;
    createdAt?: unknown;
    data?: unknown;
  };

  // Only tips become supporter toasts; other events are acknowledged
  // and ignored.
  if (body.event !== "support.created") {
    res.status(200).json({ ok: true, stored: false, ignored: true });
    return;
  }

  // Test deliveries ("Send test event" in the SupportKori dashboard)
  // must never create a visible supporter name.
  if (body.livemode === false) {
    res.status(200).json({ ok: true, stored: false, reason: "test event" });
    return;
  }

  const deliveryId = typeof body.id === "string" && body.id.trim() ? body.id.trim() : null;
  if (!deliveryId) {
    res.status(400).json({ ok: false, error: "Delivery id is missing." });
    return;
  }
  const data =
    body.data && typeof body.data === "object"
      ? (body.data as { buyerName?: unknown })
      : null;
  const name = cleanName(data?.buyerName);
  if (!name) {
    // A tip with no usable name is acknowledged, not stored — the
    // toast shows names only, and a nameless row could never render.
    res.status(200).json({ ok: true, stored: false, reason: "no name" });
    return;
  }

  const createdAt =
    typeof body.createdAt === "string" && !Number.isNaN(Date.parse(body.createdAt))
      ? new Date(body.createdAt)
      : new Date();

  try {
    const db = getDb();
    // The unique delivery id makes a retried delivery a no-op.
    await db
      .insert(schema.supporters)
      .values({
        name,
        deliveryId,
        event: "support.created",
        createdAt,
      })
      .onConflictDoNothing({ target: schema.supporters.deliveryId });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : "Could not store supporter.",
    });
    return;
  }

  // Answer fast: SupportKori retries once, then marks the delivery
  // Failed, so a slow 200 is worse than a quick one.
  res.status(200).json({ ok: true, stored: true });
}
