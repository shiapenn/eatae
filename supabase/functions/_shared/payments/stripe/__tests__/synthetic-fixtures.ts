/**
 * SYNTHETIC FIXTURES FOR STRIPE WEBHOOK ADAPTER TESTING
 * Header Notice: All fixtures in this file are synthetic test fixtures generated for unit tests.
 */

export const SYNTHETIC_SECRET = "whsec_test_synthetic_secret_1234567890";

export async function createSignedSyntheticHeader(
  payload: string,
  secret: string = SYNTHETIC_SECRET,
  timestamp: number = Math.floor(Date.now() / 1000)
): Promise<Headers> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const data = encoder.encode(`${timestamp}.${payload}`);
  const signed = await crypto.subtle.sign("HMAC", key, data);
  const hex = Array.from(new Uint8Array(signed))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return new Headers({
    "stripe-signature": `t=${timestamp},v1=${hex}`,
  });
}

// SYNTHETIC FIXTURE: checkout.session.completed with payment_status=paid (one-time payment, mode=payment)
export const SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID = JSON.stringify({
  id: "evt_synthetic_cs_paid_001",
  object: "event",
  type: "checkout.session.completed",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "cs_synthetic_test_001",
      object: "checkout.session",
      mode: "payment",
      payment_status: "paid",
      client_reference_id: "00000000-0000-0000-0000-000000000001",
      customer: "cus_synthetic_001",
      payment_intent: "pi_synthetic_001",
      amount_total: 499,
      currency: "usd",
      metadata: {
        menuId: "00000000-0000-0000-0000-000000000002",
      },
    },
  },
});

// SYNTHETIC FIXTURE: checkout.session.completed for subscription (mode=subscription, carries session.invoice in_...)
export const SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION = JSON.stringify({
  id: "evt_synthetic_cs_sub_001",
  object: "event",
  type: "checkout.session.completed",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "cs_synthetic_sub_001",
      object: "checkout.session",
      mode: "subscription",
      payment_status: "paid",
      client_reference_id: "00000000-0000-0000-0000-000000000001",
      customer: "cus_synthetic_001",
      subscription: "sub_synthetic_001",
      invoice: "in_synthetic_001",
      amount_total: 1088,
      currency: "usd",
    },
  },
});

// SYNTHETIC FIXTURE: checkout.session.completed with payment_status=unpaid (must map to unknown)
export const SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID = JSON.stringify({
  id: "evt_synthetic_cs_unpaid_002",
  object: "event",
  type: "checkout.session.completed",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "cs_synthetic_test_002",
      object: "checkout.session",
      payment_status: "unpaid",
      client_reference_id: "00000000-0000-0000-0000-000000000001",
      customer: "cus_synthetic_001",
      amount_total: 499,
      currency: "usd",
    },
  },
});

