/** ## Modification Guide
 * Cache: all page reads use the app QueryClient, owner-scoped keys and one-minute freshness.
 * Timing: PAGE_DATA_TIMEOUT_MS bounds secondary reads, PRIMARY_PAGE_TIMEOUT_MS primary content; late results cannot overwrite timed-out cache entries.
 * Authority: cached display data never authorizes a mutation, export, recipe or payment.
 */
export const PAGE_DATA_TIMEOUT_MS = 3000;
export const PAGE_DATA_STALE_MS = 60_000;
/** Budget for a page's primary content read (menu detail, billing recovery incl. read-back). */
export const PRIMARY_PAGE_TIMEOUT_MS = 15_000;
/** Per-attempt ceiling for primary reads so a stalled first call still leaves budget for the quiet retry. */
export const PRIMARY_ATTEMPT_TIMEOUT_MS = 8_000;
export const BILLING_RECOVERY_TIMEOUT_MS = PRIMARY_PAGE_TIMEOUT_MS;
export const PAGE_RETRY_DELAY_MS = 250;

export async function boundedPageRead<T>(
  read: () => PromiseLike<T>,
  timeoutMs = PAGE_DATA_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(read),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("page_data_timeout")), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** One quiet retry shares the original deadline; it cannot double the wait budget. */
export async function quietPageRead<T>(
  read: () => PromiseLike<T>,
  timeoutMs = PAGE_DATA_TIMEOUT_MS,
  attemptTimeoutMs?: number
): Promise<T> {
  const firstAttempt =
    attemptTimeoutMs && attemptTimeoutMs > 0 && attemptTimeoutMs < timeoutMs
      ? () => boundedPageRead(read, attemptTimeoutMs)
      : read;
  return boundedPageRead(async () => {
    try {
      return await firstAttempt();
    } catch (error) {
      const status = (error as { context?: { status?: number } })?.context?.status;
      if (status && status >= 400 && status < 500 && status !== 429) throw error;
      await new Promise((resolve) => setTimeout(resolve, PAGE_RETRY_DELAY_MS));
      return read();
    }
  }, timeoutMs);
}

export function pageQueryOptions<T>(
  queryKey: readonly unknown[],
  read: () => PromiseLike<T>,
  timeoutMs = PAGE_DATA_TIMEOUT_MS
) {
  return {
    queryKey,
    queryFn: () => quietPageRead(read, timeoutMs),
    staleTime: PAGE_DATA_STALE_MS,
    retry: false as const,
    refetchOnWindowFocus: false,
  };
}
