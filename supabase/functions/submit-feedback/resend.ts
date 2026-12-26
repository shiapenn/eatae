/**
 * ## Modification Guide
 * Delivery: sends feedback notification emails via the Resend REST API with a bounded timeout.
 * Security: HTML-escapes all user-supplied fields; never logs RESEND_API_KEY or user email addresses.
 * Resilience: missing API key, non-2xx responses, and network/timeout errors never throw.
 */

export const RESEND_API_URL = "https://api.resend.com/emails";
export const DEFAULT_FEEDBACK_FROM = "Eatae Feedback <info@eatae.xyz>";
export const DEFAULT_FEEDBACK_TO = "info@eatae.xyz";
export const DEFAULT_RESEND_TIMEOUT_MS = 10_000;

export interface FeedbackNotification {
  category: string;
  message: string;
  userEmail: string;
  currentUrl: string;
  browserInfo: string;
  deviceInfo: string;
  locationCity: string | null;
  locationCountry: string | null;
  createdAt: string;
}

export interface ResendLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface SendFeedbackEmailConfig {
  apiKey: string | null | undefined;
  from?: string | null;
  to?: string | readonly string[] | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  logger?: Partial<ResendLogger>;
}

export interface SendFeedbackEmailResult {
  sent: boolean;
  skipped?: boolean;
  status?: number;
  errorCode?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function parseReplyToEmail(email: string | null | undefined): string | undefined {
  const trimmed = email?.trim() ?? "";
  if (!trimmed || trimmed.length > 254 || /[\r\n\s<>]/.test(trimmed)) {
    return undefined;
  }
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf("@")) {
    return undefined;
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (
    local.length > 64 ||
    domain.length < 3 ||
    !domain.includes(".") ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.includes("..")
  ) {
    return undefined;
  }
  return trimmed;
}

function parseNotifyFrom(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    return DEFAULT_FEEDBACK_FROM;
  }
  return trimmed;
}

function parseNotifyTo(value: string | readonly string[] | null | undefined): string[] {
  const rawList = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const cleaned = rawList
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && !/[\r\n]/.test(entry));
  return cleaned.length > 0 ? cleaned : [DEFAULT_FEEDBACK_TO];
}

export function formatFeedbackLocation(city: string | null, country: string | null): string {
  const parts = [city?.trim(), country?.trim()].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : "Unknown";
}

export function buildFeedbackEmailHtml(feedback: FeedbackNotification): string {
  const category = escapeHtml(feedback.category);
  const userEmail = escapeHtml(feedback.userEmail.trim() || "Unknown");
  const message = escapeHtml(feedback.message);
  const currentUrl = escapeHtml(feedback.currentUrl.trim() || "Unknown");
  const browserInfo = escapeHtml(feedback.browserInfo.trim() || "Unknown");
  const deviceInfo = escapeHtml(feedback.deviceInfo.trim() || "Unknown");
  const location = escapeHtml(
    formatFeedbackLocation(feedback.locationCity, feedback.locationCountry)
  );
  const createdAt = escapeHtml(feedback.createdAt.trim() || "Unknown");

  return [
    "<h2>New Feedback Received</h2>",
    `<p><strong>Category:</strong> ${category}</p>`,
    `<p><strong>From:</strong> ${userEmail}</p>`,
    "<p><strong>Message:</strong></p>",
    `<blockquote style="border-left: 3px solid #ccc; padding-left: 10px; margin-left: 0; white-space: pre-wrap;">${message}</blockquote>`,
    "<hr>",
    "<h3>Metadata</h3>",
    "<ul>",
    `  <li><strong>URL:</strong> ${currentUrl}</li>`,
    `  <li><strong>Browser:</strong> ${browserInfo}</li>`,
    `  <li><strong>Device:</strong> ${deviceInfo}</li>`,
    `  <li><strong>Location:</strong> ${location}</li>`,
    `  <li><strong>Submitted:</strong> ${createdAt}</li>`,
    "</ul>",
  ].join("\n");
}

export async function sendFeedbackEmail(
  feedback: FeedbackNotification,
  config: SendFeedbackEmailConfig
): Promise<SendFeedbackEmailResult> {
  const logger: ResendLogger = {
    info: config.logger?.info ?? console.log,
    warn: config.logger?.warn ?? console.warn,
    error: config.logger?.error ?? console.error,
  };

  const safeCategory = feedback.category.replace(/[\r\n]+/g, " ").trim() || "other";
  const apiKey = (config.apiKey ?? "").trim();
  if (!apiKey) {
    logger.info("submit-feedback: RESEND_API_KEY not configured, skipping email notification", {
      category: safeCategory,
    });
    return { sent: false, skipped: true };
  }

  const from = parseNotifyFrom(config.from);
  const to = parseNotifyTo(config.to);
  const replyTo = parseReplyToEmail(feedback.userEmail);
  const subject = `[Eatae Feedback] ${safeCategory}`;
  const html = buildFeedbackEmailHtml(feedback);

  const payload: Record<string, unknown> = {
    from,
    to,
    subject,
    html,
  };
  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const timeoutMs =
    typeof config.timeoutMs === "number" &&
    Number.isFinite(config.timeoutMs) &&
    config.timeoutMs > 0
      ? config.timeoutMs
      : DEFAULT_RESEND_TIMEOUT_MS;

  const fetchFn = config.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    await response.body?.cancel().catch(() => {});

    if (!response.ok) {
      logger.error("submit-feedback: Resend email delivery failed", {
        category: safeCategory,
        status: response.status,
      });
      return {
        sent: false,
        status: response.status,
        errorCode: `http_${response.status}`,
      };
    }

    logger.info("submit-feedback: email notification sent", {
      category: safeCategory,
      status: response.status,
    });
    return { sent: true, status: response.status };
  } catch (error) {
    const rawName = error instanceof Error ? error.name : "";
    const errorName = /^[A-Za-z0-9_]{1,40}$/.test(rawName) ? rawName : "Error";
    const errorCode =
      errorName === "TimeoutError" || errorName === "AbortError"
        ? "resend_timeout"
        : "resend_network_error";
    logger.error("submit-feedback: Resend email delivery error", {
      category: safeCategory,
      errorCode,
      errorName,
    });
    return { sent: false, errorCode };
  }
}
