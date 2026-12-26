/**
 * Regression tests for SEC-003 (atomic account deletion) and SEC-021 (no raw error.message in 500s).
 */
import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleDeleteAccount, type DeleteAccountDeps } from "../handler.ts";

const USER_ID = "22222222-2222-4222-8222-222222222222";

function makeDeps(overrides: Partial<DeleteAccountDeps> = {}) {
  const calls: string[] = [];
  const deps: DeleteAccountDeps = {
    authenticate: async () => USER_ID,
    deleteAccountData: async (uid) => {
      calls.push(`deleteAccountData:${uid}`);
      return { error: null };
    },
    insertFeedback: async () => {
      calls.push("insertFeedback");
      return { error: null };
    },
    cleanupExports: async (uid) => {
      calls.push(`cleanupExports:${uid}`);
    },
    deleteAuthUser: async (uid) => {
      calls.push(`deleteAuthUser:${uid}`);
      return { error: null };
    },
    ...overrides,
  };
  return { deps, calls };
}

function post(body: unknown = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/delete-account", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer valid-jwt",
    },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "SEC-003 delete-account: blocked atomic RPC skips feedback, Storage cleanup, and auth deletion",
  async () => {
    const { deps, calls } = makeDeps({
      deleteAccountData: async (uid) => {
        calls.push(`deleteAccountData:${uid}`);
        return {
          error: {
            code: "P0001",
            message: "active_paid_subscription_blocks_deletion",
          },
        };
      },
    });
    const res = await handleDeleteAccount(
      post({ feedback: ["too_expensive"], otherFeedback: "note" }),
      deps
    );
    assertEquals(res.status, 400);
    const json = await res.json();
    assertEquals(json.code, "active_paid_subscription_blocks_deletion");
    assertEquals(calls, [`deleteAccountData:${USER_ID}`]);
  }
);

Deno.test(
  "SEC-003/SEC-021 delete-account: non-blocking DB failure returns opaque 500 with reference and never runs Storage/auth deletion",
  async () => {
    const rawSecret = "ERROR: relation public.internal_secret_table failed at pg_host:5432";
    const { deps, calls } = makeDeps({
      deleteAccountData: async (uid) => {
        calls.push(`deleteAccountData:${uid}`);
        return { error: { code: "XX000", message: rawSecret } };
      },
    });
    const res = await handleDeleteAccount(post(), deps);
    assertEquals(res.status, 500);
    const bodyText = await res.text();
    assertEquals(bodyText.includes(rawSecret), false);
    const json = JSON.parse(bodyText);
    assertEquals(json.code, "account_deletion_failed");
    assertMatch(json.reference, /^[A-F0-9]{10}$/);
    assertEquals(calls, [`deleteAccountData:${USER_ID}`]);
  }
);

Deno.test(
  "SEC-021 delete-account: unexpected thrown Error never leaks raw error.message in HTTP 500",
  async () => {
    const rawSecret = "FATAL: connection string postgres://secret@internal:5432/prod";
    const { deps } = makeDeps({
      deleteAccountData: async () => {
        throw new Error(rawSecret);
      },
    });
    const res = await handleDeleteAccount(post(), deps);
    assertEquals(res.status, 500);
    const bodyText = await res.text();
    assertEquals(bodyText.includes(rawSecret), false);
    assertEquals(bodyText.includes("postgres://"), false);
    const json = JSON.parse(bodyText);
    assertEquals(json.code, "account_deletion_failed");
    assertEquals(json.error, "Internal server error");
    assertMatch(json.reference, /^[A-F0-9]{10}$/);
  }
);

Deno.test(
  "SEC-003 delete-account: best-effort Storage cleanup failure still completes auth deletion",
  async () => {
    const { deps, calls } = makeDeps({
      cleanupExports: async (uid) => {
        calls.push(`cleanupExports:${uid}`);
        throw new Error("storage outage");
      },
    });
    const res = await handleDeleteAccount(post(), deps);
    assertEquals(res.status, 200);
    assertEquals(calls, [
      `deleteAccountData:${USER_ID}`,
      `cleanupExports:${USER_ID}`,
      `deleteAuthUser:${USER_ID}`,
    ]);
  }
);

Deno.test(
  "SEC-003 delete-account: JSON null, primitive, array, and malformed bodies still complete full deletion",
  async () => {
    const rawBodies = ["null", "123", "true", "[]", JSON.stringify({ feedback: "bad", otherFeedback: 42 })];
    for (const rawBody of rawBodies) {
      const { deps, calls } = makeDeps();
      const req = new Request("https://eatae.xyz/functions/v1/delete-account", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: rawBody,
      });
      const res = await handleDeleteAccount(req, deps);
      assertEquals(res.status, 200);
      assertEquals(calls, [
        `deleteAccountData:${USER_ID}`,
        `cleanupExports:${USER_ID}`,
        `deleteAuthUser:${USER_ID}`,
      ]);
    }
  }
);

Deno.test(
  "SEC-003 delete-account: best-effort insertFeedback exception still completes Storage cleanup and auth deletion",
  async () => {
    const { deps, calls } = makeDeps({
      insertFeedback: async () => {
        calls.push("insertFeedback");
        throw new Error("feedback table unavailable");
      },
    });
    const res = await handleDeleteAccount(
      post({ feedback: ["too_expensive"], otherFeedback: "note" }),
      deps
    );
    assertEquals(res.status, 200);
    assertEquals(calls, [
      `deleteAccountData:${USER_ID}`,
      "insertFeedback",
      `cleanupExports:${USER_ID}`,
      `deleteAuthUser:${USER_ID}`,
    ]);
  }
);

Deno.test(
  "SEC-003/SEC-021 delete-account: non-P0001 error mentioning blocked token returns opaque 500 and logs structured PostgREST details",
  async () => {
    const logged: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      logged.push(args.map((a) => String(a)).join(" "));
    };
    try {
      const { deps, calls } = makeDeps({
        deleteAccountData: async (uid) => {
          calls.push(`deleteAccountData:${uid}`);
          return {
            error: {
              code: "XX000",
              message: "unexpected active_paid_subscription_blocks_deletion internal failure",
              details: "constraint detail",
              hint: "check trigger",
            } as { code?: string; message?: string },
          };
        },
      });
      const res = await handleDeleteAccount(post(), deps);
      assertEquals(res.status, 500);
      const bodyText = await res.text();
      assertEquals(bodyText.includes("constraint detail"), false);
      const json = JSON.parse(bodyText);
      assertEquals(json.code, "account_deletion_failed");
      assertEquals(calls, [`deleteAccountData:${USER_ID}`]);

      const entry = JSON.parse(logged[logged.length - 1]);
      assertEquals(entry.reference, json.reference);
      assertEquals(entry.error_code, "XX000");
      assertEquals(entry.error_message === "[object Object]", false);
      assertEquals(String(entry.error_message).includes("constraint detail"), true);
      assertEquals(String(entry.error_message).includes("check trigger"), true);
    } finally {
      console.error = origError;
    }
  }
);
