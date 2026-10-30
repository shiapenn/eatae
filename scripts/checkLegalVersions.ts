/** ## Modification Guide: append new dated entries; never update a previously committed lock/hash. */
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
export function assertLegalLocks(
  current: Record<string, string>,
  prior: Record<string, string>,
  sources: Record<string, string>
) {
  for (const [file, hash] of Object.entries(prior)) {
    if (current[file] !== hash)
      throw new Error(`Immutable legal version edited or removed: ${file}`);
  }
  if (Object.keys(current).sort().join() !== Object.keys(sources).sort().join())
    throw new Error("Legal lock entries differ from version files");
  for (const [file, source] of Object.entries(sources)) {
    if (createHash("sha256").update(source).digest("hex") !== current[file])
      throw new Error(`Legal content changed without new version: ${file}`);
  }
}
export function checkLegalVersions() {
  const base = "src/content/legal/versions/",
    lockPath = "src/content/legal/version-lock.json";
  const current = JSON.parse(readFileSync(lockPath, "utf8")) as Record<string, string>;
  const sources: Record<string, string> = {};
  for (const doc of readdirSync(base))
    for (const file of readdirSync(base + doc))
      sources[`${doc}/${file}`] = readFileSync(base + doc + "/" + file, "utf8");
  let prior: Record<string, string> = {};
  const ref = process.env.LEGAL_BASE_REF || "HEAD^";
  execFileSync("git", ["rev-parse", "--verify", ref], { stdio: "ignore" });
  const priorFiles = execFileSync("git", ["ls-tree", "--name-only", ref, lockPath], {
    encoding: "utf8",
  });
  if (priorFiles.trim()) {
    try {
      prior = JSON.parse(
        execFileSync("git", ["show", `${ref}:${lockPath}`], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      );
    } catch {
      throw new Error("Previously committed legal lock could not be read");
    }
  }
  assertLegalLocks(current, prior, sources);
  console.log(`Legal immutable lock PASS: ${Object.keys(current).length} language versions`);
}
if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/checkLegalVersions.ts"))
  checkLegalVersions();