// SYNTHETIC FIXTURE: invoice.paid for renewal (billing_reason=subscription_cycle, maps to payment.succeeded)
export const SYNTHETIC_INVOICE_PAID = JSON.stringify({
  id: "evt_synthetic_inv_paid_003",
  object: "event",
  type: "invoice.paid",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "in_synthetic_001",
      object: "invoice",
      customer: "cus_synthetic_001",
      subscription: "sub_synthetic_001",
      billing_reason: "subscription_cycle",
      amount_paid: 1088,
      currency: "usd",
      hosted_invoice_url: "https://invoice.stripe.com/synthetic_receipt",
      payments: {
        object: "list",
        data: [
          {
            id: "py_synthetic_002",
            payment: {
              id: "pi_synthetic_002",
              payment_intent: "pi_synthetic_002",
            },
          },
        ],
      },
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: invoice.paid for initial subscription creation (billing_reason=subscription_create, maps to unknown to prevent double counting with checkout.session.completed)
export const SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE = JSON.stringify({
  id: "evt_synthetic_inv_create_003b",
  object: "event",
  type: "invoice.paid",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "in_synthetic_001b",
      object: "invoice",
      customer: "cus_synthetic_001",
      subscription: "sub_synthetic_001",
      payment_intent: "pi_synthetic_001",
      billing_reason: "subscription_create",
      amount_paid: 1088,
      currency: "usd",
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.created with status=incomplete (maps to unknown; grants no access)
export const SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE = JSON.stringify({
  id: "evt_synthetic_sub_incomplete_006b",
  object: "event",
  type: "customer.subscription.created",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001b",
      object: "subscription",
      customer: "cus_synthetic_001",
      status: "incomplete",
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.created with unrecognized status (must map to unknown, never throw)
export const SYNTHETIC_SUBSCRIPTION_CREATED_UNKNOWN_STATUS = JSON.stringify({
  id: "evt_synthetic_sub_unknown_status_006e",
  object: "event",
  type: "customer.subscription.created",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001e",
      object: "subscription",
      customer: "cus_synthetic_001",
      status: "some_unrecognized_future_status",
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.updated with status=unpaid (maps to subscription.updated with status=expired)
export const SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID = JSON.stringify({
  id: "evt_synthetic_sub_unpaid_006c",
  object: "event",
  type: "customer.subscription.updated",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001c",
      object: "subscription",
      customer: "cus_synthetic_001",
      status: "unpaid",
      items: {
        object: "list",
        data: [
          {
            id: "si_synthetic_001c",
            price: {
              id: "price_synthetic_home_chef",
            },
          },
        ],
      },
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.updated with status=incomplete_expired (maps to subscription.updated with status=expired)
export const SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED = JSON.stringify({
  id: "evt_synthetic_sub_incexp_006d",
  object: "event",
  type: "customer.subscription.updated",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001d",
      object: "subscription",
      customer: "cus_synthetic_001",
      status: "incomplete_expired",
      items: {
        object: "list",
        data: [
          {
            id: "si_synthetic_001d",
            price: {
              id: "price_synthetic_home_chef",
            },
          },
        ],
      },
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: invoice.payment_failed (must map to unknown, not checkout.failed)
export const SYNTHETIC_INVOICE_PAYMENT_FAILED = JSON.stringify({
  id: "evt_synthetic_inv_failed_004",
  object: "event",
  type: "invoice.payment_failed",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "in_synthetic_002",
      customer: "cus_synthetic_001",
      subscription: "sub_synthetic_001",
    },
  },
});

// SYNTHETIC FIXTURE: payment_intent.succeeded (must map to unknown to prevent double count)
export const SYNTHETIC_PAYMENT_INTENT_SUCCEEDED = JSON.stringify({
  id: "evt_synthetic_pi_succeeded_005",
  object: "event",
  type: "payment_intent.succeeded",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "pi_synthetic_003",
      amount: 1088,
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.created with Basil 2025-08-27 period dates on items
export const SYNTHETIC_SUBSCRIPTION_CREATED_BASIL = JSON.stringify({
  id: "evt_synthetic_sub_created_006",
  object: "event",
  type: "customer.subscription.created",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001",
      object: "subscription",
      customer: "cus_synthetic_001",
      status: "active",
      cancel_at_period_end: false,
      canceled_at: null,
      items: {
        object: "list",
        data: [
          {
            id: "si_synthetic_001",
            current_period_start: 1700000000,
            current_period_end: 1702678400,
            price: {
              id: "price_synthetic_home_chef",
            },
          },
        ],
      },
      metadata: {
        userId: "00000000-0000-0000-0000-000000000001",
      },
    },
  },
});

// SYNTHETIC FIXTURE: customer.subscription.deleted
export const SYNTHETIC_SUBSCRIPTION_DELETED = JSON.stringify({
  id: "evt_synthetic_sub_deleted_007",
  object: "event",
  type: "customer.subscription.deleted",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "sub_synthetic_001",
      customer: "cus_synthetic_001",
      status: "canceled",
      canceled_at: 1700000000,
    },
  },
});

// SYNTHETIC FIXTURE: charge.refunded (one-time payment, matches pi_synthetic_001)
export const SYNTHETIC_CHARGE_REFUNDED = JSON.stringify({
  id: "evt_synthetic_ch_refunded_008",
  object: "event",
  type: "charge.refunded",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "ch_synthetic_001",
      object: "charge",
      payment_intent: "pi_synthetic_001",
      amount_refunded: 499,
      currency: "usd",
      receipt_url: "https://pay.stripe.com/receipts/synthetic_001",
      refunds: {
        data: [
          {
            id: "re_synthetic_001",
            reason: "requested_by_customer",
            created: 1700000000,
          },
        ],
      },
    },
  },
});

// SYNTHETIC FIXTURE: charge.refunded for subscription payment (carries invoice: in_synthetic_001)
export const SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION = JSON.stringify({
  id: "evt_synthetic_ch_refunded_sub_008c",
  object: "event",
  type: "charge.refunded",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "ch_synthetic_002",
      object: "charge",
      invoice: "in_synthetic_001",
      payment_intent: "pi_synthetic_002",
      amount_refunded: 1088,
      currency: "usd",
      receipt_url: "https://pay.stripe.com/receipts/synthetic_002",
      refunds: {
        data: [
          {
            id: "re_synthetic_002",
            reason: "requested_by_customer",
            created: 1700000000,
          },
        ],
      },
    },
  },
});

// SYNTHETIC FIXTURE: charge.dispute.created (one-time payment, matches pi_synthetic_001)
export const SYNTHETIC_CHARGE_DISPUTE_CREATED = JSON.stringify({
  id: "evt_synthetic_disp_created_009a",
  object: "event",
  type: "charge.dispute.created",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "dp_synthetic_001",
      charge: "ch_synthetic_001",
      payment_intent: "pi_synthetic_001",
      amount: 499,
      currency: "usd",
      reason: "fraudulent",
    },
  },
});

// SYNTHETIC FIXTURE: charge.dispute.closed (record-only in SQL)
export const SYNTHETIC_CHARGE_DISPUTE_CLOSED = JSON.stringify({
  id: "evt_synthetic_disp_closed_009",
  object: "event",
  type: "charge.dispute.closed",
  livemode: false,
  created: 1700000000,
  data: {
    object: {
      id: "dp_synthetic_001",
      charge: "ch_synthetic_001",
      payment_intent: "pi_synthetic_001",
      amount: 499,
      currency: "usd",
      status: "won",
    },
  },
});

// SYNTHETIC FIXTURE: missing created timestamp
export const SYNTHETIC_PAYLOAD_MISSING_CREATED = JSON.stringify({
  id: "evt_synthetic_no_created_010",
  object: "event",
  type: "payment_intent.succeeded",
  livemode: false,
  data: {
    object: {
      id: "pi_synthetic_no_created",
    },
  },
});

// SYNTHETIC FIXTURE: missing data.object
export const SYNTHETIC_PAYLOAD_MISSING_DATA_OBJECT = JSON.stringify({
  id: "evt_synthetic_no_data_obj_011",
  object: "event",
  type: "payment_intent.succeeded",
  livemode: false,
  created: 1700000000,
  data: {},
});
