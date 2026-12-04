// Gentle push-notification opt-in for The Bangladesh Times.
//
// The push service worker (sw.js, served from the site root) belongs
// to the ad partner Monetag — it delivers breaking-news alerts and may
// also deliver sponsored messages; the Privacy Policy says so plainly.
// Nothing here may ever trouble the reader, so the rules are strict:
//
//   - Never prompt on page load. The banner appears only after the
//     reader has engaged — scrolled a little, or spent ~30 seconds
//     reading — and only once per visit at most.
//   - The browser permission prompt is asked ONLY after the reader
//     taps Allow in our own banner. No direct requestPermission() on
//     load, no popups, no blocking overlays.
//   - A dismissal or a denial is remembered in localStorage and the
//     reader is never asked again — until they switch notifications
//     back on from the footer themselves.
//   - If the service worker is missing or registration fails (for
//     example while sw.js is not deployed yet), the failure is silent
//     and session-only: nothing is remembered permanently, so a later
//     visit can try again once the file exists.

export type PushChoice = "granted" | "denied" | "dismissed";

const CHOICE_KEY = "tbt-push-choice";
const SESSION_SKIP_KEY = "tbt-push-skip-session";

export function pushSupported(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.isSecureContext &&
      "serviceWorker" in navigator &&
      "Notification" in window
    );
  } catch {
    return false;
  }
}

export function getPushChoice(): PushChoice | null {
  try {
    const raw = localStorage.getItem(CHOICE_KEY);
    return raw === "granted" || raw === "denied" || raw === "dismissed"
      ? raw
      : null;
  } catch {
    return null;
  }
}

export function setPushChoice(choice: PushChoice): void {
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

export function clearPushChoice(): void {
  try {
    localStorage.removeItem(CHOICE_KEY);
  } catch {
    /* nothing stored */
  }
}

/** True when this session already failed to register — do not retry. */
export function sessionSkipped(): boolean {
  try {
    return sessionStorage.getItem(SESSION_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

function markSessionSkipped(): void {
  try {
    sessionStorage.setItem(SESSION_SKIP_KEY, "1");
  } catch {
    /* nothing stored */
  }
}

/**
 * Register the push service worker and ask the browser for
 * notification permission. Returns "granted" when the reader is now
 * subscribed, "denied" when they said no, and "unavailable" when the
 * worker could not be registered at all (missing file, unsupported
 * browser, private mode). Callers must only call this from a direct
 * user gesture (the banner's Allow button or the footer switch).
 */
export async function enablePushNotifications(): Promise<
  "granted" | "denied" | "unavailable"
> {
  if (!pushSupported()) return "unavailable";
  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    });
  } catch {
    // Worker missing or registration refused: silent, session-only.
    markSessionSkipped();
    return "unavailable";
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      setPushChoice("granted");
      return "granted";
    }
    // Denied (or dismissed prompt): remember it, never ask again.
    setPushChoice("denied");
    try {
      await registration.unregister();
    } catch {
      /* already gone */
    }
    return "denied";
  } catch {
    markSessionSkipped();
    return "unavailable";
  }
}

/** Turn notifications off: unregister the worker, remember the choice. */
export async function disablePushNotifications(): Promise<void> {
  setPushChoice("denied");
  try {
    const registration =
      await navigator.serviceWorker.getRegistration("/");
    if (registration) await registration.unregister();
  } catch {
    /* already gone */
  }
}

/** True when push is currently on for this reader. */
export function isPushOn(): boolean {
  if (getPushChoice() !== "granted") return false;
  try {
    return Notification.permission === "granted";
  } catch {
    return false;
  }
}
