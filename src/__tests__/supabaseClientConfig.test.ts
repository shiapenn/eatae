/**
 * Verifies Supabase client creation with the new `sb_publishable_*` key format,
 * direct Google OAuth URL construction, and safe storage fallback.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSupabaseClient, safeLocalStorage } from "@/integrations/supabase/createClient";

const SYNTHETIC_URL = "https://example-project-ref.supabase.co";
const SYNTHETIC_PUBLISHABLE_KEY = "sb_publishable_test_synthetic_key_not_a_secret";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createSupabaseClient with sb_publishable_* key", () => {
  it("sends apikey without Authorization Bearer on anonymous Edge Function calls", async () => {
    const calls: Array<{ url: string; headers: Headers }> = [];
    const customFetch: typeof fetch = async (input, init) => {
      calls.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
        headers: new Headers(init?.headers),
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const client = createSupabaseClient(SYNTHETIC_URL, SYNTHETIC_PUBLISHABLE_KEY, {
      global: { fetch: customFetch },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const { data, error } = await client.functions.invoke("shared-menu", {
      body: { menuId: "menu-1" },
    });

    expect(error).toBeNull();
    expect(data).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${SYNTHETIC_URL}/functions/v1/shared-menu`);
    expect(calls[0].headers.get("apikey")).toBe(SYNTHETIC_PUBLISHABLE_KEY);
    // New publishable keys are not JWTs and must not be sent as Bearer tokens.
    expect(calls[0].headers.get("Authorization")).toBeNull();
  });

  it("preserves explicit user Bearer JWT alongside the publishable apikey header", async () => {
    const calls: Array<{ headers: Headers }> = [];
    const customFetch: typeof fetch = async (_input, init) => {
      calls.push({ headers: new Headers(init?.headers) });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const client = createSupabaseClient(SYNTHETIC_URL, SYNTHETIC_PUBLISHABLE_KEY, {
      global: { fetch: customFetch },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const { error } = await client.functions.invoke("menu-content", {
      body: { menuId: "menu-1" },
      headers: { Authorization: "Bearer synthetic-user-jwt" },
    });

    expect(error).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.get("apikey")).toBe(SYNTHETIC_PUBLISHABLE_KEY);
    expect(calls[0].headers.get("Authorization")).toBe("Bearer synthetic-user-jwt");
  });

  it("builds a direct Supabase Google OAuth authorize URL preserving redirectTo", async () => {
    const client = createSupabaseClient(SYNTHETIC_URL, SYNTHETIC_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const redirectTo = "https://eatae.xyz/checkout/return?session_id=cs_test_123";
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });

    expect(error).toBeNull();
    expect(data.provider).toBe("google");
    expect(data.url).toBeTruthy();

    const parsed = new URL(data.url!);
    expect(parsed.origin).toBe(SYNTHETIC_URL);
    expect(parsed.pathname).toBe("/auth/v1/authorize");
    expect(parsed.searchParams.get("provider")).toBe("google");
    expect(parsed.searchParams.get("redirect_to")).toBe(redirectTo);
  });
});

describe("safeLocalStorage", () => {
  it("returns undefined when window is unavailable", () => {
    expect(safeLocalStorage()).toBeUndefined();
  });

  it("returns window.localStorage when accessible", () => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: 0,
    } as unknown as Storage;
    vi.stubGlobal("window", { localStorage: storage });

    expect(safeLocalStorage()).toBe(storage);
  });

  it("returns undefined when localStorage access throws", () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });

    expect(safeLocalStorage()).toBeUndefined();
  });
});
