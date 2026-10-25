/**
 * ## Modification Guide
 * Logic: replay only an existing request; refuse to mint a new ID or consume test quota.
 * Data: explicit session file, request ID, original input file and output directory outside the repo.
 * Setup: EATAE_NONADMIN_SESSION_FILE, EATAE_PHASE3_REQUEST_ID, EATAE_PHASE3_INPUT_FILE,
 * EATAE_PHASE3_CAPTURE_DIR and standard VITE_SUPABASE_URL/PUBLISHABLE_KEY.
 */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export async function capturePhase3Replay() {
  const {
    EATAE_NONADMIN_SESSION_FILE: file,
    EATAE_PHASE3_REQUEST_ID: requestId,
    EATAE_PHASE3_INPUT_FILE: inputFile,
    EATAE_PHASE3_CAPTURE_DIR: dir,
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  } = process.env;
  if (!file || !requestId || !inputFile || !dir || !url || !key)
    throw new Error(
      "Explicit session, existing request, original input and capture directory required"
    );
  const stored = JSON.parse(readFileSync(file, "utf8"));
  const token = (stored.session ?? stored).access_token;
  assert.equal(typeof token, "string");
  const headers = {
    apikey: key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const read = async (path: string) => {
    const response = await fetch(`${url}/rest/v1/${path}`, { headers });
    assert.equal(response.status, 200);
    return response.json();
  };
  const requests = await read(
    `generation_requests?select=status,menu_id,quota_counted&request_id=eq.${requestId}`
  );
  assert.equal(
    requests.length,
    1,
    "Must replay a request belonging to the explicitly selected user"
  );
  assert.equal(requests[0].status, "succeeded");
  const before = await read("usage_counters?select=weekly_menus");
  const input = JSON.parse(readFileSync(inputFile, "utf8"));
  mkdirSync(dir, { recursive: true });
  for (const flow of ["second-tab", "double-return"]) {
    await Promise.all(
      [1, 2].map(async (n) => {
        const response = await fetch(`${url}/functions/v1/generate-menu`, {
          method: "POST",
          headers,
          body: JSON.stringify({ input, requestId }),
        });
        const raw = await response.text();
        assert.ok(!raw.includes(token) && !raw.includes(key));
        writeFileSync(
          join(dir, `${flow}-${n}.http`),
          `HTTP ${response.status}\nContent-Type: ${response.headers.get("content-type")}\n\n${raw}`
        );
        assert.equal(response.status, 200);
        const result = JSON.parse(raw);
        assert.equal(result.menuId, requests[0].menu_id);
        assert.ok(!JSON.stringify(result.menu).includes('"recipe"'));
      })
    );
  }
  assert.deepEqual(await read("usage_counters?select=weekly_menus"), before);
  const menus = await read(`saved_menus?select=id&generation_request_id=eq.${requestId}`);
  assert.equal(menus.length, 1);
  assert.equal(menus[0].id, requests[0].menu_id);
  console.log("Existing request replays return one menu with no additional quota consumption.");
}
if (import.meta.main) await capturePhase3Replay();
