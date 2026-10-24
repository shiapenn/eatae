/**
 * ## Modification Guide
 * Design: no UI concerns. Logic: trust-sensitive events only, service-only RPC.
 * Data: append-only menu_events; props are allowlisted, never recipes or input.
 */
export const SERVER_EVENT_TYPES = [
  "menu_generated",
  "menu_generation_failed",
  "pdf_exported",
  "export_failed",
  "export_overflow",
  "share_created",
  "menu_cloned",
  "checkout_started",
  "purchase_completed",
  "subscription_started",
  "subscription_canceled",
  "refund_issued",
] as const;
export const EVENT_PROP_KEYS = [
  "generator_version",
  "model",
  "settings_version",
  "option_policy_version",
  "input_hash",
  "latency_ms",
  "language",
  "dish_count",
  "reason_code",
  "request_id",
  "purchase_id",
  "export_type",
  "amount_cents",
  "currency",
] as const;
interface EventClient {
  rpc: (
    name: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}
export async function emitServerEvent(
  client: EventClient,
  event: {
    type: (typeof SERVER_EVENT_TYPES)[number];
    userId: string | null;
    menuId: string | null;
    props: Record<string, string | number | null>;
    appVersion: string;
  }
) {
  const keys = new Set<string>(EVENT_PROP_KEYS);
  if (Object.keys(event.props).some((key) => !keys.has(key)))
    throw new Error("Event property not allowlisted");
  const { data, error } = await client.rpc("emit_menu_event", {
    p_event_type: event.type,
    p_user_id: event.userId,
    p_menu_id: event.menuId,
    p_props: event.props,
    p_app_version: event.appVersion,
  });
  if (error) throw new Error("Event persistence failed");
  return data;
}
