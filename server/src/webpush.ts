// Web Push delivery for The Bangladesh Times (RFC 8291 + RFC 8292 /
// VAPID), using only Node's built-in crypto — no new dependency.
//
// Why this file exists: the admin Push page could only *store*
// notifications, because (a) the VAPID keys were missing and (b) no
// push-subscription storage existed in the schema at all, so even
// with the keys there were no endpoints to deliver to. The
// subscriptions table (drizzle/0016) fixes (b); this module fixes the
// delivery itself. The VAPID keys still come from the environment
// (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, set in Vercel Production) —
// no key value is ever generated, stored or logged here.
//
// Key format: the keys are the raw base64url values `web-push`
// generateVAPIDKeys produces — the public key is the 65-byte
// uncompressed P-256 point, the private key is the 32-byte scalar.
// Both are validated before any send; a malformed key is reported as
// not_configured, never as a failed delivery.

import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign as cryptoSign,
} from "node:crypto";

export interface PushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface PushSendResult {
  ok: boolean;
  /** HTTP status from the push service (0 when the request failed). */
  status: number;
  /** True when the push service says the subscription is gone
   *  (404/410): the stored row should be deleted. */
  expired: boolean;
  error?: string;
}

/* --------------------------- base64url helpers --------------------------- */

export function base64UrlEncode(data: Buffer | Uint8Array): string {
  return Buffer.from(data)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function base64UrlDecode(value: string): Buffer {
  const cleaned = value.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

function isBase64Url(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}

/* ------------------------------ VAPID keys ------------------------------- */

/** Generates a fresh VAPID key pair (raw base64url, web-push format).
 *  Used only by local tooling/tests — production keys are set in
 *  Vercel and never generated here. */
export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: base64UrlEncode(ecdh.getPublicKey()),
    privateKey: base64UrlEncode(ecdh.getPrivateKey()),
  };
}

function vapidPrivateKeyObject(privateKey: string) {
  const priv = base64UrlDecode(privateKey);
  if (priv.length !== 32) {
    throw new Error("VAPID_PRIVATE_KEY must be the 32-byte base64url scalar.");
  }
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(priv);
  const pub = ecdh.getPublicKey();
  return createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(pub.subarray(1, 33)),
      y: base64UrlEncode(pub.subarray(33, 65)),
      d: base64UrlEncode(priv),
    },
    format: "jwk",
  });
}

/** DER (what Node returns) -> raw R||S (what JWT ES256 needs). */
function derToRawSignature(der: Buffer): Buffer {
  // P-256 signatures are always short-form DER (total < 128 bytes):
  // 0x30 <len> 0x02 <lenR> R 0x02 <lenS> S.
  let offset = 2;
  const lengthByte = der[1];
  if (lengthByte !== undefined && (lengthByte & 0x80) !== 0) {
    // Long-form length (defensive; not expected for P-256).
    offset = 2 + (lengthByte & 0x7f);
  }
  const readInt = (): Buffer => {
    if (der[offset] !== 0x02) throw new Error("Invalid ECDSA signature.");
    const len = der[offset + 1];
    if (len === undefined) throw new Error("Invalid ECDSA signature.");
    const value = der.subarray(offset + 2, offset + 2 + len);
    if (value.length !== len) throw new Error("Invalid ECDSA signature.");
    offset += 2 + len;
    // Strip a leading zero byte added for sign-bit padding.
    return value.length === 33 && value[0] === 0x00
      ? value.subarray(1)
      : value;
  };
  const r = readInt();
  const s = readInt();
  if (r.length > 32 || s.length > 32) {
    throw new Error("Invalid ECDSA signature.");
  }
  return Buffer.concat([
    Buffer.concat([Buffer.alloc(32 - r.length), r]),
    Buffer.concat([Buffer.alloc(32 - s.length), s]),
  ]);
}

function buildVapidJwt(
  audience: string,
  keys: VapidKeys,
  subject: string,
): string {
  const header = base64UrlEncode(
    Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const payload = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: subject,
      }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const der = cryptoSign(
    null,
    Buffer.from(signingInput),
    vapidPrivateKeyObject(keys.privateKey),
  );
  return `${signingInput}.${base64UrlEncode(derToRawSignature(der))}`;
}

/* ------------------------- RFC 8291 encryption --------------------------- */

function hkdfExtract(salt: Buffer, ikm: Buffer): Buffer {
  return createHmac("sha256", salt).update(ikm).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  // length is always <= 32 here, so a single HMAC block suffices.
  return createHmac("sha256", prk)
    .update(Buffer.concat([info, Buffer.from([0x01])]))
    .digest()
    .subarray(0, length);
}

/** Encrypts `plaintext` for one subscription (aes128gcm content
 *  encoding). Returns the exact bytes + headers to POST. */
