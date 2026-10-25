/**
 * ## Modification Guide
 * Design: replies contain overview only; recipes never enter replay responses.
 * Logic: the database atomically claims the request and quota; never reclaim a pending ID.
 *   A service/model failure is refunded by fail_generation_request and the same ID may be
 *   retried (the database re-claims it); only a saved menu keeps its weekly unit.
 * Data: begin/finish/fail_generation_request, using a verified JWT subject only.
 */
import { object, type JsonObject } from "./menu-contract.ts";
export const validRequestId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function canonicalInput(value: unknown): string {
  const normalize = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(normalize);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, item]) => [k, normalize(item)])
      );
    return v;
  };
  return JSON.stringify(normalize(value));
}
export interface GenerationStore {
  begin(
    userId: string,
    requestId: string,
    hash: string,
    provenance: JsonObject
  ): Promise<JsonObject>;
  finish(
    userId: string,
    requestId: string,
    input: unknown,
    overview: unknown,
    recipes: unknown,
    latency: number
  ): Promise<JsonObject>;
  fail(userId: string, requestId: string): Promise<unknown>;
  record(menuId: string): Promise<JsonObject | null>;
}
export class GenerationFailure extends Error {
  constructor(
    public status: number,
    public code: string
  ) {
    super(code);
  }
}
export async function runGeneration(args: {
  userId: string | null;
  requestId: unknown;
  input: unknown;
  inputHash: string;
  provenance: JsonObject;
  store: GenerationStore;
  generate: () => Promise<{ overview: unknown; recipes: unknown }>;
}): Promise<{ status: number; body: JsonObject }> {
  const { userId, requestId, store } = args;
  if (!userId) return { status: 401, body: { error: "authentication_required" } };
  if (!validRequestId(requestId)) return { status: 400, body: { error: "invalid_request_id" } };
  const result = await store.begin(userId, requestId, args.inputHash, args.provenance);
  if (result.state === "conflict")
    return { status: 409, body: { error: "request_input_conflict" } };
  if (result.state === "pending") return { status: 202, body: { pending: true, requestId } };
  if (result.state === "succeeded") {
    const row = typeof result.menuId === "string" ? await store.record(result.menuId) : null;
    if (!row || row.user_id !== userId || row.status !== "saved")
      return { status: 410, body: { error: "generated_menu_unavailable" } };
    return { status: 200, body: { menu: row.menu_data, menuId: row.id } };
  }
  if (result.state === "failed" || result.state === "rejected")
    return {
      status: typeof result.statusCode === "number" ? result.statusCode : 503,
      body: { error: result.error, code: result.error, ...object(result.quota) },
    };
  if (result.state !== "started") throw new Error("Invalid generation claim");
  const started = Date.now();
  try {
    const generated = await args.generate();
    const saved = await store.finish(
      userId,
      requestId,
      args.input,
      generated.overview,
      generated.recipes,
      Date.now() - started
    );
    return { status: 200, body: { menu: generated.overview, menuId: saved.id } };
  } catch (error) {
    // Best effort refunds and marks the claim failed (retryable under the same ID).
    // If transport fails, leave pending; expiry refunds it rather than permitting
    // duplicate AI/quota work while a generation might still be running.
    try {
      await store.fail(userId, requestId);
    } catch {
      /* durable pending remains safe */
    }
    throw error;
  }
}
