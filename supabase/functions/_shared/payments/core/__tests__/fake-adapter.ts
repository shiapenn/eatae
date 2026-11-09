import type {
  PaymentAdapter,
  NormalizedPaymentEvent,
  Capability,
  CheckoutCapability,
  WebhookCapability,
  ManageCapability,
  RefundCapability,
  ReconcileCapability,
  CheckoutRequest,
  Presentation,
  NormalizedSubscriptionDetails,
  NormalizedPaymentDetails,
} from "../types.ts";
import { SignatureVerificationError, ValidationError } from "../errors.ts";

export type BrokenMode =
  | "not_array"
  | "invalid_event"
  | "unstable_event_id"
  | "raw_leaked"
  | "no_sig_verify"
  | "throws_unknown"
  | "livemode_flipped"
  | "lowercase_currency"
  | "capability_mismatch"
  | "secret_leak";

export class FakePaymentAdapter implements PaymentAdapter {
  public readonly provider: "stripe" = "stripe";
  public readonly capabilities: ReadonlySet<Capability>;
  private readonly secret: string;
  private readonly brokenMode?: BrokenMode;

  public webhook?: WebhookCapability;
  public checkout?: CheckoutCapability;
  public manage?: ManageCapability;
  public refund?: RefundCapability;
  public reconcile?: ReconcileCapability;

  constructor(options: { secret?: string; brokenMode?: BrokenMode } = {}) {
    this.secret = options.secret ?? "whsec_fake_test_secret_12345";
    this.brokenMode = options.brokenMode;

    if (this.brokenMode === "capability_mismatch") {
      this.capabilities = new Set<Capability>(["webhook", "checkout", "refund"]);
      // intentionally omit this.refund!
    } else {
      this.capabilities = new Set<Capability>([
        "webhook",
        "checkout",
        "manage",
        "refund",
        "reconcile",
      ]);
      this.refund = {
        refund: async (_paymentRef: string, _amountCents?: number, _reason?: string) => ({
          refundId: "ref_fake_123",
        }),
      };
    }

    this.checkout = {
      createCheckout: async (
        _req: CheckoutRequest
      ): Promise<{ providerSessionId: string; presentation: Presentation }> => ({
        providerSessionId: "cs_fake_123",
        presentation: { type: "redirect", url: "https://checkout.example.com" },
      }),
    };

    this.manage = {
      cancel: async (_subId: string, _mode: "period_end" | "immediately") => {},
      resume: async (_subId: string) => {},
      changePlan: async (
        _subId: string,
        _newPrice: string,
        _timing: "now_prorated" | "next_renewal"
      ) => {},
      managementLinks: async (_subId: string, _customerId: string) => ({
        portalUrl: "https://billing.example.com",
      }),
    };

    this.reconcile = {
      getSubscription: async (_subId: string): Promise<NormalizedSubscriptionDetails | null> =>
        null,
      getPayment: async (_paymentRef: string): Promise<NormalizedPaymentDetails | null> => null,
    };

    this.webhook = {
      verifyAndNormalize: async (
        rawBody: string,
        headers: Headers
      ): Promise<NormalizedPaymentEvent[]> => {
        // 1. Signature Verification
        if (this.brokenMode !== "no_sig_verify") {
          const sig = headers.get("x-signature") || headers.get("stripe-signature");
          const expectedSig = `sig_${this.secret}`;
          if (!sig || sig !== expectedSig) {
            if (this.brokenMode === "secret_leak") {
              throw new SignatureVerificationError(
                `Signature mismatch against configured secret ${this.secret}`
              );
            }
            throw new SignatureVerificationError("Webhook signature verification failed");
          }
        }

        // 2. Parse payload
        let payloadObj: Record<string, unknown>;
        try {
          payloadObj = JSON.parse(rawBody);
        } catch {
          throw new ValidationError("Invalid JSON body", "rawBody");
        }

        if (this.brokenMode === "not_array") {
          return payloadObj as unknown as NormalizedPaymentEvent[];
        }

        const rawType = String(payloadObj.type || "unknown");
        if (this.brokenMode === "throws_unknown" && rawType === "unrecognized.event.type") {
          throw new Error(`Unrecognized event type: ${rawType}`);
        }

        const isKnown = rawType === "payment.succeeded" || rawType === "checkout.completed";
        const normalizedType = isKnown
          ? (rawType as "payment.succeeded" | "checkout.completed")
          : "unknown";

        const inputLivemode = payloadObj.livemode === true;
        const livemode = this.brokenMode === "livemode_flipped" ? !inputLivemode : inputLivemode;

        const currency = this.brokenMode === "lowercase_currency" ? "usd" : "USD";

        const providerEventId =
          this.brokenMode === "unstable_event_id"
            ? `evt_${Math.random()}`
            : String(payloadObj.id || "evt_fake_fixed_123");

        const event: NormalizedPaymentEvent = {
          provider: "stripe",
          providerEventId,
          type: normalizedType,
          livemode,
          occurredAt:
            this.brokenMode === "invalid_event"
              ? "invalid-occurred-at"
              : String(payloadObj.occurred_at || "2026-11-08T12:00:00.000Z"),
          userId: "00000000-0000-0000-0000-000000000001",
          payment: {
            providerPaymentRef: "pi_fake_123",
            amountCents: 499,
            currency,
            menuId: "11111111-1111-4111-8111-111111111111",
          },
        };

        if (this.brokenMode === "raw_leaked") {
          (event as unknown as Record<string, unknown>).raw = rawBody;
        }

        return [event];
      },
    };
  }
}
