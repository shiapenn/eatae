/**
 * ## Modification Guide
 * Logic: read-only calls with an explicitly selected real other-user session.
 * Data: EATAE_NONADMIN_SESSION_FILE (kept outside repo), EATAE_PHASE2_MENU_ID,
 * EATAE_PHASE2_OWNER_ID, EATAE_PHASE2_CAPTURE_DIR; no credentials in output.
 */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export async function captureOtherUser() {
  const file = process.env.EATAE_NONADMIN_SESSION_FILE;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const menuId = process.env.EATAE_PHASE2_MENU_ID;
  const owner = process.env.EATAE_PHASE2_OWNER_ID;
  const dir = process.env.EATAE_PHASE2_CAPTURE_DIR;
  if (!file || !url || !key || !menuId || !owner || !dir)
    throw new Error("Selected session, menu/owner IDs and output directory required");
  const stored = JSON.parse(readFileSync(file, "utf8"));
  const session = stored.session ?? stored;
  const token = session.access_token;
  assert.equal(typeof token, "string");
  const headers = {
    apikey: key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const userResponse = await fetch(`${url}/auth/v1/user`, { headers });
  assert.equal(userResponse.status, 200);
  const user = await userResponse.json();
  assert.notEqual(user.id, owner, "Must be a real other user's token, not the menu owner");
  const role = await fetch(`${url}/rest/v1/rpc/has_role`, {
    method: "POST",
    headers,
    body: JSON.stringify({ check_role: "admin" }),
  });
  assert.equal(role.status, 200);
  assert.equal(await role.json(), false, "Must use an ordinary account");
  mkdirSync(dir, { recursive: true });
  for (const endpoint of ["shared-menu", "menu-content", "admin-menu-content"]) {
    const response = await fetch(`${url}/functions/v1/${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ menuId }),
    });
    const body = await response.text();
    assert.ok(!body.includes(token) && !body.includes(key));
    writeFileSync(
      join(dir, `other-user-${endpoint}.http`),
      `HTTP ${response.status}\nContent-Type: ${response.headers.get("Content-Type")}\n\n${body}`
    );
    assert.equal(response.status, endpoint === "admin-menu-content" ? 403 : 200);
    const result = JSON.parse(body);
    if (endpoint === "admin-menu-content") {
      assert.equal(result.error, "admin_required");
      assert.equal(result.menu, undefined);
      assert.equal(result.content, undefined);
      continue;
    }
    assert.ok(result.menu, "Public read must return a menu overview");
    assert.ok(!JSON.stringify(result.menu).includes('"recipe"'));
    if (endpoint === "menu-content") {
      assert.equal(result.content.mode, "none");
      assert.deepEqual(result.content.dishes, []);
    }
  }
  const rest = await fetch(`${url}/rest/v1/menu_recipes?select=*&menu_id=eq.${menuId}`, {
    headers,
  });
  const body = await rest.text();
  assert.ok(!body.includes(token) && !body.includes(key));
  writeFileSync(
    join(dir, "other-user-rest-recipes.http"),
    `HTTP ${rest.status}\nContent-Type: ${rest.headers.get("Content-Type")}\n\n${body}`
  );
  assert.equal(rest.status, 403);
  console.log(
    "Real other-user shared overview, recipe withholding, admin denial and direct REST denial passed."
  );
}
if (import.meta.main) await captureOtherUser();
