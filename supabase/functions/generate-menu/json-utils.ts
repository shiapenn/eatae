/**
 * ## Modification Guide
 * - **Adjust cleaning regexes**: Edit `cleanRawJson()`.
 * - **Improve truncation repair**: Edit `repairTruncatedJson()`.
 *   The function counts open braces/brackets and closes them.
 */

/** Strip markdown fences and fix common AI-output quirks. */
export function cleanRawJson(raw: string): string {
  let content = raw.trim();

  // Remove markdown code fences
  if (content.startsWith("```json")) {
    content = content.slice(7);
  } else if (content.startsWith("```")) {
    content = content.slice(3);
  }
  if (content.endsWith("```")) {
    content = content.slice(0, -3);
  }
  content = content.trim();

  // Fix missing commas between array string elements
  content = content.replace(/"\s*\n(\s*)"(?![:,\]}])/g, '",\n$1"');
  // Fix missing commas between array objects
  content = content.replace(/\}\s*\n(\s*)\{/g, "},\n$1{");
  // Fix trailing commas before closing brackets
  content = content.replace(/,(\s*[\]\}])/g, "$1");

  return content;
}

/** Attempt to close truncated JSON so it can still be parsed. */
export function repairTruncatedJson(jsonStr: string): string {
  let repaired = jsonStr;

  if (repaired.trim().endsWith("}")) return repaired;

  console.log("Detected truncated JSON, attempting repair...");

  // Strategy 1: find last complete "tips" value and close from there
  const lastTips = repaired.lastIndexOf('"tips":');
  if (lastTips !== -1) {
    let pos = lastTips + 7;
    while (pos < repaired.length && /\s/.test(repaired[pos])) pos++;

    if (repaired[pos] === '"') {
      pos++;
      while (pos < repaired.length) {
        if (repaired[pos] === "\\" && pos + 1 < repaired.length) {
          pos += 2;
        } else if (repaired[pos] === '"') {
          pos++;
          break;
        } else {
          pos++;
        }
      }
    }

    repaired =
      repaired.substring(0, pos) +
      '}}],"totalCost":0,"chefsNotes":"Menu generation was truncated. Please regenerate for complete details."}';
    console.log("JSON repair completed (tips strategy)");
    return repaired;
  }

  // Strategy 2: brute-force close open structures
  let openBraces = 0;
  let openBrackets = 0;
  let inString = false;
  let escape = false;

  for (const char of repaired) {
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\" && inString) {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === "{") openBraces++;
      else if (char === "}") openBraces--;
      else if (char === "[") openBrackets++;
      else if (char === "]") openBrackets--;
    }
  }

  if (inString) repaired += '"';
  while (openBrackets > 0) {
    repaired += "]";
    openBrackets--;
  }
  while (openBraces > 0) {
    repaired += "}";
    openBraces--;
  }

  console.log("JSON repair completed (brace-count strategy)");
  return repaired;
}
