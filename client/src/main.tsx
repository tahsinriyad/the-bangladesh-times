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

// Host routing for the admin panel (ADMIN-PLAN.md): the same bundle
// and the same Vercel project serve both hosts. The admin subdomain
// (admin.thebangladeshtimes.asf.run, or any host starting with
// "admin.") renders AdminApp; every other host renders the public App.
// Locally, localhost / 127.0.0.1 with ?admin=1 renders the admin for
// testing (the subdomain does not resolve until the Vercel domain +
// ready.bd DNS steps are done). The admin is never served at the
// public /admin path.
function isAdminHost(): boolean {
  const host = window.location.hostname;
  if (
    host === "admin.thebangladeshtimes.asf.run" ||
    host.startsWith("admin.")
  ) {
    return true;
  }
  if (host === "localhost" || host === "127.0.0.1") {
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
