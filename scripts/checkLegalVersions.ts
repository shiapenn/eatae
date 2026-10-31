/** ## Modification Guide: append new dated entries; never update a previously committed lock/hash. */
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { validateBilingual } from "./legal/source";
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
  for (const doc of readdirSync(base)) {
    const entries = Object.entries(sources)
      .filter(([file]) => file.startsWith(`${doc}/`))
      .map(([file, source]) => ({ file, entry: JSON.parse(source) }));
    for (const language of ["en", "zh"]) {
      const versions = entries.filter(({ file }) => file.endsWith(`.${language}.json`));
      if (!versions.length) throw new Error(`Legal document has no latest: ${doc}/${language}`);
      const keys = new Set<string>(),
        ids = new Set<string>();
      for (const { entry } of versions) {
        const revision = entry.revision ?? 1,
          key = `${entry.effectiveDate}:${revision}`;
        if (keys.has(key) || ids.has(entry.id))
          throw new Error(`Duplicate legal date/revision: ${doc}/${language}`);
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(entry.effectiveDate) ||
          !Number.isInteger(revision) ||
          revision < 1 ||
          !entry.changelog ||
          !entry.lastUpdated
        )
          throw new Error("Invalid legal metadata");
        keys.add(key);
        ids.add(entry.id);
      }
    }
    for (const { entry } of entries.filter(
      ({ file, entry }) => file.endsWith(".en.json") && entry.strictBilingual
    )) {
      const chinese = entries.find(
        ({ file, entry: other }) => file.endsWith(".zh.json") && other.id === entry.id
      )?.entry;
      if (!chinese?.strictBilingual)
        throw new Error(`Missing strict Chinese version: ${doc}/${entry.id}`);
      validateBilingual(entry.content.markdown, chinese.content.markdown);
    }
  }
  console.log(`Legal immutable lock PASS: ${Object.keys(current).length} language versions`);
}
if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/checkLegalVersions.ts"))
  checkLegalVersions();
