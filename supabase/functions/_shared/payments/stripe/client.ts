/** ## Modification Guide: runtime-independent Stripe REST client interface and fetch implementation (2025-12-15.clover). Never logs API secrets. */
import { ProviderLookupError, ValidationError } from "../core/errors.ts";

export interface StripeCheckoutSessionCreateParams {
  customer?: string;
  customerEmail?: string;
  clientReferenceId: string;
  mode: "payment" | "subscription";
  lineItems: Array<{
    price?: string;
    priceData?: {
      currency: string;
      unitAmount: number;
      productName: string;
      productDescription?: string;
    };
    quantity: number;
  }>;
  metadata: Record<string, string>;
  subscriptionMetadata?: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
  locale?: "en" | "zh";
}

export interface StripeApiClient {
  createCheckoutSession(
    params: StripeCheckoutSessionCreateParams
  ): Promise<{ id: string; url: string | null }>;
  retrieveSubscription(subId: string): Promise<Record<string, unknown> | null>;
  retrieveSubscriptionWithSchedule?(subId: string): Promise<Record<string, unknown> | null>;
  releaseSubscriptionSchedule?(scheduleId: string): Promise<void>;
  updateSubscription(
    subId: string,
    params: {
      cancelAtPeriodEnd?: boolean;
      cancelAt?: string;
      items?: Array<{ id: string; price: string }>;
      prorationBehavior?: "always_invoice" | "none" | "create_prorations";
    }
  ): Promise<Record<string, unknown>>;
  cancelSubscription(
    subId: string,
    options?: { prorate?: boolean; invoiceNow?: boolean; idempotencyKey?: string }
  ): Promise<Record<string, unknown>>;
  schedulePlanChange?(
    subId: string,
    newPriceId: string
  ): Promise<{ scheduleId: string; effectiveAt: string | null }>;
  createBillingPortalSession(params: {
    customer: string;
    returnUrl?: string;
    subId?: string;
    flowType?: "subscription_cancel" | "subscription_update";
  }): Promise<{ url: string }>;
  createRefund(params: {
    paymentIntent: string;
    amountCents?: number;
    reason?: string;
  }): Promise<{ id: string }>;
  retrieveInvoice(invoiceId: string): Promise<Record<string, unknown> | null>;
  retrievePaymentIntent(paymentIntentId: string): Promise<Record<string, unknown> | null>;
  retrieveCheckoutSession?(sessionId: string): Promise<Record<string, unknown> | null>;
  resolvePaymentIntentForInvoice(invoiceId: string): Promise<string | null>;
}

export interface StripeRestClientOptions {
  apiKey: string;
  apiVersion?: string;
  fetchFn?: typeof fetch;
}

function appendFormValue(form: URLSearchParams, key: string, value: string | undefined): void {
  if (value !== undefined) {
    form.append(key, value);
  }
}

