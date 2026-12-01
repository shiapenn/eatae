/** ## Modification Guide: fetch-based Paddle Billing API v1 client (injectable fetchFn, sandbox/live base URLs, trimmed API keys). */
import { ProviderLookupError, ValidationError } from "../core/errors.ts";

export const PADDLE_SANDBOX_BASE_URL = "https://sandbox-api.paddle.com";
export const PADDLE_LIVE_BASE_URL = "https://api.paddle.com";
export const DEFAULT_PADDLE_API_TIMEOUT_MS = 8_000;

export interface PaddleBillingCycle {
  interval: "day" | "week" | "month" | "year";
  frequency: number;
}

export interface PaddleQuantity {
  minimum: number;
  maximum: number;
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
  quantity: PaddleQuantity | null;
  tax_mode: string | null;
}

export interface PaddleCustomer {
  id: string;
  email: string;
  status: string;
}

export interface PaddleTransaction {
  id: string;
  status: string;
  customer_id: string | null;
  priceIds: string[];
  checkout: {
    url: string | null;
  };
  subscription_id?: string | null;
  currency_code?: string | null;
  total_cents?: number | null;
  tax_cents?: number | null;
  grand_total_cents?: number | null;
  grand_total_tax_cents?: number | null;
  custom_data?: Record<string, unknown> | null;
}

export type PaddleProrationBillingMode =
  "prorated_immediately" | "full_immediately" | "do_not_bill";
export type PaddleOnPaymentFailure = "prevent_change" | "apply_change";

export interface PaddleSubscription {
  id: string;
  status: string;
  customer_id: string | null;
  priceId?: string | null;
  billingCycle?: "monthly" | "annual" | null;
  current_billing_period?: {
    starts_at: string | null;
    ends_at: string | null;
  } | null;
  next_billed_at?: string | null;
  canceled_at?: string | null;
  scheduled_change: {
    action: string;
    effective_at: string | null;
  } | null;
  management_urls: {
    update_payment_method: string | null;
    cancel: string | null;
  };
}

export class PaddleNotFoundError extends ProviderLookupError {
  readonly resourceId: string;
  constructor(resource: string, resourceId: string) {
    super(`Paddle ${resource} not found: ${resourceId}`);
    this.name = "PaddleNotFoundError";
    this.resourceId = resourceId;
  }
}

export class PaddleHttpError extends ProviderLookupError {
  readonly httpStatus: number;
  constructor(httpStatus: number) {
    super(`Paddle API returned HTTP ${httpStatus}`);
    this.name = "PaddleHttpError";
    this.httpStatus = httpStatus;
  }
}

export class PaddlePriceNotFoundError extends Error {
  readonly priceId: string;
  constructor(priceId: string) {
    super(`Paddle price not found: ${priceId}`);
    this.name = "PaddlePriceNotFoundError";
    this.priceId = priceId;
  }
}

/**
 * Paddle documents `subscription_update_when_canceled` ("Cannot update subscription, as subscription is
 * canceled.") in its error reference: https://developer.paddle.com/errors/subscriptions/subscription_update_when_canceled
 * [UNVERIFIED] The reference describes it for subscription updates; that POST /subscriptions/{id}/cancel
 * returns exactly this code for an already canceled subscription has not been confirmed against the live sandbox.
 */
export const PADDLE_SUBSCRIPTION_ALREADY_CANCELED_CODE = "subscription_update_when_canceled";

/** Paddle HTTP error that keeps the machine-readable Paddle error code for exact matching. */
export class PaddleApiError extends ProviderLookupError {
  readonly providerErrorCode: string | null;
  readonly httpStatus: number | null;

