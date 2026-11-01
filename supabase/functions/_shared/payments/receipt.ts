/** ## Modification Guide: one expanded Stripe read, no retries; timings never contain receipt URLs or credentials. */
export async function retrieveReceipt(
  sessions: { retrieve(id: string, options: { expand: string[] }): PromiseLike<unknown> },
  id: string,
  log: (details: { v: string; duration_ms: number; outcome: string }) => void,
  now = () => performance.now()
): Promise<string | null> {
  const started = now();
  let outcome = "failed";
  try {
    const session = await sessions.retrieve(id, { expand: ["payment_intent.latest_charge"] });
    const intent = (session as { payment_intent?: unknown })?.payment_intent;
    const charge =
      intent && typeof intent === "object"
        ? (intent as { latest_charge?: unknown }).latest_charge
        : null;
    const url =
      charge && typeof charge === "object"
        ? (charge as { receipt_url?: unknown }).receipt_url
        : null;
    outcome = typeof url === "string" ? "available" : "unavailable";
    return typeof url === "string" ? url : null;
  } finally {
    log({ v: "phase10-v2", duration_ms: Math.round(now() - started), outcome });
  }
}
