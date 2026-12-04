#!/usr/bin/env node
// Admin smoke test — The Bangladesh Times (Sector E, worker E1).
//
// Serves a built client/dist directory locally, then verifies, with plain
// fetch (and node:http only where fetch cannot go — see below):
//   (1) the public homepage loads with Host thebangladeshtimes.asf.run
//       and shows the public site, not the admin;
//   (2) the same bundle with Host admin.thebangladeshtimes.asf.run serves
//       the admin login page — the built bundle must contain the admin
//       entry (host-routing string + admin marker) and the admin host
//       must serve index.html;
//   (3) POST ./actions {action:"adminSetupStatus", args:{}} returns a
//       JSON answer (not a 404/500);
//   (4) POST ./actions {action:"getSiteSettings", args:{}} returns
//       maintenance/site data;
//   (5) GET ./actions lists the admin* actions.
//
// Usage:
//   node scripts/admin-smoke-test.mjs <dist-dir> [base-url] [--port N]
//
//   <dist-dir>  path to the built client/dist directory (required).
//   [base-url]  base URL the ./actions checks run against. Defaults to
//               the local static server started by this script — which
//               has no actions backend, so checks (3)-(5) will honestly
//               FAIL unless you point at a backend, e.g. the deployed
//               site: https://thebangladeshtimes.asf.run
//   --port N    port for the local static server (default: ephemeral).
//
// Prints PASS/FAIL per check, exits 0 only if every check passes, and
// never prints secrets: only HTTP statuses, JSON key names, marker
// names and counts are ever logged — never response bodies.
//
// NOTE on Host headers: fetch() treats `Host` as a forbidden header and
// silently drops it, so the two Host-routing checks (1) and (2b) use
// node:http directly. Everything else uses global fetch.

import { createServer, request as httpRequest } from "node:http";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC_HOST = "thebangladeshtimes.asf.run";
const ADMIN_HOST = "admin.thebangladeshtimes.asf.run";
const FETCH_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------- args ---

function usageError(message) {
  console.error(`error: ${message}`);
  console.error("usage: node scripts/admin-smoke-test.mjs <dist-dir> [base-url] [--port N]");
  process.exit(2);
}

function parseArgs(argv) {
  const positional = [];
  let port = 0;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("usage: node scripts/admin-smoke-test.mjs <dist-dir> [base-url] [--port N]");
      console.log("  <dist-dir>  built client/dist directory (required)");
      console.log("  [base-url]  base URL for the ./actions checks (default: local server)");
      console.log("  --port N    port for the local static server (default: ephemeral)");
      process.exit(0);
    } else if (arg === "--port") {
      const value = argv[++i];
      port = Number(value);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        usageError(`--port expects an integer 0-65535, got ${JSON.stringify(value)}`);
      }
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        usageError(`--port expects an integer 0-65535, got ${JSON.stringify(arg)}`);
      }
    } else if (arg.startsWith("-")) {
      usageError(`unknown option ${JSON.stringify(arg)}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length < 1) usageError("missing <dist-dir>");
  if (positional.length > 2) usageError("too many arguments (expected <dist-dir> [base-url])");
  return { distDir: resolve(positional[0]), baseUrl: positional[1] ?? null, port };
}

// ------------------------------------------------------- static server ---

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function serveStatic(distDir) {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    // The static server has no actions backend: answer ./actions with an
    // honest 404 JSON instead of the SPA fallback, so the actions checks
    // fail loudly rather than passing on index.html.
    if (url.pathname === "/actions" || url.pathname.startsWith("/actions/")) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "no actions backend on this static server" }));
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    // Traversal-safe: resolve inside distDir, reject escapes.
    const filePath = resolve(join(distDir, `.${sep}${pathname.replace(/^\//, "")}`));
    const root = resolve(distDir) + sep;
    if (!filePath.startsWith(root)) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("forbidden");
      return;
    }
    let target = filePath;
    try {
      // SPA fallback: unknown paths serve index.html (same as Vercel).
      if (!existsSync(target) || statSync(target).isDirectory()) target = join(distDir, "index.html");
      if (!existsSync(target)) throw new Error("index.html missing");
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[extname(target)] ?? "application/octet-stream" });
    createReadStream(target).pipe(res);
  });
}

function listen(server, port) {
  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolvePromise(server.address().port));
  });
}

// ------------------------------------------------------------- fetchers ---

// Raw HTTP request (node:http) — the only way to send a custom Host
// header, which fetch() forbids. Used for checks (1) and (2b) only.
function requestWithHost(url, host) {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      url,
      { method: "GET", headers: { host }, timeout: FETCH_TIMEOUT_MS },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolvePromise({
            status: res.statusCode ?? 0,
            contentType: res.headers["content-type"] ?? "",
            text: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    req.end();
  });
}