export function createStripeRestClient(options: StripeRestClientOptions): StripeApiClient {
  const { apiKey, apiVersion = "2025-12-15.clover", fetchFn = fetch } = options;

  if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new ValidationError("Stripe apiKey is required for createStripeRestClient", "apiKey");
  }

  const request = async (
    method: "GET" | "POST" | "DELETE",
    path: string,
    form?: URLSearchParams,
    allowNotFound = false,
    idempotencyKey?: string
  ): Promise<Record<string, unknown> | null> => {
    const url = `https://api.stripe.com/v1${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Stripe-Version": apiVersion,
    };
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }
    const init: RequestInit = { method, headers };
    if (form && method === "POST") {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      init.body = form.toString();
    }

    let response: Response;
    try {
      response = await fetchFn(url, init);
    } catch (err) {
      throw new ProviderLookupError(
        `Stripe API network error on ${method} ${path}: ${err instanceof Error ? err.message : "unknown"}`
      );
    }

    if (allowNotFound && response.status === 404) {
      return null;
    }

    if (!response.ok) {
      let stripeCode = "";
      try {
        const errBody = (await response.json()) as { error?: { code?: string; type?: string } };
        stripeCode = errBody?.error?.code || errBody?.error?.type || "";
      } catch {
        // Ignore unparseable error body; never echo raw response.
      }
      throw new ProviderLookupError(
        `Stripe API ${method} ${path} failed with HTTP ${response.status}${stripeCode ? ` (${stripeCode})` : ""}`
      );
    }

    return (await response.json()) as Record<string, unknown>;
  };

  return {
    async createCheckoutSession(params) {
      const form = new URLSearchParams();
      form.append("mode", params.mode);
      form.append("client_reference_id", params.clientReferenceId);
      form.append("success_url", params.successUrl);
      form.append("cancel_url", params.cancelUrl);
      appendFormValue(form, "customer", params.customer);
      appendFormValue(form, "customer_email", params.customer ? undefined : params.customerEmail);
      appendFormValue(form, "locale", params.locale);

      params.lineItems.forEach((item, idx) => {
        form.append(`line_items[${idx}][quantity]`, String(item.quantity));
        if (item.price) {
          form.append(`line_items[${idx}][price]`, item.price);
        } else if (item.priceData) {
          form.append(`line_items[${idx}][price_data][currency]`, item.priceData.currency);
          form.append(
            `line_items[${idx}][price_data][unit_amount]`,
            String(item.priceData.unitAmount)
          );
          form.append(
            `line_items[${idx}][price_data][product_data][name]`,
            item.priceData.productName
          );
          appendFormValue(
            form,
            `line_items[${idx}][price_data][product_data][description]`,
            item.priceData.productDescription
          );
        }
      });

      for (const [k, v] of Object.entries(params.metadata)) {
        form.append(`metadata[${k}]`, v);
      }
      if (params.subscriptionMetadata) {
        for (const [k, v] of Object.entries(params.subscriptionMetadata)) {
          form.append(`subscription_data[metadata][${k}]`, v);
        }
      }

      const data = await request("POST", "/checkout/sessions", form);
      const id = typeof data?.id === "string" ? data.id : "";
      const url = typeof data?.url === "string" ? data.url : null;
      if (!id) {
        throw new ProviderLookupError("Stripe checkout session response missing id");
      }
      return { id, url };
    },

    async retrieveSubscription(subId) {
      return request("GET", `/subscriptions/${encodeURIComponent(subId)}`, undefined, true);
    },

    async retrieveSubscriptionWithSchedule(subId) {
      return request(
        "GET",
        `/subscriptions/${encodeURIComponent(subId)}?expand[]=schedule`,
        undefined,
        true
      );
    },

    async releaseSubscriptionSchedule(scheduleId) {
      await request(
        "POST",
        `/subscription_schedules/${encodeURIComponent(scheduleId)}/release`,
        new URLSearchParams()
      );
    },

    async updateSubscription(subId, params) {
      const form = new URLSearchParams();
      if (params.cancelAtPeriodEnd !== undefined) {
        form.append("cancel_at_period_end", String(params.cancelAtPeriodEnd));
      }
      if (params.cancelAt !== undefined) {
        form.append("cancel_at", params.cancelAt);
      }
      if (params.prorationBehavior) {
        form.append("proration_behavior", params.prorationBehavior);
      }
      if (params.items) {
        params.items.forEach((item, idx) => {
          form.append(`items[${idx}][id]`, item.id);
          form.append(`items[${idx}][price]`, item.price);
        });
      }
      const data = await request("POST", `/subscriptions/${encodeURIComponent(subId)}`, form);
      return data ?? {};
    },

    async cancelSubscription(subId, opts) {
      const qs = new URLSearchParams();
      if (opts?.prorate !== undefined) qs.set("prorate", String(opts.prorate));
      if (opts?.invoiceNow !== undefined) qs.set("invoice_now", String(opts.invoiceNow));
      const query = qs.toString();
      const path = `/subscriptions/${encodeURIComponent(subId)}${query ? `?${query}` : ""}`;
      try {
        const data = await request("DELETE", path, undefined, true, opts?.idempotencyKey);
        return data ?? { id: subId, status: "canceled" };
      } catch (err) {
        // If a subscription schedule prevented direct cancellation, release it and retry DELETE.
        const existing = await request(
          "GET",
          `/subscriptions/${encodeURIComponent(subId)}`,
          undefined,
          true
        );
        const rawSchedule = existing?.schedule;
        const scheduleId =
          typeof rawSchedule === "string"
            ? rawSchedule
            : rawSchedule &&
                typeof rawSchedule === "object" &&
                typeof (rawSchedule as { id?: unknown }).id === "string"
              ? (rawSchedule as { id: string }).id
              : null;
        if (!scheduleId) throw err;
        await request(
          "POST",
          `/subscription_schedules/${encodeURIComponent(scheduleId)}/release`,
          new URLSearchParams(),
          true
        );
        const retryData = await request("DELETE", path, undefined, true, opts?.idempotencyKey);
        return retryData ?? { id: subId, status: "canceled" };
      }
    },

    async schedulePlanChange(subId, newPriceId) {
      const existingSub = await request(
        "GET",
        `/subscriptions/${encodeURIComponent(subId)}?expand[]=schedule`,
        undefined,
        true
      );
      const existingSched = existingSub?.schedule as
        Record<string, unknown> | string | null | undefined;
      let scheduleObj: Record<string, unknown> | null = null;
      if (
        existingSched &&
        typeof existingSched === "object" &&
        (existingSched.status === "active" || existingSched.status === "not_started")
      ) {
        scheduleObj = existingSched;
      } else {
        const createForm = new URLSearchParams();
        createForm.append("from_subscription", subId);
        scheduleObj = await request("POST", "/subscription_schedules", createForm);
      }
      const scheduleId = typeof scheduleObj?.id === "string" ? scheduleObj.id : "";
      const phases = Array.isArray(scheduleObj?.phases)
        ? (scheduleObj.phases as Array<Record<string, unknown>>)
        : [];
      const phase0 = phases[0];
      const phase0Items = Array.isArray(phase0?.items)
        ? (phase0.items as Array<Record<string, unknown>>)
        : [];
      const rawPhase0Price = phase0Items[0]?.price;
      const currentPrice =
        typeof rawPhase0Price === "string"
          ? rawPhase0Price
          : rawPhase0Price &&
              typeof rawPhase0Price === "object" &&
              typeof (rawPhase0Price as { id?: unknown }).id === "string"
            ? (rawPhase0Price as { id: string }).id
            : "";
      const startDate = typeof phase0?.start_date === "number" ? phase0.start_date : null;
      const endDate = typeof phase0?.end_date === "number" ? phase0.end_date : null;
      if (!scheduleId || !currentPrice || startDate === null || endDate === null) {
        throw new ProviderLookupError("Stripe subscription schedule missing phase metadata");
      }

      const updateForm = new URLSearchParams();
      updateForm.append("end_behavior", "release");
      updateForm.append("phases[0][start_date]", String(startDate));
      updateForm.append("phases[0][end_date]", String(endDate));
      updateForm.append("phases[0][items][0][price]", currentPrice);
      updateForm.append("phases[0][items][0][quantity]", "1");
      updateForm.append("phases[1][start_date]", String(endDate));
      updateForm.append("phases[1][items][0][price]", newPriceId);
      updateForm.append("phases[1][items][0][quantity]", "1");
      updateForm.append("phases[1][proration_behavior]", "none");
      await request(
        "POST",
        `/subscription_schedules/${encodeURIComponent(scheduleId)}`,
        updateForm
      );
      return {
        scheduleId,
        effectiveAt: new Date(endDate * 1000).toISOString(),
      };
    },

    async createBillingPortalSession(params) {
      const form = new URLSearchParams();
      form.append("customer", params.customer);
      appendFormValue(form, "return_url", params.returnUrl);
      if (params.flowType && params.subId) {
        form.append("flow_data[type]", params.flowType);
        form.append(`flow_data[${params.flowType}][subscription]`, params.subId);
        if (params.returnUrl) {
          form.append("flow_data[after_completion][type]", "redirect");
          form.append("flow_data[after_completion][redirect][return_url]", params.returnUrl);
        }
      }
      const data = await request("POST", "/billing_portal/sessions", form);
      const url = typeof data?.url === "string" ? data.url : "";
      if (!url) {
        throw new ProviderLookupError("Stripe billing portal session response missing url");
      }
      return { url };
    },

    async createRefund(params) {
      const form = new URLSearchParams();
      form.append("payment_intent", params.paymentIntent);
      if (params.amountCents !== undefined) {
        form.append("amount", String(params.amountCents));
      }
      appendFormValue(form, "reason", params.reason);
      const data = await request("POST", "/refunds", form);
      const id = typeof data?.id === "string" ? data.id : "";
      if (!id) {
        throw new ProviderLookupError("Stripe refund response missing id");
      }
      return { id };
    },

    async retrieveInvoice(invoiceId) {
      return request("GET", `/invoices/${encodeURIComponent(invoiceId)}`, undefined, true);
    },

    async retrievePaymentIntent(paymentIntentId) {
      return request(
        "GET",
        `/payment_intents/${encodeURIComponent(paymentIntentId)}?expand[]=latest_charge`,
        undefined,
        true
      );
    },

    async retrieveCheckoutSession(sessionId) {
      return request(
        "GET",
        `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge&expand[]=invoice`,
        undefined,
        true
      );
    },

    async resolvePaymentIntentForInvoice(invoiceId) {
      const data = await request(
        "GET",
        `/invoice_payments?invoice=${encodeURIComponent(invoiceId)}`,
        undefined,
        true
      );
      const rows = data?.data;
      if (!Array.isArray(rows) || rows.length === 0) return null;
      const payment = (rows[0] as { payment?: { payment_intent?: unknown } }).payment;
      const pi = payment?.payment_intent;
      if (typeof pi === "string" && pi) return pi;
      if (pi && typeof pi === "object" && typeof (pi as { id?: unknown }).id === "string") {
        return (pi as { id: string }).id;
      }
      return null;
    },
  };
}
