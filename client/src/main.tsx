import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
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

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <App />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
