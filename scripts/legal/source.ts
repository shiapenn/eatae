/**
 * ## Modification Guide
 * Design: LegalText owns typography; this adapter only normalizes Markdown structure.
 * Logic: section numbers/title positions, not heading depth, identify source clauses.
 * Data: owner-supplied bilingual Markdown imported into src/content/legal/versions/; never translate wording.
 */
export const documentTypes = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"] as const;
export type DocumentType = (typeof documentTypes)[number];
export const refundEditorNote =
  "*(注：根据最新版本，关于“菜单通行证”的不可退款限制已被移除，以匹配第 5.6 节中的退款与争议处理逻辑)*";

export function splitDocuments(source: string): Record<DocumentType, string> {
  const starts = [...source.matchAll(/^#{1,2}\s+(?:\*\*)?([1-5])\.\s+(.+)$/gm)].filter((match) =>
    /TERMS OF SERVICE|PRIVACY POLICY|COOKIE POLICY|AI CONTENT DISCLAIMER|REFUND POLICY/.test(
      match[2]
    )
  );
  if (starts.length !== 5) throw new Error("Expected all five legal documents");
  return Object.fromEntries(
    starts.map((match, i) => [
      documentTypes[Number(match[1]) - 1],
      source
        .slice(match.index, starts[i + 1]?.index ?? source.length)
        .replace(/\n---\s*$/, "")
        .trim(),
    ])
  ) as Record<DocumentType, string>;
}

export interface SourceSection {
  number: string;
  title: string;
  body: string;
}
export function sections(markdown: string): SourceSection[] {
  const matches = [...markdown.matchAll(/^#{1,6}\s+(?:\*\*)?(\d+(?:\.\d+)?)\.?\s+([^\n]+)$/gm)];
  // Normalized document titles have no section number.
  return matches.map((match, i) => ({
    number: match[1],
    title: match[2].replace(/\*\*$/, ""),
    body: markdown
      .slice((match.index ?? 0) + match[0].length, matches[i + 1]?.index ?? markdown.length)
      .trim(),
  }));
}
export function listCount(body: string) {
  return [...body.matchAll(/^\s*(?:[-*+] |\d+[.)] )/gm)].length;
}
export function editorNotes(markdown: string): string[] {
  return markdown
    .split("\n")
    .filter((line) => /^\s*(?:\*{1,2}|_{1,2}|[（(])+\s*(?:注：|Note:)/i.test(line));
}
export function normalizeDocument(source: string, type: DocumentType, language: "en" | "zh") {
  let text = source.replace(/\r\n/g, "\n");
  text = text.replace(
    /^#{1,2}\s+(?:\*\*)?\d+\.\s+([^\n]+)/,
    (_, title: string) => `# ${title.replace(/\*\*$/, "")}`
  );
  text = text.replace(
    /^(#{1,6})\s+(?:\*\*)?(\d+(?:\.\d+)?)\.?(\s+.+)$/gm,
    (_, _level, number: string, title: string) =>
      `${number.includes(".") ? "###" : "##"} ${number}${number.includes(".") ? "" : "."}${title.replace(/\*\*$/, "")}`
  );
  text = text.replace(/^\*\*(\d+\.\d+\s+.+)\*\*$/gm, "### $1");
  text = text.replace(
    /^\*\*(Deleted menus and account deletion|已删除菜单与账户删除)\*\*$/gm,
    "### **$1**"
  );
  if (type === "refund" && language === "zh") text = text.replace(refundEditorNote, "");
  const contactNumber = { terms: 13, privacy: 12, cookies: 8, refund: 10, "ai-disclaimer": 0 }[
    type
  ];
  if (language === "en" && contactNumber) {
    const heading = new RegExp(`(^## ${contactNumber}\\. [^\\n]+\\n)([\\s\\S]*)`, "m");
    text = text.replace(
      heading,
      (_, head: string, body: string) =>
        head +
        body
          .split("\n")
          .map((line) => {
            if (type === "refund")
              return /^\*\*(Email|Response Time):/.test(line) ? `- ${line}` : line;
            return /^(For legal inquiries:|For general support:|Privacy inquiries:|Data protection officer:|Cookie-related inquiries:)/.test(
              line
            )
              ? `- ${line}`
              : line;
          })
          .join("\n")
    );
  }
  if (type === "refund" && language === "zh") {
    text = text.replace(
      /(^## 4\. [^\n]+\n)([\s\S]*?)(?=^## 5\.)/m,
      (_, head: string, body: string) => {
        let index = 0;
        return head + body.replace(/^- /gm, () => `${++index}. `);
      }
    );
  }
  // Standardize indentation for nested list items, with no text/order changes.
  return (
    text
      .replace(/^ {4}- /gm, "  - ")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n"
  );
}
export function validateBilingual(en: string, zh: string) {
  const english = sections(en),
    chinese = sections(zh);
  if (english.map((s) => s.number).join() !== chinese.map((s) => s.number).join())
    throw new Error("Bilingual section numbering/title positions differ");
  for (let i = 0; i < english.length; i++) {
    if (listCount(english[i].body) !== listCount(chinese[i].body))
      throw new Error(
        `Section ${english[i].number} list count differs: EN ${listCount(english[i].body)} / ZH ${listCount(chinese[i].body)}`
      );
  }
  for (const text of [en, zh]) {
    if (text.includes("•")) throw new Error("Legacy bullet characters are prohibited");
    if (/mailto:info@whateat\.xyz/i.test(text)) throw new Error("Retired contact target");
    if (text.includes(refundEditorNote)) throw new Error("Editor note cannot be published");
    const notes = editorNotes(text);
    if (notes.length) throw new Error(`Editor note cannot be published: ${notes.join(" | ")}`);
  }
}