  constructor(message: string, providerErrorCode: string | null, httpStatus: number | null = null) {
    super(message);
    this.providerErrorCode = providerErrorCode;
    this.httpStatus = httpStatus;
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
  findCustomerByEmail: (email: string) => Promise<PaddleCustomer | null>;
  createCustomer: (params: { email: string }) => Promise<PaddleCustomer>;
  createTransaction: (params: {
    priceId: string;
    customerId: string;
    customData: Record<string, string>;
  }) => Promise<PaddleTransaction>;
  getTransaction: (transactionId: string) => Promise<PaddleTransaction>;
  getTransactionInvoiceUrl: (transactionId: string) => Promise<string | null>;
  getSubscription: (subscriptionId: string) => Promise<PaddleSubscription>;
  cancelSubscription: (
    subscriptionId: string,
    effectiveFrom: "next_billing_period" | "immediately"
  ) => Promise<void>;
  updateSubscription: (
    subscriptionId: string,
    body: Record<string, unknown>
  ) => Promise<PaddleSubscription>;
  changeSubscriptionPrice: (
    subscriptionId: string,
    priceId: string,
    prorationBillingMode: PaddleProrationBillingMode,
    onPaymentFailure?: PaddleOnPaymentFailure
  ) => Promise<PaddleSubscription>;
  /** [UNVERIFIED Paddle API endpoint] GET /subscriptions/{id}/update-payment-method-transaction */
  getUpdatePaymentMethodTransaction?: (
    subscriptionId: string
  ) => Promise<{ transactionId: string; checkoutUrl: string | null } | null>;
  /** [UNVERIFIED Paddle API endpoint] POST /customers/{id}/portal-sessions */
  createCustomerPortalSession?: (
    customerId: string,
    subscriptionIds?: string[]
  ) => Promise<{ overviewUrl: string | null; updatePaymentMethodUrl: string | null } | null>;
}

function parseQuantity(raw: unknown): PaddleQuantity | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProviderLookupError("Paddle price quantity is malformed");
  }
  const obj = raw as Record<string, unknown>;
  const minimum = obj.minimum;
  const maximum = obj.maximum;
  if (
    typeof minimum !== "number" ||
    !Number.isInteger(minimum) ||
    minimum <= 0 ||
    typeof maximum !== "number" ||
    !Number.isInteger(maximum) ||
    maximum < minimum
  ) {
    throw new ProviderLookupError("Paddle price quantity has invalid minimum or maximum");
  }
  return { minimum, maximum };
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

function parsePaddleCustomer(raw: unknown): PaddleCustomer {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProviderLookupError("Paddle API customer response missing object");
  }
  const c = raw as Record<string, unknown>;
  if (typeof c.id !== "string" || typeof c.email !== "string" || typeof c.status !== "string") {
    throw new ProviderLookupError("Paddle API customer response missing required fields");
  }
  return { id: c.id, email: c.email, status: c.status };
}

function parsePaddleTransaction(raw: unknown): PaddleTransaction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProviderLookupError("Paddle API transaction response missing data object");
  }
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string" || typeof d.status !== "string") {
    throw new ProviderLookupError("Paddle API transaction response missing required fields");
  }
  const checkoutObj =
    d.checkout && typeof d.checkout === "object" && !Array.isArray(d.checkout)
      ? (d.checkout as Record<string, unknown>)
      : null;
  const checkoutUrl =
    checkoutObj && typeof checkoutObj.url === "string" && checkoutObj.url.trim().length > 0
      ? checkoutObj.url.trim()
      : null;
  const priceIds: string[] = [];
  if (Array.isArray(d.items)) {
    for (const rawItem of d.items) {
      if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const priceObj =
        item.price && typeof item.price === "object" && !Array.isArray(item.price)
          ? (item.price as Record<string, unknown>)
          : null;
      const pid =
        typeof priceObj?.id === "string"
          ? priceObj.id.trim()
          : typeof item.price_id === "string"
            ? item.price_id.trim()
            : "";
      if (pid) priceIds.push(pid);
    }
  }
  const detailsObj =
    d.details && typeof d.details === "object" && !Array.isArray(d.details)
      ? (d.details as Record<string, unknown>)
      : null;
  const totalsObj =
    detailsObj?.totals && typeof detailsObj.totals === "object" && !Array.isArray(detailsObj.totals)
      ? (detailsObj.totals as Record<string, unknown>)
      : null;
  const parseOptionalInt = (val: unknown): number | null => {
    if (typeof val === "number" && Number.isInteger(val)) return val;
    if (typeof val === "string" && /^-?\d+$/.test(val.trim())) {
      return parseInt(val.trim(), 10);
    }
    return null;
  };
  const customDataObj =
    d.custom_data && typeof d.custom_data === "object" && !Array.isArray(d.custom_data)
      ? (d.custom_data as Record<string, unknown>)
      : null;
  return {
    id: d.id,
    status: d.status,
    customer_id: typeof d.customer_id === "string" ? d.customer_id : null,
    priceIds,
    checkout: { url: checkoutUrl },
    subscription_id: typeof d.subscription_id === "string" ? d.subscription_id : null,
    currency_code: typeof d.currency_code === "string" ? d.currency_code : null,
    total_cents: parseOptionalInt(totalsObj?.total),
    tax_cents: parseOptionalInt(totalsObj?.tax),
    grand_total_cents: parseOptionalInt(totalsObj?.grand_total),
    grand_total_tax_cents: parseOptionalInt(totalsObj?.grand_total_tax),
    custom_data: customDataObj,
  };
}

