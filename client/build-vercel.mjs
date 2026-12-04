// Vercel client build for The Bangladesh Times.
//
// Replaces the Muse runtime's SDK bundler (client/build.mjs, which
// needs @hatch/space-sdk) with a plain esbuild + Tailwind CLI build,
// so the front page can be rebuilt anywhere — including on a fresh
// checkout — without the Muse toolchain. Run with:
//
//   bun run build:client:vercel        (package.json script)
//   node client/build-vercel.mjs       (from the repository root)
//
// What it does:
//   1. Bundles client/src/main.tsx with esbuild (React, JSX automatic,
//      production NODE_ENV, minified, content-hashed asset names).
//      CSS imports are ignored here — Tailwind handles the stylesheet.
//      Image/font files are copied into client/dist/assets with hashed
//      names, exactly like the SDK build did.
//   2. Builds client/src/theme.css with the Tailwind v4 CLI (the
//      theme uses @import "tailwindcss" and @theme), also hashed.
//   3. Writes client/dist/index.html from client/index.html, swapping
//      the dev `<script src="./src/main.tsx">` for the hashed
//      stylesheet + bundle tags, in the same shape the SDK build
//      produced (so Vercel serves the same document it served before).
//
// The canonical domain, GTM snippet and SITE_URL behaviour live in
// client/index.html / client/src/seo.ts and are copied untouched.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT = join(ROOT, "client");
const DIST = join(CLIENT, "dist");
const ASSETS = join(DIST, "assets");

function hash8(bytes) {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 8);
}

function run(cmd, args, opts = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = execFile(cmd, args, opts, (err, stdout, stderr) => {
      if (err) {
        reject(
          new Error(
            `${cmd} ${args.join(" ")} failed: ${stderr || err.message}`,
          ),
        );
        return;
      }
      resolvePromise({ stdout, stderr });
    });
    child.stdout?.pipe(process.stdout);
    child.stderr?.pipe(process.stderr);
  });
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(ASSETS, { recursive: true });

  // 1. Stylesheet via the Tailwind v4 CLI.
  const cssTmp = join(ASSETS, ".theme.tmp.css");
  const tailwindBin = join(
    ROOT,
    "node_modules",
    "@tailwindcss",
    "cli",
    "dist",
    "index.mjs",
  );
  await run(process.execPath, [
    tailwindBin,
    "-i",
    join(CLIENT, "src", "theme.css"),
    "-o",
    cssTmp,
    "--minify",
  ]);
  const cssBytes = await readFile(cssTmp);
  const cssName = `index-${hash8(cssBytes)}.css`;
  await rename(cssTmp, join(ASSETS, cssName));
  console.log(`css  ${cssName} (${cssBytes.length} bytes)`);

  // 2. JavaScript bundle via esbuild.
  const result = await esbuild.build({
    entryPoints: [join(CLIENT, "src", "main.tsx")],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: {
      ".css": "empty",
      ".png": "file",
      ".jpg": "file",
      ".jpeg": "file",
      ".webp": "file",
      ".svg": "file",
      ".ico": "file",
    },
    outdir: ASSETS,
    entryNames: "[name]-[hash]",
    assetNames: "[name]-[hash]",
    // Imported images must resolve to /assets/<name>-<hash>.<ext> in the
    // served bundle. Without this, esbuild emits bare relative URLs
    // ("./<name>-<hash>.png") which the browser resolves against the
    // document URL ("/"), so every bundled image 404s at the site root
    // and shows a broken-image icon — that is exactly what happened to
    // the footer logos, the developer photo and the masthead wordmark.
    publicPath: "/assets/",
    metafile: true,
    logLevel: "info",
  });
  const outputs = Object.keys(result.metafile.outputs);
  const jsOut = outputs.find((o) => o.endsWith(".js"));
  if (!jsOut) throw new Error("esbuild produced no JS output");
  // The entry is main.tsx, so esbuild names it main-<hash>.js; the
  // site's document expects index-<hash>.js (the SDK build's name).
  const jsBase = jsOut.split("/").pop();
  const jsHash = jsBase.replace(/^main-/, "").replace(/\.js$/, "");
  const jsName = `index-${jsHash}.js`;
  await rename(join(ROOT, jsOut), join(ASSETS, jsName));
  const jsBytes = await readFile(join(ASSETS, jsName));
  console.log(`js   ${jsName} (${jsBytes.length} bytes)`);
  for (const out of outputs) {
    if (out !== jsOut && !out.endsWith(".js")) {
      console.log(`asset ${out.split("/").pop()}`);
    }
  }

  // 3. Document: copy client/index.html, swap the dev script tag for
  //    the hashed stylesheet + bundle tags before </head>.
  //
  //    The document is written twice: dist/index.html is the Muse
  //    space entry (space.json "entry") and must stay, while
  //    dist/app.html is the copy Vercel serves — .vercelignore keeps
  //    dist/index.html OUT of the Vercel deployment, because a static
  //    file at "/" is served before any vercel.json rewrite is
  //    evaluated, and the "/" → /api/prerender rewrite (C5) only
  //    fires when no static file matches "/". Both files have
  //    identical content.
  const html = await readFile(join(CLIENT, "index.html"), "utf8");
  const devTag = '<script src="./src/main.tsx" type="module"></script>';
  if (!html.includes(devTag)) {
    throw new Error(`client/index.html no longer contains ${devTag}`);
  }
  const built = html
    .replace(devTag, "")
    .replace(
      "</head>",
      `<link rel="stylesheet" crossorigin href="./assets/${cssName}"><script type="module" crossorigin src="./assets/${jsName}"></script></head>`,
    );
  await writeFile(join(DIST, "index.html"), built);
  await writeFile(join(DIST, "app.html"), built);
  console.log(`html index.html + app.html`);

  // 4. Static root files: everything in client/public/ is copied
  //    verbatim to the site root (favicon.png, apple-touch-icon.png
  //    and favicon.ico). These files
  //    must live at the domain root, outside the hashed assets, and the
  //    build wipes dist/ first, so copying here is what makes them
  //    survive every rebuild. Files are copied as-is: no hashing, no
  //    renaming, no minifying (a service worker must keep its exact
  //    name and content).
  const pubDir = join(CLIENT, "public");
  try {
    const pubFiles = (await readdir(pubDir)).sort();
    for (const file of pubFiles) {
      await copyFile(join(pubDir, file), join(DIST, file));
      console.log(`root ${file}`);
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    console.log("root (no client/public/ — nothing to copy)");
  }

  // 5. Sanity: the bundle must not reference the Muse SDK at all.
  if (jsBytes.toString("utf8").includes("space-sdk")) {
    throw new Error("built bundle still references @hatch/space-sdk");
  }
  console.log("done.");
}

await main();
