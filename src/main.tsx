// Application entry point
// v1.3 - Sentry error monitoring
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App.tsx";
import "./index.css";

/**
 * Sentry initialization
 *
 * ## Modification Guide
 * - Set VITE_SENTRY_DSN in your environment to enable error reporting.
 *   Without a DSN the SDK is a no-op (enabled=false).
 * - PII is stripped in `beforeSend` — never relax this without a privacy review.
 * - Sample rate kept low (10%) to limit quota usage; raise per environment.
 */
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
  enabled: import.meta.env.PROD && Boolean(import.meta.env.VITE_SENTRY_DSN),
  tracesSampleRate: 0.1,
  beforeSend(event) {
    if (event.user) {
      delete event.user.email;
      delete event.user.username;
      delete event.user.ip_address;
    }
    return event;
  },
});

const container = document.getElementById("root");
if (!container) throw new Error("Root container #root not found");

createRoot(container).render(<App />);
