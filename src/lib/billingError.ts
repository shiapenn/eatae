/**
 * ## Modification Guide
 * Design: all messages and reference labels come from lazy-loaded locale resources.
 * Logic: read status/stable codes only; provider and SDK messages never enter UI copy.
 * Data: endpoint response or SDK error context; malformed/transport failures use safe fallback.
 */
import { readServiceFailure } from "@/lib/serviceErrors";
import { fillCopy } from "@/lib/localeFormat";

export async function billingErrorMessage(
  error: unknown,
  data: unknown,
  errors: Record<string, string>,
  referenceCopy: string
): Promise<string> {
  const failure = await readServiceFailure(error, data);
  const key = failure.kind === "rate_limited" ? "rate_limit_exceeded" : failure.code;
  const message = Object.prototype.hasOwnProperty.call(errors, key)
    ? errors[key]
    : errors.billing_unavailable || errors.generic;
  // A constrained opaque reference is useful for support, never arbitrary response text.
  const reference = /^[A-Z0-9-]{8,24}$/.test(failure.reference) ? failure.reference : null;
  return reference ? `${message} ${fillCopy(referenceCopy, { id: reference })}` : message;
}
