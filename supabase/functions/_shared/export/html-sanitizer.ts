/**
 * Allowlist HTML/SVG sanitizer for client-supplied menu card HTML.
 *
 * ## Modification Guide
 * - Runtime-independent (runs in Deno Edge Functions and Node/Vitest without DOM globals).
 * - Never replace this allowlist tokenizer/serializer with regex blacklisting: regex
 *   stripping is vulnerable to tag reconstruction (`<scr<script>ipt>`), slash-separated
 *   attributes (`<svg/onload=...>`), unquoted values, and entity-encoded CSS/URLs.
 * - Only static layout HTML and decorative inline SVG pattern elements emitted by
 *   `src/lib/pdf/menuTemplate.ts` and `src/lib/pdf/visualSvg.ts` are permitted.
 */

export const MAX_CLIENT_PAGE_BYTES = 3_000_000;
const MAX_NESTING_DEPTH = 64;
const MAX_STYLE_VALUE_LENGTH = 200_000;

const ALLOWED_HTML_TAGS = new Set([
  "div",
  "header",
  "footer",
  "section",
  "article",
  "main",
  "p",
  "span",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "br",
  "hr",
]);

const VOID_HTML_TAGS = new Set(["br", "hr"]);

const ALLOWED_SVG_TAGS = new Set([
  "svg",
  "defs",
  "pattern",
  "rect",
  "path",
  "circle",
  "ellipse",
  "line",
  "g",
  "polygon",
  "polyline",
]);

/** Elements whose inner content must be discarded completely (not emitted as text). */
const DROP_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "noscript",
  "template",
  "textarea",
  "title",
  "xmp",
  "noembed",
  "noframes",
  "foreignobject",
  "math",
]);

const ALLOWED_CSS_PROPERTIES = new Set([
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "box-sizing",
  "display",
  "flex",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "align-self",
  "gap",
  "grid-template-columns",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "z-index",
  "overflow",
  "overflow-x",
  "overflow-y",
  "color",
  "background",
  "background-color",
  "background-image",
  "background-repeat",
  "background-size",
  "background-position",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-color",
  "border-width",
  "border-style",
  "border-radius",
  "border-collapse",
  "border-spacing",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
  "text-decoration",
  "vertical-align",
  "white-space",
  "word-break",
  "opacity",
  "mix-blend-mode",
  "pointer-events",
  "transform",
  "transform-origin",
  "list-style",
  "list-style-type",
]);

const SAFE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const SAFE_CLASS_RE = /^[A-Za-z0-9 _-]{1,128}$/;
const SAFE_SPAN_INT_RE = /^[1-9]\d{0,2}$/;
const SAFE_LANG_RE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const SAFE_SVG_NUM_RE = /^-?\d+(?:\.\d+)?(?:%|px|mm|pt|em)?$/;
const SAFE_SVG_VIEWBOX_RE =
  /^-?\d+(?:\.\d+)?(?:\s*,\s*|\s+)-?\d+(?:\.\d+)?(?:\s*,\s*|\s+)\d+(?:\.\d+)?(?:\s*,\s*|\s+)\d+(?:\.\d+)?$/;
const SAFE_SVG_COLOR_RE =
  /^(?:none|currentColor|transparent|#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[\d.\s,%deg/]+\)|url\(#[A-Za-z][A-Za-z0-9_-]{0,63}\))$/;
const SAFE_SVG_PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]+$/;
const SAFE_SVG_POINTS_RE = /^[0-9.,\s+-]+$/;
const SAFE_SVG_TRANSFORM_RE =
  /^(?:(?:translate|rotate|scale|skewX|skewY|matrix)\(\s*[-+\d.,\s]+\)\s*)+$/;

