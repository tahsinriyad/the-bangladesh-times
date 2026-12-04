import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import AdminApp from "./admin/AdminApp";
import "./theme.css";

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// A crawler that reached the prerendered page (see api/prerender.ts)
// got its headlines as plain HTML in a #prerendered block next to
// the app root. Once the app mounts, that block is redundant —
// remove it so a reader who landed on the crawler page sees only
// the live app, never a duplicated list above it.
document.getElementById("prerendered")?.remove();

// The app uses its own QueryClient now (the Muse runtime's shared
// spaceQueryClient belonged to @hatch/space-sdk, which the client no
// longer imports — the app invalidates its own queries after
// mutations, see App.tsx). Keep BOTH the `hatch-space-root` class AND
// the `data-hatch-space-root` attribute on the outer div: the SDK
// styles select on `.hatch-space-root[data-hatch-space-root]` to
// apply mobile safe-area insets (notches, gesture bars, etc.), correct
// viewport sizing, and the hosting header/chrome offsets — dropping
// either breaks layout silently.
const queryClient = new QueryClient();

// Routing for the management console (ADMIN-PLAN.md): the console
// renders ONLY at one fixed path on the main domain — the exact
// pathname checked below — and nowhere else. It is never served at
// a public path, never linked from the public site, and never listed
// in the sitemap or robots.txt. Locally, localhost / 127.0.0.1 with
// ?admin=1 renders it for testing only.
function isAdminHost(): boolean {
  if (window.location.pathname === "/p6TD6XqgW81KLEp5EUOPJA") {
    return true;
  }
  if (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1") {
    return new URLSearchParams(window.location.search).get("admin") === "1";
  }
  return false;
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        {isAdminHost() ? <AdminApp /> : <App />}
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
