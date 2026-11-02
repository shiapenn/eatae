/** ## Modification Guide
 * Cache: all page reads use the app QueryClient, owner-scoped keys and one-minute freshness.
 * Timing: PAGE_DATA_TIMEOUT_MS bounds reads; late results cannot overwrite timed-out cache entries.
 * Authority: cached display data never authorizes a mutation, export, recipe or payment.
 */
export const PAGE_DATA_TIMEOUT_MS = 3000;
export const PAGE_DATA_STALE_MS = 60_000;

export async function boundedPageRead<T>(read: () => PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(read),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("page_data_timeout")), PAGE_DATA_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function pageQueryOptions<T>(queryKey: readonly unknown[], read: () => PromiseLike<T>) {
  return {
    queryKey,
    queryFn: () => boundedPageRead(read),
    staleTime: PAGE_DATA_STALE_MS,
    retry: false as const,
    refetchOnWindowFocus: false,
  };
}
