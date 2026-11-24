/** ## Modification Guide: fetch-based Paddle Billing API v1 client (injectable fetchFn, sandbox/live base URLs, trimmed API keys). */
import { ProviderLookupError, ValidationError } from "../core/errors.ts";

export const PADDLE_SANDBOX_BASE_URL = "https://sandbox-api.paddle.com";
export const PADDLE_LIVE_BASE_URL = "https://api.paddle.com";
export const DEFAULT_PADDLE_API_TIMEOUT_MS = 8_000;

export interface PaddleBillingCycle {
  interval: "day" | "week" | "month" | "year";
  frequency: number;
}

export interface PaddlePriceDetails {
  id: string;
  product_id: string;
  status: string;
  unit_price: {
    amount: string;
    currency_code: string;
  };
  billing_cycle: PaddleBillingCycle | null;
  tax_mode: string | null;
}

export class PaddlePriceNotFoundError extends Error {
  readonly priceId: string;
  constructor(priceId: string) {
    super(`Paddle price not found: ${priceId}`);
    this.name = "PaddlePriceNotFoundError";
    this.priceId = priceId;
  }
}

export interface PaddleApiClientOptions {
  apiKey: string;
  livemode: boolean;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface PaddleApiClient {
  readonly baseUrl: string;
  readonly livemode: boolean;
  getPrice: (priceId: string) => Promise<PaddlePriceDetails>;
}

function parseBillingCycle(raw: unknown): PaddleBillingCycle | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProviderLookupError("Paddle price billing_cycle is malformed");
  }
  const obj = raw as Record<string, unknown>;
  const interval = obj.interval;
  const frequency = obj.frequency;
  if (
    (interval !== "day" && interval !== "week" && interval !== "month" && interval !== "year") ||
    typeof frequency !== "number" ||
    !Number.isInteger(frequency) ||
    frequency <= 0
  ) {
    throw new ProviderLookupError("Paddle price billing_cycle has invalid interval or frequency");
  }
  return { interval, frequency };
}

export function createPaddleApiClient(options: PaddleApiClientOptions): PaddleApiClient {
  const apiKey = typeof options.apiKey === "string" ? options.apiKey.trim() : "";
  if (!apiKey) {
    throw new ValidationError("PaddleApiClient requires a non-empty apiKey", "apiKey");
  }
  const baseUrl = options.livemode ? PADDLE_LIVE_BASE_URL : PADDLE_SANDBOX_BASE_URL;
  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_PADDLE_API_TIMEOUT_MS;

  return {
    baseUrl,
    livemode: options.livemode,
    getPrice: async (priceId: string): Promise<PaddlePriceDetails> => {
      const trimmedId = priceId.trim();
      if (!trimmedId) {
        throw new ValidationError("priceId is required", "priceId");
      }
      const url = `${baseUrl}/prices/${encodeURIComponent(trimmedId)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
          signal: controller.signal,
        });
      } catch (err) {
        if (controller.signal.aborted) {
          throw new ProviderLookupError(`Paddle API request timed out after ${timeoutMs}ms`);
        }
        throw new ProviderLookupError(
          `Paddle API request failed: ${err instanceof Error ? err.message : "network_error"}`
        );
      } finally {
        clearTimeout(timer);
      }

      if (res.status === 404) {
        throw new PaddlePriceNotFoundError(trimmedId);
      }
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }

      let payload: Record<string, unknown>;
      try {
        const parsed = await res.json();
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("not_object");
        }
        payload = parsed as Record<string, unknown>;
      } catch {
        throw new ProviderLookupError("Paddle API returned invalid JSON");
      }

      const data = payload.data;
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new ProviderLookupError("Paddle API price response missing data object");
      }
      const d = data as Record<string, unknown>;
      const unitPrice = d.unit_price as Record<string, unknown> | undefined;
      if (
        typeof d.id !== "string" ||
        typeof d.product_id !== "string" ||
        typeof d.status !== "string" ||
        !unitPrice ||
        typeof unitPrice.amount !== "string" ||
        typeof unitPrice.currency_code !== "string"
      ) {
        throw new ProviderLookupError("Paddle API price response missing required fields");
      }
      if (d.id !== trimmedId) {
        throw new ProviderLookupError(
          `Paddle API price response id mismatch: expected ${trimmedId}, got ${d.id}`
        );
      }

      return {
        id: d.id,
        product_id: d.product_id,
        status: d.status,
        unit_price: {
          amount: unitPrice.amount,
          currency_code: unitPrice.currency_code,
        },
        billing_cycle: parseBillingCycle(d.billing_cycle),
        tax_mode: typeof d.tax_mode === "string" ? d.tax_mode : null,
      };
    },
  };
}
