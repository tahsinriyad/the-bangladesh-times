#!/usr/bin/env node
/**
 * admin-deploy-check.mjs — verify a Vercel production deployment of
 * The Bangladesh Times (team MARTELLO-CUP) and its live public site.
 *
 * Worker E4 (Sector E) — ADMIN-PLAN.md deploy check. Read-only: it only
 * calls the Vercel connector's list_deployments / get_deployment and
 * fetches public URLs. It never deploys, never writes anything, and
 * never prints secrets (only deployment ids, states, URLs and HTTP
 * statuses are printed).
 *
 * Usage:
 *   node scripts/admin-deploy-check.mjs [deployment-id | latest] [--json]
 *   node scripts/admin-deploy-check.mjs --help
 *
 *   deployment-id   a Vercel deployment id (dpl_...) or deployment URL;
 *                   "latest" (the default) checks the newest production
 *                   deployment.
 *   --json          print the final summary as JSON instead of text.
 *
 * Exit codes:
 *   0  production deployment is READY and the public site answers
 *      (homepage + /api/health are up). The admin subdomain is reported
 *      but never fails the check on its own — see below.
 *   1  production deployment is not READY, or the public site is down
 *      (homepage or /api/health not answering with a 2xx/3xx status).
 *   2  usage error, or the Vercel lookup itself failed (bad id, no
 *      deployments found, connector error).
 *
 * Admin subdomain (admin.thebangladeshtimes.asf.run):
 *   Per ADMIN-PLAN.md the subdomain is a BLOCKED manual step — it still
 *   has to be added in Vercel (Settings -> Domains) and given a CNAME
 *   at ready.bd. Until then it will not resolve. This script reports
 *   that honestly as NOT_CONFIGURED (a warning, not a silent pass and
 *   not a failure of the production deploy check). If DNS resolves but
 *   the host does not answer, that is reported as a warning too.
 *
 * Requires: /opt/hatch/bin/vercel (connected). No dependencies.
 */

import { execFile } from "node:child_process";
import { resolve as dnsResolve } from "node:dns/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const VERCEL_BIN =
  process.env.VERCEL_BIN || "/opt/hatch/bin/vercel";
const TEAM_ID = "team_qBjd4oPnSqhHaoHA7tm6XSdO"; // MARTELLO-CUP
const TEAM_SLUG = "martello-cup";
const PROJECT_ID = "prj_ZcALlR2MgsU6NFDgGCBYXeEzGOr1";
const PROJECT_NAME = "the-bangladesh-times";
const PUBLIC_HOST = "thebangladeshtimes.asf.run";
const ADMIN_HOST = "admin.thebangladeshtimes.asf.run";
const FETCH_TIMEOUT_MS = 15_000;

const USAGE = `Usage: node scripts/admin-deploy-check.mjs [deployment-id | latest] [--json]

  deployment-id   Vercel deployment id (dpl_...) or deployment URL.
                  "latest" (default) checks the newest production deployment.
  --json          print the summary as JSON instead of text.
  --help, -h      show this help.

Checks: deployment readyState/target/URL via the Vercel connector
(read-only), then the live public homepage and /api/health, then
whether ${ADMIN_HOST} resolves and answers (reported honestly as
NOT_CONFIGURED while the Vercel domain + ready.bd CNAME steps in
ADMIN-PLAN.md are still pending). Exit 0 only when the production
deployment is READY and the public site is up.`;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function fail(message, code = 2) {
  console.error(`ERROR: ${message}`);
  process.exit(code);
}

function shortSha(sha) {
  return typeof sha === "string" && sha.length > 7 ? sha.slice(0, 7) : sha ?? null;
}