async function postAction(baseUrl, action) {
  const res = await fetch(`${baseUrl}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args: {} }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function getActionsList(baseUrl) {
  const res = await fetch(`${baseUrl}/actions`, {
    method: "GET",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

// ---------------------------------------------------------- bundle scan ---

function collectBundleFiles(distDir) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs|html|css)$/.test(entry.name)) files.push(full);
    }
  };
  walk(distDir);
  return files;
}

function bundleContains(distDir, needle) {
  return collectBundleFiles(distDir).some((file) => readFileSync(file, "utf8").includes(needle));
}

// ---------------------------------------------------------------- checks ---

const results = [];
function report(name, passed, detail) {
  results.push({ name, passed });
  console.log(`${passed ? "PASS" : "FAIL"} - ${name}${detail ? ` (${detail})` : ""}`);
}

async function main() {
  const { distDir, baseUrl: baseUrlArg, port } = parseArgs(process.argv.slice(2));

  if (!existsSync(distDir) || !statSync(distDir).isDirectory()) {
    usageError(`dist directory not found: ${distDir}`);
  }
  if (!existsSync(join(distDir, "index.html"))) {
    usageError(`no index.html in dist directory: ${distDir}`);
  }

  const server = serveStatic(distDir);
  const actualPort = await listen(server, port);
  const localUrl = `http://127.0.0.1:${actualPort}`;
  const baseUrl = (baseUrlArg ?? localUrl).replace(/\/$/, "");
  const usingLocalForActions = baseUrl === localUrl;
  console.log(`serving ${distDir} at ${localUrl}`);
  console.log(
    usingLocalForActions
      ? "actions checks target the local static server (no actions backend — expect them to FAIL unless a base URL is passed)"
      : `actions checks target ${baseUrl}`,
  );

  try {
    // (1) Public homepage with the public Host: public site, not admin.
    try {
      const res = await requestWithHost(`${localUrl}/`, PUBLIC_HOST);
      const isHtml = res.contentType.includes("text/html");
      const hasPublicShell =
        res.text.includes("data-generated-space-root") && res.text.includes("Bangladesh Times");
      const hasAdminLeak =
        res.text.includes("tbt-admin-token") || res.text.includes("Admin Login");
      report(
        "(1) public host serves the public site",
        res.status === 200 && isHtml && hasPublicShell && !hasAdminLeak,
        `Host ${PUBLIC_HOST} -> HTTP ${res.status}, ` +
          `public shell ${hasPublicShell ? "found" : "missing"}` +
          (hasAdminLeak ? ", admin strings leaked into static HTML" : ""),
      );
    } catch (err) {
      report("(1) public host serves the public site", false, `request failed: ${err.message}`);
    }

    // (2) Admin host: bundle contains the admin entry + admin host serves index.html.
    try {
      const hasHostRouting = bundleContains(distDir, ADMIN_HOST);
      const adminMarkers = ["AdminApp", "tbt-admin-token", "adminLogin"].filter((m) =>
        bundleContains(distDir, m),
      );
      const res = await requestWithHost(`${localUrl}/`, ADMIN_HOST);
      const servesIndex =
        res.status === 200 &&
        res.contentType.includes("text/html") &&
        res.text.includes("data-generated-space-root");
      report(
        "(2) admin host serves the admin login page",
        hasHostRouting && adminMarkers.length > 0 && servesIndex,
        `bundle: host-routing ${hasHostRouting ? "found" : "MISSING"}, ` +
          `admin markers found: ${adminMarkers.length ? adminMarkers.join(", ") : "none"}; ` +
          `Host ${ADMIN_HOST} -> HTTP ${res.status}, index.html ${servesIndex ? "served" : "not served"}`,
      );
    } catch (err) {
      report("(2) admin host serves the admin login page", false, `request failed: ${err.message}`);
    }

    // (3) adminSetupStatus answers JSON (not 404/500).
    try {
      const { status, json } = await postAction(baseUrl, "adminSetupStatus");
      const isJsonObject = json !== null && typeof json === "object" && !Array.isArray(json);
      // 503 with a JSON body is the documented honest "not configured"
      // answer from the actions endpoint — accept it, fail on 404/500.
      const ok = isJsonObject && status !== 404 && status !== 500;
      report(
        "(3) POST adminSetupStatus returns a JSON answer",
        ok,
        `HTTP ${status}, JSON object ${isJsonObject ? "yes" : "no"}` +
          (isJsonObject ? `, keys: ${Object.keys(json).join(", ") || "(none)"}` : ""),
      );
    } catch (err) {
      report("(3) POST adminSetupStatus returns a JSON answer", false, `request failed: ${err.message}`);
    }

    // (4) getSiteSettings returns maintenance/site data.
    try {
      const { status, json } = await postAction(baseUrl, "getSiteSettings");
      const isJsonObject = json !== null && typeof json === "object" && !Array.isArray(json);
      const keys = isJsonObject ? Object.keys(json) : [];
      const hasSiteData = ["maintenanceMode", "maintenance", "siteName", "name", "site"].some((k) =>
        keys.includes(k),
      );
      report(
        "(4) POST getSiteSettings returns maintenance/site data",
        status === 200 && isJsonObject && hasSiteData,
        `HTTP ${status}, keys: ${keys.join(", ") || "(none)"}`,
      );
    } catch (err) {
      report("(4) POST getSiteSettings returns maintenance/site data", false, `request failed: ${err.message}`);
    }

    // (5) GET ./actions lists the admin* actions.
    try {
      const { status, json } = await getActionsList(baseUrl);
      const actions =
        json && typeof json === "object" && Array.isArray(json.actions) ? json.actions : null;
      const adminActions = actions ? actions.filter((a) => typeof a === "string" && a.startsWith("admin")) : [];
      report(
        "(5) GET ./actions includes the admin* actions",
        status === 200 &&
          actions !== null &&
          adminActions.includes("adminSetupStatus") &&
          adminActions.length >= 2,
        `HTTP ${status}, ${actions ? `${actions.length} actions total, ${adminActions.length} admin*` : "no actions array in response"}`,
      );
    } catch (err) {
      report("(5) GET ./actions includes the admin* actions", false, `request failed: ${err.message}`);
    }
  } finally {
    server.close();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error(`error: ${err.message}`);
  process.exit(1);
});
