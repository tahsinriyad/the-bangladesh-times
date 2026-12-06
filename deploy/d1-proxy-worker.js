// Cloudflare Worker: authenticated SQL proxy in front of the portal's
// D1 database (the-bangladesh-times).
//
// Why this exists: the site runs on Vercel, and D1's REST API needs a
// Cloudflare API token. Minting one requires dashboard access we do
// not automate; a Worker with a D1 binding needs no token at all —
// the binding is the credential, and callers authenticate with a
// shared secret (DB_PROXY_SECRET, set as a Worker secret and as a
// Vercel env var; never committed).
//
// Protocol: POST { queries: [{ sql, params }] } with
// Authorization: Bearer <DB_PROXY_SECRET>.
// Response: { results: [{ rows: [[...], ...] }] } — raw row arrays in
// column order, which is exactly what drizzle-orm/sqlite-proxy wants.
// Statements run sequentially in request order; on failure the
// response is HTTP 500 with { error, failedIndex, results }.
//
// Deploy: PUT /accounts/<id>/workers/scripts/tbt-db-proxy with a
// d1 binding named DB and a secret_text binding DB_PROXY_SECRET.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true });
    }
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405 });
    }
    const auth = request.headers.get("authorization") ?? "";
    if (!env.DB_PROXY_SECRET || auth !== `Bearer ${env.DB_PROXY_SECRET}`) {
      return new Response("unauthorized", { status: 401 });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "bad json" }, { status: 400 });
    }
    const queries = body?.queries;
    if (!Array.isArray(queries) || queries.length === 0 || queries.length > 500) {
      return Response.json({ error: "queries required (1-500)" }, { status: 400 });
    }
    if (body.batch) {
      // Transactional batch (used for bulk import): D1 executes the
      // whole set atomically and far faster than sequential prepares.
      try {
        const stmts = queries.map((q) => env.DB.prepare(q.sql).bind(...(q.params ?? [])));
        const out = await env.DB.batch(stmts);
        return Response.json({
          results: out.map((r) => ({ rows: (r.results ?? []).map((row) => Object.values(row)) })),
        });
      } catch (e) {
        return Response.json({ error: String(e?.message ?? e) }, { status: 500 });
      }
    }
    const results = [];
    for (const q of queries) {
      try {
        const stmt = env.DB.prepare(q.sql).bind(...(q.params ?? []));
        const rows = await stmt.raw();
        results.push({ rows });
      } catch (e) {
        return Response.json(
          { error: String(e?.message ?? e), failedIndex: results.length, results },
          { status: 500 },
        );
      }
    }
    return Response.json({ results });
  },
};
