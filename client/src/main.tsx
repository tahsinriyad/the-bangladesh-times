import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, lazy, StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

// Speed (Batch B2-5): the admin console is ~40 pages and was bundled
// into the PUBLIC homepage JavaScript (816KB of admin inputs in the
// 1.29MB bundle) even though readers never open it. It now loads on
// demand, only when the secret admin path renders — the public bundle
// drops by roughly a third and the admin still works exactly as
// before, just fetched when needed.
const AdminApp = lazy(() => import("./admin/AdminApp"));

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

// F9: no ErrorBoundary existed — any render throw white-screened
// the whole portal. This catches it and offers a reload instead.
class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    console.error("The Bangladesh Times render error:", error);
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
        <h1>The Bangladesh Times</h1>
        <p>Something went wrong loading this page.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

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
        <ErrorBoundary>
        {isAdminHost() ? (
          <Suspense fallback={null}>
            <AdminApp />
          </Suspense>
        ) : (
          <App />
        )}
        </ErrorBoundary>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