const SAFE_CSS_DATA_IMAGE_URL_RE =
  /^url\(\s*(['"]?)data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+\1\s*\)$/i;
const FORBIDDEN_CSS_TOKEN_RE =
  /(?:expression|javascript|vbscript|-moz-binding|behavior|image-set|cross-fade|element|@import)\b|(?:\bsrc\s*\()/i;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
  bull: "\u2022",
  middot: "\u00B7",
  copy: "\u00A9",
  ndash: "\u2013",
  mdash: "\u2014",
  colon: ":",
  tab: "\t",
  newline: "\n",
};

function decodeCodePoint(cp: number): string {
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return "";
  }
  return String.fromCodePoint(cp);
}

/** Decode HTML character references before validating values or re-escaping text. */
function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(?:#x([0-9a-fA-F]{1,6});?|#(\d{1,7});?|([a-zA-Z]{2,10});)/g,
    (match, hex: string | undefined, dec: string | undefined, named: string | undefined) => {
      if (hex !== undefined) return decodeCodePoint(Number.parseInt(hex, 16));
      if (dec !== undefined) return decodeCodePoint(Number.parseInt(dec, 10));
      if (named !== undefined) {
        const mapped = NAMED_ENTITIES[named.toLowerCase()];
        return mapped !== undefined ? mapped : match;
      }
      return match;
    }
  );
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Split CSS declarations respecting quotes and parentheses (e.g. data:image/png;base64,...). */
function splitCssDeclarations(style: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote: '"' | "'" | null = null;
  let parenDepth = 0;
  for (let i = 0; i < style.length; i++) {
    const ch = style[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      if (parenDepth > 0) parenDepth -= 1;
    } else if (ch === ";" && parenDepth === 0) {
      parts.push(style.slice(start, i));
      start = i + 1;
    }
  }
  if (start < style.length) parts.push(style.slice(start));
  return parts;
}

/** Validate CSS `url(...)` calls inside a single declaration value. */
function hasOnlySafeCssUrls(prop: string, value: string): boolean {
  const lower = value.toLowerCase();
  let searchFrom = 0;
  while (true) {
    const idx = lower.indexOf("url(", searchFrom);
    if (idx === -1) return true;
    // Only background / background-image may carry inline PNG texture data URIs.
    if (prop !== "background" && prop !== "background-image") return false;
    const closeIdx = value.indexOf(")", idx + 4);
    if (closeIdx === -1) return false;
    const segment = value.slice(idx, closeIdx + 1);
    if (!SAFE_CSS_DATA_IMAGE_URL_RE.test(segment)) return false;
    searchFrom = closeIdx + 1;
  }
}

export function sanitizeStyleAttribute(rawStyle: string): string | null {
  const decoded = decodeHtmlEntities(rawStyle);
  const safeDeclarations: string[] = [];
  for (const decl of splitCssDeclarations(decoded)) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const value = decl.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS_PROPERTIES.has(prop)) continue;
    if (!value || value.length > MAX_STYLE_VALUE_LENGTH) continue;
    // Reject CSS escapes, comments, blocks, at-rules, HTML delimiters, and control chars.
    if (/[\\@{}<>]/.test(value) || value.includes("/*") || value.includes("*/")) continue;
    // eslint-disable-next-line no-control-regex
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) continue;
    if (FORBIDDEN_CSS_TOKEN_RE.test(value)) continue;
    if (/\burl\s+\(/i.test(value)) continue;
    if (!hasOnlySafeCssUrls(prop, value)) continue;
    safeDeclarations.push(`${prop}: ${value}`);
  }
  return safeDeclarations.length > 0 ? safeDeclarations.join("; ") : null;
}

const SVG_CANONICAL_ATTRS: Record<string, string> = {
  viewbox: "viewBox",
  patternunits: "patternUnits",
  patterncontentunits: "patternContentUnits",
};