export function encryptPushPayload(
  subscription: PushSubscription,
  plaintext: string,
): { body: Buffer; salt: Buffer; serverPublicKey: Buffer } {
  const receiverPublicKey = base64UrlDecode(subscription.p256dh);
  if (receiverPublicKey.length !== 65 || receiverPublicKey[0] !== 0x04) {
    throw new Error("Invalid subscription p256dh key.");
  }
  const authSecret = base64UrlDecode(subscription.auth);
  if (authSecret.length !== 16) {
    throw new Error("Invalid subscription auth secret.");
  }
  const salt = randomBytes(16);
  const local = createECDH("prime256v1");
  local.generateKeys();
  const serverPublicKey = local.getPublicKey();
  const sharedSecret = local.computeSecret(receiverPublicKey);

  const prk = hkdfExtract(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    receiverPublicKey,
    serverPublicKey,
  ]);
  const nonceInfo = Buffer.concat([
    Buffer.from("Content-Encoding: nonce\0", "utf8"),
    receiverPublicKey,
    serverPublicKey,
  ]);
  // RFC 8291 §3.4 (aes128gcm): the content-encryption key is 16
  // bytes and the nonce is 12 bytes.
  const cek = hkdfExpand(prk, keyInfo, 16);
  const nonce = hkdfExpand(prk, nonceInfo, 12);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const padded = Buffer.concat([
    Buffer.from(plaintext, "utf8"),
    Buffer.from([0x02]),
  ]);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final()]);
  const tag = cipher.getAuthTag();

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  const body = Buffer.concat([
    salt,
    rs,
    Buffer.from([serverPublicKey.length]),
    serverPublicKey,
    ciphertext,
    tag,
  ]);
  return { body, salt, serverPublicKey };
}

/* ------------------------------- delivery -------------------------------- */

function validateVapidKeys(keys: VapidKeys): string | null {
  if (!isBase64Url(keys.publicKey) || !isBase64Url(keys.privateKey)) {
    return "VAPID keys must be base64url values.";
  }
  try {
    const pub = base64UrlDecode(keys.publicKey);
    if (pub.length !== 65 || pub[0] !== 0x04) {
      return "VAPID_PUBLIC_KEY must be the 65-byte uncompressed P-256 point.";
    }
    const priv = base64UrlDecode(keys.privateKey);
    if (priv.length !== 32) {
      return "VAPID_PRIVATE_KEY must be the 32-byte base64url scalar.";
    }
    // Throws on a private scalar that is not a valid P-256 key.
    vapidPrivateKeyObject(keys.privateKey);
  } catch (e) {
    return e instanceof Error ? e.message : "Invalid VAPID keys.";
  }
  return null;
}

/** Sends one push message. `payload` is the JSON string the service
 *  worker shows as the notification. Never throws for a delivery
 *  failure — the result carries the status instead. */
export async function sendWebPush(
  subscription: PushSubscription,
  payload: string,
  keys: VapidKeys,
  subject = "mailto:info@thebangladeshtimes.asf.run",
): Promise<PushSendResult> {
  const keyError = validateVapidKeys(keys);
  if (keyError) return { ok: false, status: 0, expired: false, error: keyError };
  let endpoint: URL;
  try {
    endpoint = new URL(subscription.endpoint);
  } catch {
    return { ok: false, status: 0, expired: true, error: "Invalid endpoint URL." };
  }
  if (endpoint.protocol !== "https:") {
    return { ok: false, status: 0, expired: true, error: "Endpoint must be https." };
  }
  let encrypted;
  try {
    encrypted = encryptPushPayload(subscription, payload);
  } catch (e) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: e instanceof Error ? e.message : "Encryption failed.",
    };
  }
  let jwt: string;
  try {
    jwt = buildVapidJwt(endpoint.origin, keys, subject);
  } catch (e) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: e instanceof Error ? e.message : "VAPID signing failed.",
    };
  }
  try {
    const res = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        "Content-Encoding": "aes128gcm",
        Encryption: `salt=${base64UrlEncode(encrypted.salt)}`,
        "Crypto-Key": `dh=${base64UrlEncode(encrypted.serverPublicKey)}; p256ecdsa=${keys.publicKey}`,
        Authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
        "Content-Type": "application/octet-stream",
        TTL: "86400",
      },
      body: encrypted.body,
      signal: AbortSignal.timeout(10_000),
    });
    const ok = res.status === 200 || res.status === 201 || res.status === 202;
    return {
      ok,
      status: res.status,
      expired: res.status === 404 || res.status === 410,
      error: ok ? undefined : `Push service answered HTTP ${res.status}.`,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: e instanceof Error ? e.message : "Push request failed.",
    };
  }
}
