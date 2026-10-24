#!/usr/bin/env python3
"""PDF Benchmark — PDF assertions (plan §5.9.6).

Usage: python3 analyze.py <file.pdf> [--expect TEXT] [--expect-cjk]

Checks, printed as one JSON line:
  - size_bytes
  - pages (count of /Type /Page objects)
  - a4 (MediaBox ≈ 595 x 842 pt)
  - fonts_embedded (/FontFile, /FontFile2 or /FontFile3 present)
  - fonts_subsetted (font names carry an ABCDEF+ subset prefix)
  - text_chars (extractable text length via markitdown; 0 = raster/broken)
  - expect_found / cjk_found when the flags are given
"""

import json
import re
import sys

def main() -> None:
    path = sys.argv[1]
    expect = None
    expect_cjk = False
    args = sys.argv[2:]
    for i, a in enumerate(args):
        if a == "--expect" and i + 1 < len(args):
            expect = args[i + 1]
        if a == "--expect-cjk":
            expect_cjk = True

    with open(path, "rb") as fh:
        raw = fh.read()

    pages = len(re.findall(rb"/Type\s*/Page[^s/]", raw))
    a4 = bool(re.search(rb"MediaBox\s*\[\s*0[.\d]*\s+0[.\d]*\s+59[45][.\d]*\s+84[12][.\d]*\s*\]", raw))
    fonts_embedded = bool(re.search(rb"/FontFile[23]?\b", raw))
    fonts_subsetted = bool(re.search(rb"/[A-Z]{6}\+", raw))

    text = ""
    try:
        from markitdown import MarkItDown
        text = MarkItDown().convert(path).text_content or ""
    except Exception as exc:  # noqa: BLE001 - report, don't crash the harness
        text = ""

    result = {
        "file": path,
        "size_bytes": len(raw),
        "pages": pages,
        "a4": a4,
        "fonts_embedded": fonts_embedded,
        "fonts_subsetted": fonts_subsetted,
        "text_chars": len(text),
    }
    if expect is not None:
        result["expect_found"] = expect in text
    if expect_cjk:
        result["cjk_found"] = bool(re.search(r"[\u4e00-\u9fff]", text))
    print(json.dumps(result, ensure_ascii=False))

if __name__ == "__main__":
    main()