function sanitizeAttribute(
  tag: string,
  isSvg: boolean,
  rawName: string,
  rawValue: string
): [string, string] | null {
  const name = rawName.toLowerCase();
  const value = decodeHtmlEntities(rawValue).trim();

  if (name === "style") {
    const safe = sanitizeStyleAttribute(rawValue);
    return safe ? ["style", safe] : null;
  }
  if (name === "class") {
    return SAFE_CLASS_RE.test(value) ? ["class", value] : null;
  }
  if (name === "id") {
    return SAFE_ID_RE.test(value) ? ["id", value] : null;
  }

  if (!isSvg) {
    if ((name === "colspan" || name === "rowspan") && (tag === "td" || tag === "th")) {
      return SAFE_SPAN_INT_RE.test(value) ? [name, value] : null;
    }
    if (name === "dir" && (value === "ltr" || value === "rtl" || value === "auto")) {
      return ["dir", value];
    }
    if (name === "lang" && SAFE_LANG_RE.test(value)) {
      return ["lang", value];
    }
    return null;
  }

  // SVG element allowlisted attributes
  if (name === "xmlns" && tag === "svg") {
    return value === "http://www.w3.org/2000/svg" ? ["xmlns", value] : null;
  }
  if (
    name === "width" ||
    name === "height" ||
    name === "x" ||
    name === "y" ||
    name === "x1" ||
    name === "y1" ||
    name === "x2" ||
    name === "y2" ||
    name === "cx" ||
    name === "cy" ||
    name === "r" ||
    name === "rx" ||
    name === "ry" ||
    name === "stroke-width" ||
    name === "opacity" ||
    name === "fill-opacity" ||
    name === "stroke-opacity"
  ) {
    return SAFE_SVG_NUM_RE.test(value) ? [name, value] : null;
  }
  if (name === "viewbox") {
    return SAFE_SVG_VIEWBOX_RE.test(value) ? [SVG_CANONICAL_ATTRS[name], value] : null;
  }
  if (name === "patternunits" || name === "patterncontentunits") {
    return value === "userSpaceOnUse" || value === "objectBoundingBox"
      ? [SVG_CANONICAL_ATTRS[name], value]
      : null;
  }
  if (name === "fill" || name === "stroke") {
    return SAFE_SVG_COLOR_RE.test(value) ? [name, value] : null;
  }
  if (name === "stroke-linecap") {
    return value === "butt" || value === "round" || value === "square" ? [name, value] : null;
  }
  if (name === "stroke-linejoin") {
    return value === "miter" || value === "round" || value === "bevel" ? [name, value] : null;
  }
  if (name === "fill-rule" || name === "clip-rule") {
    return value === "nonzero" || value === "evenodd" ? [name, value] : null;
  }
  if (name === "d") {
    return SAFE_SVG_PATH_RE.test(value) ? ["d", value] : null;
  }
  if (name === "points") {
    return SAFE_SVG_POINTS_RE.test(value) ? ["points", value] : null;
  }
  if (name === "transform") {
    return SAFE_SVG_TRANSFORM_RE.test(value) ? ["transform", value] : null;
  }
  return null;
}

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function isAsciiAlpha(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/** Find matching closing tag `</tag...>` case-insensitively; returns index after `>` or input length. */
function skipRawElementContent(html: string, start: number, tagName: string): number {
  const lower = html.toLowerCase();
  const needle = `</${tagName}`;
  let pos = start;
  while (pos < lower.length) {
    const idx = lower.indexOf(needle, pos);
    if (idx === -1) return html.length;
    const afterName = idx + needle.length;
    const nextCh = lower[afterName];
    if (nextCh === undefined) return html.length;
    if (nextCh === ">" || nextCh === "/" || isWhitespace(nextCh)) {
      const closeGt = html.indexOf(">", afterName);
      return closeGt === -1 ? html.length : closeGt + 1;
    }
    pos = afterName;
  }
  return html.length;
}

/**
 * Parse and re-serialize client menu card HTML using a strict tag/attribute/CSS allowlist.
 * Returns `null` for non-string, empty, or oversized payloads.
 */
export function sanitizeClientPageHtml(html: unknown): string | null {
  if (typeof html !== "string" || html.length === 0 || html.length > MAX_CLIENT_PAGE_BYTES) {
    return null;
  }

  const input = html.replace(/\0/g, "");
  const out: string[] = [];
  const openStack: Array<{ tag: string; isSvg: boolean }> = [];
  let svgDepth = 0;
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      out.push(escapeHtmlText(decodeHtmlEntities(input.slice(i))));
      break;
    }
    if (lt > i) {
      out.push(escapeHtmlText(decodeHtmlEntities(input.slice(i, lt))));
    }

    const next = input[lt + 1];
    if (next === undefined) {
      out.push("&lt;");
      break;
    }

    // Comments `<!-- ... -->` and declarations `<!...>`
    if (next === "!") {
      if (input.startsWith("<!--", lt)) {
        const end = input.indexOf("-->", lt + 4);
        i = end === -1 ? input.length : end + 3;
      } else {
        const end = input.indexOf(">", lt + 2);
        i = end === -1 ? input.length : end + 1;
      }
      continue;
    }

    // Processing instructions `<?...?>`
    if (next === "?") {
      const end = input.indexOf(">", lt + 2);
      i = end === -1 ? input.length : end + 1;
      continue;
    }

    // End tag `</...>`
    if (next === "/") {
      let pos = lt + 2;
      const nameStart = pos;
      while (
        pos < input.length &&
        !isWhitespace(input[pos]) &&
        input[pos] !== ">" &&
        input[pos] !== "/"
      ) {
        pos += 1;
      }
      const tagName = input.slice(nameStart, pos).toLowerCase();
      const closeGt = input.indexOf(">", pos);
      i = closeGt === -1 ? input.length : closeGt + 1;

      if (!tagName) continue;
      let matchIdx = -1;
      for (let s = openStack.length - 1; s >= 0; s--) {
        if (openStack[s].tag === tagName) {
          matchIdx = s;
          break;
        }
      }
      if (matchIdx !== -1) {
        while (openStack.length > matchIdx) {
          const popped = openStack.pop()!;
          if (popped.tag === "svg") svgDepth -= 1;
          out.push(`</${popped.tag}>`);
        }
      }
      continue;
    }

    // Not a tag open (`<` followed by non-alpha such as `<<script>` or `< 5`)
    if (!isAsciiAlpha(next)) {
      out.push("&lt;");
      i = lt + 1;
      continue;
    }

    // Start tag `<tagName ...>`
    let pos = lt + 1;
    const nameStart = pos;
    while (
      pos < input.length &&
      !isWhitespace(input[pos]) &&
      input[pos] !== ">" &&
      input[pos] !== "/"
    ) {
      pos += 1;
    }
    const tagName = input.slice(nameStart, pos).toLowerCase();

    // Parse attributes up to `>` (respecting quoted values and `/` attribute separators)
    const attrs: Array<[string, string]> = [];
    let selfClosing = false;
    while (pos < input.length) {
      while (pos < input.length && (isWhitespace(input[pos]) || input[pos] === "/")) {
        if (input[pos] === "/" && input[pos + 1] === ">") {
          selfClosing = true;
        }
        pos += 1;
      }
      if (pos >= input.length) break;
      if (input[pos] === ">") {
        pos += 1;
        break;
      }

      // Attribute name
      const attrStart = pos;
      while (
        pos < input.length &&
        !isWhitespace(input[pos]) &&
        input[pos] !== "=" &&
        input[pos] !== ">" &&
        input[pos] !== "/"
      ) {
        pos += 1;
      }
      const attrName = input.slice(attrStart, pos);
      if (!attrName) {
        pos += 1;
        continue;
      }

      while (pos < input.length && isWhitespace(input[pos])) pos += 1;

      let attrValue = "";
      if (input[pos] === "=") {
        pos += 1;
        while (pos < input.length && isWhitespace(input[pos])) pos += 1;
        const quote = input[pos];
        if (quote === '"' || quote === "'") {
          pos += 1;
          const valStart = pos;
          const closeQuote = input.indexOf(quote, pos);
          if (closeQuote === -1) {
            attrValue = input.slice(valStart);
            pos = input.length;
          } else {
            attrValue = input.slice(valStart, closeQuote);
            pos = closeQuote + 1;
          }
        } else {
          const valStart = pos;
          while (pos < input.length && !isWhitespace(input[pos]) && input[pos] !== ">") {
            pos += 1;
          }
          attrValue = input.slice(valStart, pos);
        }
      }
      attrs.push([attrName, attrValue]);
    }
    i = pos;

    // Discard forbidden raw-content tags AND their contents completely
    if (DROP_CONTENT_TAGS.has(tagName)) {
      i = skipRawElementContent(input, i, tagName);
      continue;
    }

    const isSvgTag = ALLOWED_SVG_TAGS.has(tagName);
    const isHtmlTag = ALLOWED_HTML_TAGS.has(tagName);

    // Keep HTML and SVG namespaces strictly separated to prevent namespace-confusion mXSS:
    // inside `<svg>`, only static SVG child elements are allowed (no HTML tags, no nested `<svg>`).
    if (svgDepth > 0) {
      if (!isSvgTag || tagName === "svg") continue;
    } else {
      if (!isHtmlTag && tagName !== "svg") continue;
    }

    const isVoid = VOID_HTML_TAGS.has(tagName);
    const emitSelfClosing = isSvgTag && selfClosing;
    if (!isVoid && !emitSelfClosing && openStack.length >= MAX_NESTING_DEPTH) {
      continue;
    }

    const seenAttrs = new Set<string>();
    const serializedAttrs: string[] = [];
    for (const [rawAttrName, rawAttrVal] of attrs) {
      const sanitized = sanitizeAttribute(tagName, isSvgTag, rawAttrName, rawAttrVal);
      if (!sanitized) continue;
      const [canonName, safeVal] = sanitized;
      const dedupKey = canonName.toLowerCase();
      if (seenAttrs.has(dedupKey)) continue;
      seenAttrs.add(dedupKey);
      serializedAttrs.push(`${canonName}="${escapeHtmlAttr(safeVal)}"`);
    }

    const attrSuffix = serializedAttrs.length > 0 ? ` ${serializedAttrs.join(" ")}` : "";
    if (isVoid) {
      out.push(`<${tagName}${attrSuffix} />`);
    } else if (emitSelfClosing) {
      out.push(`<${tagName}${attrSuffix} />`);
    } else {
      out.push(`<${tagName}${attrSuffix}>`);
      openStack.push({ tag: tagName, isSvg: isSvgTag });
      if (tagName === "svg") svgDepth += 1;
    }
  }

  // Close any remaining open tags so client HTML can never break out of its wrapper.
  while (openStack.length > 0) {
    const popped = openStack.pop()!;
    out.push(`</${popped.tag}>`);
  }

  return out.join("");
}
