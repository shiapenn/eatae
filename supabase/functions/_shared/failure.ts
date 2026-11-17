/**
 * ## Modification Guide
 * Design: clients show `reference` next to the localized "temporarily unavailable" copy.
 * Logic: every caught service failure gets one short reference that appears in both the
 *   response body and a single structured log line, so a user report maps to a log entry.
 * Data: logs carry event, reference, error class and a URL-stripped message only — never
 *   tokens, emails, request bodies or menu content. Runtime-independent for tests.
 */
export function failureReference(
  event: string,
  error: unknown,
  context: Record<string, string | number | boolean | null> = {}
): string {
  const reference = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  const e = error instanceof Error ? error : null;
  const rawMessage = e ? e.message : error != null ? String(error) : "";
  const message = rawMessage ? rawMessage.replace(/https?:\/\/\S+/g, "[url]").slice(0, 300) : null;
  console.error(
    JSON.stringify({
      level: "error",
      event,
      reference,
      error_name: e?.name ?? typeof error,
      error_message: message,
      ...context,
    })
  );
  return reference;
}

export function unhandledErrorResponse(
  fnName: string,
  error: unknown,
  corsHeaders: Record<string, string>
): Response {
  const reference = failureReference(fnName, error);
  return new Response(JSON.stringify({ code: "billing_unavailable", reference }), {
    status: 500,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