function parsePaddleSubscription(raw: unknown): PaddleSubscription {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProviderLookupError("Paddle API subscription response missing data object");
  }
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string" || typeof d.status !== "string") {
    throw new ProviderLookupError("Paddle API subscription response missing required fields");
  }
  const scheduledRaw =
    d.scheduled_change &&
    typeof d.scheduled_change === "object" &&
    !Array.isArray(d.scheduled_change)
      ? (d.scheduled_change as Record<string, unknown>)
      : null;
  const scheduled_change =
    scheduledRaw && typeof scheduledRaw.action === "string"
      ? {
          action: scheduledRaw.action,
          effective_at:
            typeof scheduledRaw.effective_at === "string" ? scheduledRaw.effective_at : null,
        }
      : null;
  const mgmtRaw =
    d.management_urls && typeof d.management_urls === "object" && !Array.isArray(d.management_urls)
      ? (d.management_urls as Record<string, unknown>)
      : null;
  const periodRaw =
    d.current_billing_period &&
    typeof d.current_billing_period === "object" &&
    !Array.isArray(d.current_billing_period)
      ? (d.current_billing_period as Record<string, unknown>)
      : null;
  let firstPriceId: string | null = null;
  let firstPriceBillingCycleRaw: unknown = null;
  if (Array.isArray(d.items) && d.items.length > 0) {
    const firstItem = d.items[0];
    if (firstItem && typeof firstItem === "object" && !Array.isArray(firstItem)) {
      const itemObj = firstItem as Record<string, unknown>;
      const priceObj =
        itemObj.price && typeof itemObj.price === "object" && !Array.isArray(itemObj.price)
          ? (itemObj.price as Record<string, unknown>)
          : null;
      if (typeof priceObj?.id === "string" && priceObj.id.trim().length > 0) {
        firstPriceId = priceObj.id.trim();
      }
      if (priceObj?.billing_cycle !== undefined) {
        firstPriceBillingCycleRaw = priceObj.billing_cycle;
      }
    }
  }
  const parseSubscriptionCycle = (rawCycle: unknown): "monthly" | "annual" | null => {
    if (!rawCycle || typeof rawCycle !== "object" || Array.isArray(rawCycle)) return null;
    const obj = rawCycle as Record<string, unknown>;
    if (obj.interval === "month" && obj.frequency === 1) return "monthly";
    if (obj.interval === "year" && obj.frequency === 1) return "annual";
    return null;
  };
  const billingCycle =
    parseSubscriptionCycle(d.billing_cycle) ?? parseSubscriptionCycle(firstPriceBillingCycleRaw);
  const trimOrNull = (val: unknown) =>
    typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
  return {
    id: d.id,
    status: d.status,
    customer_id: typeof d.customer_id === "string" ? d.customer_id : null,
    priceId: firstPriceId,
    billingCycle,
    current_billing_period: periodRaw
      ? {
          starts_at: trimOrNull(periodRaw.starts_at),
          ends_at: trimOrNull(periodRaw.ends_at),
        }
      : null,
    next_billed_at: trimOrNull(d.next_billed_at),
    canceled_at: trimOrNull(d.canceled_at),
    scheduled_change,
    management_urls: {
      update_payment_method: trimOrNull(mgmtRaw?.update_payment_method),
      cancel: trimOrNull(mgmtRaw?.cancel),
    },
  };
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

  async function rawRequest(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: Record<string, unknown>
  ): Promise<Response> {
    const url = `${baseUrl}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    try {
      return await fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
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
  }

  async function parseJsonObject(res: Response): Promise<Record<string, unknown>> {
    try {
      const parsed = await res.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not_object");
      }
      return parsed as Record<string, unknown>;
    } catch {
      throw new ProviderLookupError("Paddle API returned invalid JSON");
    }
  }

  const findCustomerByEmail = async (email: string): Promise<PaddleCustomer | null> => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      throw new ValidationError("email is required", "email");
    }
    const res = await rawRequest("GET", `/customers?email=${encodeURIComponent(trimmedEmail)}`);
    if (!res.ok) {
      throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
    }
    const payload = await parseJsonObject(res);
    if (!Array.isArray(payload.data)) {
      throw new ProviderLookupError("Paddle API customer list response missing data array");
    }
    if (payload.data.length === 0) {
      return null;
    }
    const customers = payload.data.map(parsePaddleCustomer);
    const activeCustomer = customers.find((c) => c.status === "active");
    if (!activeCustomer) {
      throw new ProviderLookupError(
        "Paddle customer lookup found only inactive/archived customers for email"
      );
    }
    return activeCustomer;
  };

  const createCustomer = async (params: { email: string }): Promise<PaddleCustomer> => {
    const trimmedEmail = params.email.trim();
    if (!trimmedEmail) {
      throw new ValidationError("email is required", "email");
    }
    const res = await rawRequest("POST", "/customers", { email: trimmedEmail });
    if (res.status === 409) {
      const existing = await findCustomerByEmail(trimmedEmail);
      if (existing) {
        return existing;
      }
      throw new ProviderLookupError("Paddle customer conflict (409) but re-query returned empty");
    }
    if (!res.ok) {
      throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
    }
    const payload = await parseJsonObject(res);
    return parsePaddleCustomer(payload.data);
  };

  return {
    baseUrl,
    livemode: options.livemode,
    getPrice: async (priceId: string): Promise<PaddlePriceDetails> => {
      const trimmedId = priceId.trim();
      if (!trimmedId) {
        throw new ValidationError("priceId is required", "priceId");
      }
      const res = await rawRequest("GET", `/prices/${encodeURIComponent(trimmedId)}`);
      if (res.status === 404) {
        throw new PaddlePriceNotFoundError(trimmedId);
      }
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }

      const payload = await parseJsonObject(res);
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
        quantity: parseQuantity(d.quantity),
        tax_mode: typeof d.tax_mode === "string" ? d.tax_mode : null,
      };
    },
    findCustomerByEmail,
    createCustomer,
    createTransaction: async (params: {
      priceId: string;
      customerId: string;
      customData: Record<string, string>;
    }): Promise<PaddleTransaction> => {
      const priceId = params.priceId.trim();
      const customerId = params.customerId.trim();
      if (!priceId) {
        throw new ValidationError("priceId is required", "priceId");
      }
      if (!customerId) {
        throw new ValidationError("customerId is required", "customerId");
      }
      const res = await rawRequest("POST", "/transactions", {
        items: [{ price_id: priceId, quantity: 1 }],
        customer_id: customerId,
        custom_data: params.customData,
      });
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      return parsePaddleTransaction(payload.data);
    },
    getTransaction: async (transactionId: string): Promise<PaddleTransaction> => {
      const trimmedId = transactionId.trim();
      if (!trimmedId) {
        throw new ValidationError("transactionId is required", "transactionId");
      }
      const res = await rawRequest("GET", `/transactions/${encodeURIComponent(trimmedId)}`);
      if (res.status === 404) {
        throw new PaddleNotFoundError("transaction", trimmedId);
      }
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      const txn = parsePaddleTransaction(payload.data);
      if (txn.id !== trimmedId) {
        throw new ProviderLookupError(
          `Paddle API transaction response id mismatch: expected ${trimmedId}, got ${txn.id}`
        );
      }
      return txn;
    },
    getTransactionInvoiceUrl: async (transactionId: string): Promise<string | null> => {
      const trimmedId = transactionId.trim();
      if (!trimmedId) {
        throw new ValidationError("transactionId is required", "transactionId");
      }
      const res = await rawRequest("GET", `/transactions/${encodeURIComponent(trimmedId)}/invoice`);
      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        throw new PaddleHttpError(res.status);
      }
      const payload = await parseJsonObject(res);
      const d =
        payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
          ? (payload.data as Record<string, unknown>)
          : null;
      const url = typeof d?.url === "string" && d.url.trim().length > 0 ? d.url.trim() : null;
      return url;
    },
    getSubscription: async (subscriptionId: string): Promise<PaddleSubscription> => {
      const trimmedId = subscriptionId.trim();
      if (!trimmedId) {
        throw new ValidationError("subscriptionId is required", "subscriptionId");
      }
      const res = await rawRequest("GET", `/subscriptions/${encodeURIComponent(trimmedId)}`);
      if (res.status === 404) {
        throw new PaddleNotFoundError("subscription", trimmedId);
      }
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      const sub = parsePaddleSubscription(payload.data);
      if (sub.id !== trimmedId) {
        throw new ProviderLookupError(
          `Paddle API subscription response id mismatch: expected ${trimmedId}, got ${sub.id}`
        );
      }
      return sub;
    },
    cancelSubscription: async (
      subscriptionId: string,
      effectiveFrom: "next_billing_period" | "immediately"
    ): Promise<void> => {
      const trimmedId = subscriptionId.trim();
      if (!trimmedId) {
        throw new ValidationError("subscriptionId is required", "subscriptionId");
      }
      const res = await rawRequest(
        "POST",
        `/subscriptions/${encodeURIComponent(trimmedId)}/cancel`,
        { effective_from: effectiveFrom }
      );
      if (!res.ok) {
        let codeSuffix = "";
        let providerErrorCode: string | null = null;
        try {
          const body = (await res.json()) as {
            error?: { code?: unknown; detail?: unknown };
          };
          const code = typeof body?.error?.code === "string" ? body.error.code.trim() : "";
          const detail = typeof body?.error?.detail === "string" ? body.error.detail.trim() : "";
          providerErrorCode = code || null;
          if (code && detail) codeSuffix = `: ${code} (${detail})`;
          else if (code) codeSuffix = `: ${code}`;
          else if (detail) codeSuffix = `: ${detail}`;
        } catch {
          // ignore non-JSON error body
        }
        throw new PaddleApiError(
          `Paddle API returned HTTP ${res.status}${codeSuffix}`,
          providerErrorCode
        );
      }
    },
    updateSubscription: async (
      subscriptionId: string,
      body: Record<string, unknown>
    ): Promise<PaddleSubscription> => {
      const trimmedId = subscriptionId.trim();
      if (!trimmedId) {
        throw new ValidationError("subscriptionId is required", "subscriptionId");
      }
      const res = await rawRequest(
        "PATCH",
        `/subscriptions/${encodeURIComponent(trimmedId)}`,
        body
      );
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      return parsePaddleSubscription(payload.data);
    },
    changeSubscriptionPrice: async (
      subscriptionId: string,
      priceId: string,
      prorationBillingMode: PaddleProrationBillingMode,
      onPaymentFailure?: PaddleOnPaymentFailure
    ): Promise<PaddleSubscription> => {
      const trimmedId = subscriptionId.trim();
      const trimmedPriceId = priceId.trim();
      if (!trimmedId) {
        throw new ValidationError("subscriptionId is required", "subscriptionId");
      }
      if (!trimmedPriceId) {
        throw new ValidationError("priceId is required", "priceId");
      }
      const patchBody: Record<string, unknown> = {
        items: [{ price_id: trimmedPriceId, quantity: 1 }],
        proration_billing_mode: prorationBillingMode,
      };
      if (onPaymentFailure) {
        patchBody.on_payment_failure = onPaymentFailure;
      }
      const res = await rawRequest(
        "PATCH",
        `/subscriptions/${encodeURIComponent(trimmedId)}`,
        patchBody
      );
      if (!res.ok) {
        let providerErrorCode: string | null = null;
        try {
          const body = (await res.json()) as {
            error?: { code?: unknown };
          };
          const code = typeof body?.error?.code === "string" ? body.error.code.trim() : "";
          providerErrorCode = code || null;
        } catch {
          // ignore non-JSON error body
        }
        throw new PaddleApiError(
          `Paddle API returned HTTP ${res.status}${providerErrorCode ? `: ${providerErrorCode}` : ""}`,
          providerErrorCode,
          res.status
        );
      }
      const payload = await parseJsonObject(res);
      return parsePaddleSubscription(payload.data);
    },
    getUpdatePaymentMethodTransaction: async (
      subscriptionId: string
    ): Promise<{ transactionId: string; checkoutUrl: string | null } | null> => {
      const trimmedId = subscriptionId.trim();
      if (!trimmedId) {
        throw new ValidationError("subscriptionId is required", "subscriptionId");
      }
      // [UNVERIFIED] Paddle Billing endpoint for generating a $0 update-payment-method transaction.
      const res = await rawRequest(
        "GET",
        `/subscriptions/${encodeURIComponent(trimmedId)}/update-payment-method-transaction`
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      const txn = parsePaddleTransaction(payload.data);
      if (!txn.id.startsWith("txn_")) {
        return null;
      }
      return {
        transactionId: txn.id,
        checkoutUrl: txn.checkout?.url ?? null,
      };
    },
    createCustomerPortalSession: async (
      customerId: string,
      subscriptionIds?: string[]
    ): Promise<{ overviewUrl: string | null; updatePaymentMethodUrl: string | null } | null> => {
      const trimmedId = customerId.trim();
      if (!trimmedId) {
        throw new ValidationError("customerId is required", "customerId");
      }
      // [UNVERIFIED] Paddle Billing endpoint for generating a pre-authenticated customer portal session.
      const res = await rawRequest(
        "POST",
        `/customers/${encodeURIComponent(trimmedId)}/portal-sessions`,
        subscriptionIds && subscriptionIds.length > 0 ? { subscription_ids: subscriptionIds } : {}
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new ProviderLookupError(`Paddle API returned HTTP ${res.status}`);
      }
      const payload = await parseJsonObject(res);
      const data =
        payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
          ? (payload.data as Record<string, unknown>)
          : null;
      const urls =
        data?.urls && typeof data.urls === "object" && !Array.isArray(data.urls)
          ? (data.urls as Record<string, unknown>)
          : null;
      const general =
        urls?.general && typeof urls.general === "object" && !Array.isArray(urls.general)
          ? (urls.general as Record<string, unknown>)
          : null;
      const overviewUrl =
        typeof general?.overview === "string" && general.overview.trim().length > 0
          ? general.overview.trim()
          : null;
      let updatePaymentMethodUrl: string | null = null;
      const requestedIds =
        subscriptionIds && subscriptionIds.length > 0
          ? new Set(subscriptionIds.map((id) => id.trim()).filter(Boolean))
          : null;
      if (Array.isArray(urls?.subscriptions)) {
        for (const item of urls.subscriptions) {
          if (item && typeof item === "object" && !Array.isArray(item)) {
            const rec = item as Record<string, unknown>;
            if (requestedIds) {
              const recId = typeof rec.id === "string" ? rec.id.trim() : "";
              if (!recId || !requestedIds.has(recId)) {
                continue;
              }
            }
            if (
              typeof rec.update_subscription_payment_method === "string" &&
              rec.update_subscription_payment_method.trim().length > 0
            ) {
              updatePaymentMethodUrl = rec.update_subscription_payment_method.trim();
              break;
            }
          }
        }
      }
      return { overviewUrl, updatePaymentMethodUrl };
    },
  };
}