function fmtTime(ms) {
  if (!ms) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Run one read-only Vercel connector tool and parse its result. Throws on failure. */
async function vercelCall(toolName, args) {
  let stdout;
  try {
    ({ stdout } = await execFileAsync(
      VERCEL_BIN,
      ["call-tool", "--name", toolName, "--arguments-json", JSON.stringify(args)],
      { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 },
    ));
  } catch (err) {
    const detail = (err.stderr || err.message || String(err)).trim().split("\n")[0];
    throw new Error(`vercel ${toolName} failed to run (${detail}). Is the Vercel connector connected? Run: ${VERCEL_BIN} status`);
  }
  let envelope;
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new Error(`vercel ${toolName} returned output that is not JSON.`);
  }
  if (envelope.isError) {
    const text = envelope.content?.[0]?.text ?? "unknown error";
    throw new Error(`vercel ${toolName} error: ${String(text).slice(0, 500)}`);
  }
  const text = envelope.content?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error(`vercel ${toolName} returned an unexpected response shape.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`vercel ${toolName} returned a result that is not JSON.`);
  }
}

/** Fetch a URL with a timeout; returns { ok, status, ms } — never throws. */
async function probeUrl(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "user-agent": "tbt-admin-deploy-check/1.0" },
    });
    // Drain nothing: only the status matters; do not print bodies.
    await res.body?.cancel?.().catch(() => {});
    return { ok: true, status: res.status, ms: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      status: null,
      ms: Date.now() - started,
      error: err?.name === "TimeoutError" ? "timeout" : String(err?.cause?.code || err?.name || err),
    };
  }
}

/** Fetch /api/health and report status + whether it says ok (no body printed). */
async function probeHealth(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "user-agent": "tbt-admin-deploy-check/1.0", accept: "application/json" },
    });
    let healthy = null;
    try {
      const body = await res.clone().json();
      if (body && typeof body === "object") {
        if (typeof body.ok === "boolean") healthy = body.ok;
        else if (typeof body.status === "string") healthy = body.status === "ok";
      }
    } catch {
      healthy = null; // non-JSON body: judge by status code only
    }
    await res.body?.cancel?.().catch(() => {});
    return { ok: true, status: res.status, ms: Date.now() - started, healthy };
  } catch (err) {
    return {
      ok: false,
      status: null,
      ms: Date.now() - started,
      error: err?.name === "TimeoutError" ? "timeout" : String(err?.cause?.code || err?.name || err),
    };
  }
}

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const positional = [];
  let json = false;
  for (const arg of argv) {
    if (arg === "--json") json = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else if (arg.startsWith("-")) {
      fail(`unknown option: ${arg}\n${USAGE}`, 2);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length > 1) {
    fail(`expected at most one deployment id, got ${positional.length}.\n${USAGE}`, 2);
  }
  return { deploymentId: positional[0] ?? "latest", json };
}

// ---------------------------------------------------------------------------
// Deployment lookup (read-only Vercel calls)
// ---------------------------------------------------------------------------

async function resolveDeployment(deploymentId) {
  if (deploymentId === "latest") {
    let data;
    try {
      data = await vercelCall("list_deployments", {
        projectId: PROJECT_ID,
        teamId: TEAM_ID,
        target: "production",
        limit: 1,
      });
    } catch (err) {
      fail(err.message, 2);
    }
    // Shape: { result: { deployments: { deployments: [...] } } }
    const list =
      data?.result?.deployments?.deployments ??
      data?.result?.deployments ??
      data?.deployments ??
      [];
    if (!Array.isArray(list) || list.length === 0) {
      fail(`no production deployments found for ${PROJECT_NAME} (team ${TEAM_SLUG}).`, 2);
    }
    // list_deployments entries lack `alias`, so enrich the newest one via
    // get_deployment — that is what tells us the real public host
    // (thebangladeshtimes.asf.run) to probe. Fall back to the list entry
    // if the detail call fails.
    const newest = list[0];
    try {
      const data = await vercelCall("get_deployment", {
        idOrUrl: newest.id,
        teamId: TEAM_ID,
      });
      const full = data?.result?.deployment ?? data?.deployment ?? null;
      if (full && typeof full === "object") {
        return { deployment: full, via: "list_deployments + get_deployment (latest production)" };
      }
    } catch {
      // Fall through to the list entry below.
    }
    return { deployment: newest, via: "list_deployments (latest production)" };
  }
  let data;
  try {
    data = await vercelCall("get_deployment", {
      idOrUrl: deploymentId,
      teamId: TEAM_ID,
    });
  } catch (err) {
    fail(err.message, 2);
  }
  const deployment = data?.result?.deployment ?? data?.deployment ?? null;
  if (!deployment || typeof deployment !== "object") {
    fail(`deployment not found: ${deploymentId}`, 2);
  }
  return { deployment, via: "get_deployment" };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const { deploymentId, json } = parseArgs(process.argv.slice(2));
  const checks = [];
  const addCheck = (name, status, detail) => checks.push({ name, status, detail });

  // 1. Deployment state from Vercel (read-only).
  const { deployment, via } = await resolveDeployment(deploymentId);
  const readyState = deployment.readyState ?? deployment.state ?? "UNKNOWN";
  const target = deployment.target ?? "unknown";
  const deployUrl = deployment.url
    ? `https://${deployment.url.replace(/^https?:\/\//, "")}`
    : null;
  const aliases = Array.isArray(deployment.alias) ? deployment.alias : [];
  const publicHost = aliases.includes(PUBLIC_HOST)
    ? PUBLIC_HOST
    : deployment.url
      ? deployment.url.replace(/^https?:\/\//, "")
      : PUBLIC_HOST;
  const commitSha = deployment.meta?.githubCommitSha ?? null;
  const createdAt = deployment.createdAt ?? deployment.created ?? null;

  const deployReady = readyState === "READY";
  const deployIsProd = target === "production";
  addCheck(
    "deployment",
    deployReady && deployIsProd ? "PASS" : "FAIL",
    `readyState=${readyState} target=${target} url=${deployUrl ?? "n/a"}`,
  );

  // 2. Live public homepage.
  const homeUrl = `https://${publicHost}/`;
  const home = await probeUrl(homeUrl);
  const homeUp = home.ok && home.status >= 200 && home.status < 400;
  addCheck(
    "public homepage",
    homeUp ? "PASS" : "FAIL",
    home.ok
      ? `${homeUrl} -> HTTP ${home.status} (${home.ms} ms)`
      : `${homeUrl} -> unreachable (${home.error}, ${home.ms} ms)`,
  );

  // 3. Live /api/health.
  const healthUrl = `https://${publicHost}/api/health`;
  const health = await probeHealth(healthUrl);
  const healthUp =
    health.ok && health.status >= 200 && health.status < 300 && health.healthy !== false;
  addCheck(
    "public /api/health",
    healthUp ? "PASS" : "FAIL",
    health.ok
      ? `${healthUrl} -> HTTP ${health.status}` +
        (health.healthy === null ? "" : ` healthy=${health.healthy}`) +
        ` (${health.ms} ms)`
      : `${healthUrl} -> unreachable (${health.error}, ${health.ms} ms)`,
  );

  // 4. Admin subdomain — reported honestly, never fails the check alone.
  //    (Blocked manual step in ADMIN-PLAN.md: add the domain in Vercel
  //    Settings -> Domains, then a CNAME `admin` -> cname.vercel-dns.com
  //    at ready.bd.)
  let admin;
  let adminDetail;
  try {
    const addresses = await dnsResolve(ADMIN_HOST);
    const adminUrl = `https://${ADMIN_HOST}/`;
    const probe = await probeUrl(adminUrl);
    if (probe.ok) {
      admin = "PASS";
      adminDetail = `${ADMIN_HOST} resolves (${addresses.join(", ")}) and answers: ${adminUrl} -> HTTP ${probe.status} (${probe.ms} ms)`;
    } else {
      admin = "WARN";
      adminDetail = `${ADMIN_HOST} resolves (${addresses.join(", ")}) but does not answer: ${adminUrl} -> ${probe.error} (${probe.ms} ms)`;
    }
  } catch (err) {
    admin = "WARN";
    adminDetail =
      `${ADMIN_HOST} does NOT resolve (DNS: ${err?.code || err?.message || err}). ` +
      `NOT_CONFIGURED — the domain still needs adding in Vercel (project ${PROJECT_NAME} -> Settings -> Domains) ` +
      `plus a CNAME host "admin" -> cname.vercel-dns.com at ready.bd (see ADMIN-PLAN.md). The admin UI is not live yet; this is expected until those steps are done.`;
  }
  addCheck("admin subdomain", admin, adminDetail);

  const fatalFailed = checks.some(
    (c) => c.status === "FAIL" && c.name !== "admin subdomain",
  );
  const overall = fatalFailed ? "FAIL" : "PASS";
  const exitCode = fatalFailed ? 1 : 0;

  const summary = {
    project: PROJECT_NAME,
    team: TEAM_SLUG,
    projectId: PROJECT_ID,
    deployment: {
      id: deployment.id ?? null,
      lookup: via,
      readyState,
      target,
      url: deployUrl,
      aliases,
      commit: shortSha(commitSha),
      createdAt: fmtTime(createdAt),
    },
    checks,
    overall,
    adminNote:
      "Admin subdomain is WARN-only by design: it is a blocked manual step (ADMIN-PLAN.md) and does not fail this check.",
  };

  if (json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`The Bangladesh Times — deploy check (${PROJECT_NAME}, team ${TEAM_SLUG})`);
    console.log(`Deployment : ${deployment.id ?? "n/a"} (via ${via})`);
    console.log(`  readyState: ${readyState}`);
    console.log(`  target    : ${target}`);
    console.log(`  url       : ${deployUrl ?? "n/a"}`);
    if (aliases.length) console.log(`  aliases   : ${aliases.join(", ")}`);
    if (commitSha) console.log(`  commit    : ${shortSha(commitSha)} (${deployment.meta?.githubCommitRef ?? "?"})`);
    if (createdAt) console.log(`  created   : ${fmtTime(createdAt)}`);
    console.log("");
    for (const c of checks) {
      console.log(`[${c.status}] ${c.name}: ${c.detail}`);
    }
    console.log("");
    console.log(`Overall: ${overall}${fatalFailed ? " — production deployment is not READY or the public site is down." : " — production deployment is READY and the public site is up."}`);
    if (admin === "WARN") {
      console.log("Note: admin subdomain not live yet (see WARN above) — expected until the Vercel domain + ready.bd CNAME steps in ADMIN-PLAN.md are done.");
    }
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(`ERROR: unexpected failure: ${err?.message || err}`);
  process.exit(2);
});
