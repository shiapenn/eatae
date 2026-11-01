/**
 * ## Modification Guide
 * Reads the stable `code` an edge function returns with a non-2xx status, so the UI can show
 * a translated message instead of the SDK's generic "Edge Function returned a non-2xx status
 * code". Returns null when there is no readable code (network failure, malformed body).
 */
export async function functionErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!context || typeof (context as Response).clone !== "function") return null;
  try {
    const body: unknown = await (context as Response).clone().json();
    const code = (body as { code?: unknown } | null)?.code;
    return typeof code === "string" && /^[a-z_]{2,64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Picks the translated message for a code, falling back to the generic one. */
export function subscriptionErrorMessage(
  errors: Record<string, string>,
  code: string | null | undefined
): string {
  return (code && errors[code]) || errors.generic;
}
