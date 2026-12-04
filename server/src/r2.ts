// Cloudflare R2 uploads for the admin panel (server/src/r2.ts).
//
// Uploads go to R2 with an S3 SigV4-signed PUT, using only node:crypto
// and fetch — no new dependencies. Nothing is ever stored in the repo
// or on ephemeral disk.
//
// Required env vars (all four, or the upload refuses with a clear
// error naming the missing ones):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
//
// The stored object's URL is the R2 S3 endpoint URL
// (https://<bucket>.<account>.r2.cloudflarestorage.com/<key>). If the
// bucket is later fronted by a public custom domain, swap
// publicUrlForKey to that domain — the key layout stays the same.

import { createHash, createHmac } from "node:crypto";

export const R2_ENV_VARS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
] as const;

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

/** Reads the R2 env vars. Returns { config } when all four are set,
 *  otherwise { missing } naming exactly which are absent. Values are
 *  never logged or returned. */
export function getR2Config(): { config: R2Config } | { missing: string[] } {
  const values: Record<string, string | undefined> = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET: process.env.R2_BUCKET,
  };
  const missing = R2_ENV_VARS.filter((name) => !values[name]);
  if (missing.length > 0) return { missing };
  return {
    config: {
      accountId: values.R2_ACCOUNT_ID as string,
      accessKeyId: values.R2_ACCESS_KEY_ID as string,
      secretAccessKey: values.R2_SECRET_ACCESS_KEY as string,
      bucket: values.R2_BUCKET as string,
    },
  };
}

export function r2ObjectUrl(config: R2Config, key: string): string {
  return `https://${config.bucket}.${config.accountId}.r2.cloudflarestorage.com/${key}`;
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * PUTs one object to R2 with an S3 SigV4-signed request.
 * Returns the stored key and its URL. Throws a plain Error with the
 * R2 HTTP status when the upload is rejected.
 */
export async function uploadToR2(
  config: R2Config,
  key: string,
  body: Buffer,
  contentType: string,
): Promise<{ key: string; url: string }> {
  const host = `${config.bucket}.${config.accountId}.r2.cloudflarestorage.com`;
  const url = `https://${host}/${key}`;
  const region = "auto";
  const service = "s3";
  const now = new Date();
  const amzDate = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    `/${encodeURIComponent(key).replace(/%2F/g, "/")}`,
    "",
    `content-type:${contentType}`,
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
    "",
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "content-type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization,
    },
    body: new Uint8Array(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `R2 upload failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 300)}` : ""}.`,
    );
  }
  return { key, url: r2ObjectUrl(config, key) };
}

/** A dated, collision-free object key under the admin prefix. */
export function adminUploadKey(filename: string): string {
  const safe = filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
  const stamp = new Date().toISOString().slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 8);
  return `admin/${stamp}/${Date.now()}-${rand}-${safe || "file"}`;
}

/** The object key behind a stored R2 URL (the path after the host),
 *  or null when the URL is not an R2 URL we recognise. */
export function r2KeyFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith(".r2.cloudflarestorage.com")) return null;
    const key = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
    return key || null;
  } catch {
    return null;
  }
}

/**
 * DELETEs one object from R2 with an S3 SigV4-signed request.
 * A 404 (already gone) counts as deleted. Throws a plain Error
 * with the R2 HTTP status on any other rejection.
 */
export async function deleteFromR2(
  config: R2Config,
  key: string,
): Promise<void> {
  const host = `${config.bucket}.${config.accountId}.r2.cloudflarestorage.com`;
  const url = `https://${host}/${key}`;
  const region = "auto";
  const service = "s3";
  const now = new Date();
  const amzDate = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex("");
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "DELETE",
    `/${encodeURIComponent(key).replace(/%2F/g, "/")}`,
    "",
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
    "",
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization,
    },
  });
  if (res.status === 404) return;
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `R2 delete failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 300)}` : ""}.`,
    );
  }
}
