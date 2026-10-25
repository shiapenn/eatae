#!/usr/bin/env python3
"""PDF Benchmark — PDF assertions (plan §5.9.6).

Usage: python3 analyze.py <file.pdf> [--expect TEXT] [--expect-cjk]

Checks, printed as one JSON line:
  - size_bytes
  - pages (real page count via pypdf)
  - a4 (every page's MediaBox ≈ 595 x 842 pt)
  - fonts_embedded (every font has a FontFile/FontFile2/FontFile3 stream)
  - fonts_subsetted (font names carry an ABCDEF+ subset prefix)
  - text_chars (extractable text length via pdfminer; 0 = raster/broken)
  - expect_found / cjk_found when the flags are given

Dependencies (sandbox tooling, not project deps): pypdf, pdfminer.six.
"""

import json
import re
import sys

A4_W, A4_H = 595.28, 841.89


def font_stats(reader) -> tuple[bool, bool]:
    embedded_all = True
    subsetted_all = True
    seen_any = False
    for page in reader.pages:
        resources = page.get("/Resources")
        resources = resources.get_object() if resources else {}
        fonts = resources.get("/Font")
        fonts = fonts.get_object() if fonts else {}
        for ref in fonts.values():
            font = ref.get_object()
            base = str(font.get("/BaseFont", ""))
            seen_any = True
            # Type3 fonts (headless-shell Chromium) embed glyphs as vector
            # procedures in /CharProcs — embedded and subset by definition.
            if font.get("/Subtype") == "/Type3":
                if not font.get("/CharProcs"):
                    embedded_all = False
                    subsetted_all = False
                continue
            if not re.search(r"/[A-Z]{6}\+", "/" + base):
                subsetted_all = False
            descendant = font.get("/DescendantFonts")
            descriptors = []
            if descendant:
                for d in descendant:
                    fd = d.get_object().get("/FontDescriptor")
                    if fd:
                        descriptors.append(fd.get_object())
            else:
                fd = font.get("/FontDescriptor")
                if fd:
                    descriptors.append(fd.get_object())
            if not descriptors:
                # Base-14 fonts without a descriptor are not embedded.
                embedded_all = False
                continue
            for desc in descriptors:
                if not any(k in desc for k in ("/FontFile", "/FontFile2", "/FontFile3")):
                    embedded_all = False
    return (embedded_all and seen_any), (subsetted_all and seen_any)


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

    from pypdf import PdfReader

    reader = PdfReader(path)
    pages = len(reader.pages)
    a4 = all(
        abs(float(p.mediabox.width) - A4_W) < 2 and abs(float(p.mediabox.height) - A4_H) < 2
        for p in reader.pages
    )
    fonts_embedded, fonts_subsetted = font_stats(reader)

    text = ""
    try:
        from pdfminer.high_level import extract_text

        text = extract_text(path) or ""
    except Exception:
        # pdfminer is optional; pypdf extraction is the fallback. Some Skia
        # PDFs space-separate every glyph, so matching below normalizes
        # whitespace rather than requiring exact substrings.
        try:
            text = "\n".join((p.extract_text() or "") for p in reader.pages)
        except Exception:
            text = ""

    result = {
        "file": path,
        "size_bytes": len(raw),
        "pages": pages,
        "a4": a4,
        "fonts_embedded": fonts_embedded,
        "fonts_subsetted": fonts_subsetted,
        "text_chars": len(text),
        "isolation_image": "loaded" if "IMAGE-LOADED" in text else "failed" if "IMAGE-FAILED" in text else "unknown",
        "isolation_fetch": "loaded" if "FETCH-LOADED" in text else "failed" if "FETCH-FAILED" in text else "unknown",
    }
    if expect is not None:
        compact = re.sub(r"\s+", "", text)
        result["expect_found"] = expect in text or re.sub(r"\s+", "", expect) in compact
    if expect_cjk:
        result["cjk_found"] = bool(re.search(r"[\u4e00-\u9fff]", text))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
