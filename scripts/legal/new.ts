/** ## Modification Guide: scaffold only; inspect wording/diffs, append hashes, then run legal tests. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { documentTypes, normalizeDocument, splitDocuments, validateBilingual } from "./source";

export function scaffold(args: string[]) {
  const [type, date, revisionText, enPath, zhPath, destination = "docs/legal-drafts/scaffold"] =
    args;
  if (
    !documentTypes.includes(type as (typeof documentTypes)[number]) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
    !/^[1-9]\d*$/.test(revisionText || "") ||
    !enPath ||
    !zhPath
  )
    throw new Error(
      "Usage: bun run legal:new <document> <YYYY-MM-DD> <revision> <en.md> <zh.md> [draft-output-directory]"
    );
  const document = type as (typeof documentTypes)[number];
  const read = (path: string, language: "en" | "zh") => {
    const source = readFileSync(path, "utf8");
    const body =
      /TERMS OF SERVICE/.test(source) && /COOKIE POLICY/.test(source)
        ? splitDocuments(source)[document]
        : source;
    return normalizeDocument(body, document, language);
  };
  const bodies = { en: read(enPath, "en"), zh: read(zhPath, "zh") };
  validateBilingual(bodies.en, bodies.zh);
  const targets = ["en", "zh"].map((language) =>
    resolve(destination, `${date}.r${revisionText}.${language}.json`)
  );
  if (targets.some(existsSync)) throw new Error("Refusing to overwrite an existing draft/version");
  mkdirSync(destination, { recursive: true });
  for (const [index, language] of (["en", "zh"] as const).entries()) {
    const markdown = bodies[language];
    const entry = {
      id: `${date}-r${revisionText}`,
      effectiveDate: date,
      revision: Number(revisionText),
      lastUpdated: date,
      changelog: "DRAFT: Legal approval and date metadata review required before import.",
      strictBilingual: true,
      content: {
        title: markdown.split("\n")[0].replace(/^# /, ""),
        lastUpdated: date,
        sections: [],
        markdown,
      },
    };
    writeFileSync(targets[index], JSON.stringify(entry, null, 2) + "\n", { flag: "wx" });
  }
  return targets;
}
if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/legal/new.ts")) {
  try {
    console.log(scaffold(process.argv.slice(2)).join("\n"));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Scaffold failed");
    process.exitCode = 1;
  }
}
