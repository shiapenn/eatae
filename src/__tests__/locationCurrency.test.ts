import { describe, it, expect, vi, afterEach } from "vitest";
import {
  isSupportedCurrency,
  searchLocationSuggestions,
  getCurrencyForCountry,
} from "@/lib/locationCurrency";

describe("isSupportedCurrency", () => {
  it("accepts known currency codes", () => {
    expect(isSupportedCurrency("USD")).toBe(true);
    expect(isSupportedCurrency("EUR")).toBe(true);
  });

  it("rejects unknown or malformed codes", () => {
    expect(isSupportedCurrency("XXX")).toBe(false);
    expect(isSupportedCurrency("usd")).toBe(false);
    expect(isSupportedCurrency("")).toBe(false);
    expect(isSupportedCurrency("US")).toBe(false);
  });
});

describe("locationCurrency timeout and negative caching", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("enforces the 5s timeout even when the caller passes its own AbortSignal", async () => {
    vi.useFakeTimers();

    let observedSignal: AbortSignal | null | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      observedSignal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });

    const callerController = new AbortController();
    const pending = searchLocationSuggestions("Tokyo", { signal: callerController.signal });

    // Advance past the 5s API_TIMEOUT_MS while the caller signal remains un-aborted.
    await vi.advanceTimersByTimeAsync(5001);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(callerController.signal.aborted).toBe(false);
    expect(observedSignal?.aborted).toBe(true);
    await expect(pending).resolves.toEqual([]);
  });

  it("still aborts immediately when the caller aborts its AbortSignal before the timeout", async () => {
    vi.useFakeTimers();

    let observedSignal: AbortSignal | null | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      observedSignal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });

    const callerController = new AbortController();
    const pending = searchLocationSuggestions("Kyoto", { signal: callerController.signal });

    callerController.abort();
    expect(observedSignal?.aborted).toBe(true);
    await expect(pending).resolves.toEqual([]);
  });

  it("does not cache transient 5xx RestCountries failures for unmapped countryCode fallback lookups", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ currencies: { JPY: { name: "Japanese yen" } } }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    // Use unmapped code "QQ" to exercise the network fallback path (known alpha-2 codes resolve offline).
    const first = await getCurrencyForCountry({ countryCode: "QQ" });
    expect(first).toBeNull();

    const second = await getCurrencyForCountry({ countryCode: "QQ" });
    expect(second).toBe("JPY");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("does not cache transient network errors for unmapped countryCode fallback lookups", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ currencies: { KRW: { name: "South Korean won" } } }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    // Use unmapped code "QX" to exercise the network fallback path (known alpha-2 codes resolve offline).
    const first = await getCurrencyForCountry({ countryCode: "QX" });
    expect(first).toBeNull();

    const second = await getCurrencyForCountry({ countryCode: "QX" });
    expect(second).toBe("KRW");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("does not cache transient 5xx or network failures for countryName lookups", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockRejectedValueOnce(new TypeError("Network down"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ currencies: { SGD: { name: "Singapore dollar" } } }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    expect(await getCurrencyForCountry({ countryName: "Singapore" })).toBeNull();
    expect(await getCurrencyForCountry({ countryName: "Singapore" })).toBeNull();
    expect(await getCurrencyForCountry({ countryName: "Singapore" })).toBe("SGD");
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("caches definitive 404 negatives so unknown codes are not re-fetched", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("Not Found", { status: 404 }));

    expect(await getCurrencyForCountry({ countryCode: "ZZ" })).toBeNull();
    expect(await getCurrencyForCountry({ countryCode: "ZZ" })).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
