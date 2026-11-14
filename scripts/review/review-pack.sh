#!/usr/bin/env bash
set -euo pipefail

BASE_REF="${1:-origin/main}"
HEAD_REF="${2:-HEAD}"

if ! git rev-parse --verify "$BASE_REF" >/dev/null 2>&1; then
  echo "error: base ref '$BASE_REF' not found" >&2
  exit 1
fi

MERGE_BASE="$(git merge-base "$BASE_REF" "$HEAD_REF")"

echo "========================================================================"
echo "REVIEW PACK: $(git rev-parse --short "$HEAD_REF") vs $BASE_REF (base $MERGE_BASE)"
echo "========================================================================"

echo ""
echo "--- (1) git diff --stat ---"
git diff --stat "$MERGE_BASE" "$HEAD_REF"

echo ""
echo "--- (2) files grouped by risk class ---"
python3 - "$MERGE_BASE" "$HEAD_REF" <<'PY'
import fnmatch
import subprocess
import sys

base, head = sys.argv[1], sys.argv[2]
files = subprocess.check_output(
    ["git", "diff", "--name-only", base, head], text=True
).splitlines()

hot_patterns = [
    "drizzle/migrations/*",
    "drizzle/migrations/**/*",
    "drizzle/meta/*",
    "drizzle/meta/**/*",
    "supabase/seeds/*",
    "supabase/seeds/**/*",
    "supabase/functions/_shared/payments/core/contract.ts",
    "supabase/functions/_shared/payments/core/types.ts",
    ".github/*",
    ".github/**/*",
    "package.json",
    "bun.lock",
    "supabase/config.toml",
    "src/*",
    "src/**/*",
]

groups = {"hot": [], "production-facing": [], "tests": [], "docs": []}

def is_hot(path: str) -> bool:
    return any(fnmatch.fnmatch(path, pat) for pat in hot_patterns)

def is_test(path: str) -> bool:
    lower = path.lower()
    return (
        "__tests__/" in lower
        or ".test." in lower
        or ".spec." in lower
        or path.startswith("scripts/db-tests/")
    )

def is_doc(path: str) -> bool:
    return path.startswith("docs/") or path.endswith(".md")

for f in files:
    if is_hot(f):
        groups["hot"].append(f)
    elif is_test(f):
        groups["tests"].append(f)
    elif is_doc(f):
        groups["docs"].append(f)
    else:
        groups["production-facing"].append(f)

for key in ("hot", "production-facing", "tests", "docs"):
    items = groups[key]
    print(f"{key} ({len(items)}):")
    for item in items:
        print(f"  - {item}")
PY

echo ""
echo "--- (3) behaviour delta (exports, routes, env vars, DB calls) ---"
python3 - "$MERGE_BASE" "$HEAD_REF" <<'PY'
import re
import subprocess
import sys

base, head = sys.argv[1], sys.argv[2]
diff = subprocess.check_output(
    ["git", "diff", "-U0", "--no-color", base, head], text=True
)

current_file = None
new_line = 0
exports = []
env_vars = []
db_calls = []

def is_prod_code(path: str) -> bool:
    if not path:
        return False
    lower = path.lower()
    if "__tests__/" in lower or ".test." in lower or ".spec." in lower:
        return False
    if path.startswith("docs/") or path.endswith(".md") or path.startswith("scripts/review/"):
        return False
    return path.endswith((".ts", ".tsx", ".js", ".mjs", ".sql"))

export_re = re.compile(r"\bexport\s+(?:async\s+)?(?:function|const|class|interface|type)\s+([A-Za-z0-9_]+)")
sql_fn_re = re.compile(r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([A-Za-z0-9_.]+)", re.IGNORECASE)
serve_re = re.compile(r"Deno\.serve\s*\(")
env_re = re.compile(r"Deno\.env\.get\s*\(\s*['\"]([^'\"]+)['\"]")
db_re = re.compile(r"(?:\.from\s*\(\s*['\"]([^'\"]+)['\"]|\.rpc\s*\(\s*['\"]([^'\"]+)['\"])")

for line in diff.splitlines():
    if line.startswith("+++ b/"):
        current_file = line[6:]
        continue
    if line.startswith("+++ /dev/null"):
        current_file = None
        continue
    if line.startswith("@@ "):
        m = re.search(r"\+(\d+)", line)
        if m:
            new_line = int(m.group(1))
        continue
    if line.startswith("+") and not line.startswith("+++"):
        text = line[1:]
        if is_prod_code(current_file):
            if m := export_re.search(text):
                exports.append(f"{current_file}:{new_line}: export {m.group(1)}")
            if m := sql_fn_re.search(text):
                exports.append(f"{current_file}:{new_line}: SQL FUNCTION {m.group(1)}")
            if serve_re.search(text):
                exports.append(f"{current_file}:{new_line}: Deno.serve entrypoint")
            for m in env_re.finditer(text):
                env_vars.append(f"{current_file}:{new_line}: {m.group(1)}")
            for m in db_re.finditer(text):
                target = m.group(1) or m.group(2)
                kind = ".from" if m.group(1) else ".rpc"
                db_calls.append(f"{current_file}:{new_line}: {kind}('{target}')")
        new_line += 1

print(f"Exports / SQL functions / routes ({len(exports)}):")
for e in exports:
    print(f"  {e}")
print(f"Environment variables ({len(env_vars)}):")
for v in sorted(set(env_vars)):
    print(f"  {v}")
print(f"Database calls ({len(db_calls)}):")
for d in db_calls:
    print(f"  {d}")
PY

echo ""
echo "--- (4) forbidden-pattern greps over added lines ---"
python3 - "$MERGE_BASE" "$HEAD_REF" <<'PY'
import re
import subprocess
import sys

base, head = sys.argv[1], sys.argv[2]
diff = subprocess.check_output(
    ["git", "diff", "-U0", "--no-color", base, head], text=True
)

added = []
current_file = None
new_line = 0
for line in diff.splitlines():
    if line.startswith("+++ b/"):
        current_file = line[6:]
        continue
    if line.startswith("+++ /dev/null"):
        current_file = None
        continue
    if line.startswith("@@ "):
        m = re.search(r"\+(\d+)", line)
        if m:
            new_line = int(m.group(1))
        continue
    if line.startswith("+") and not line.startswith("+++"):
        if current_file and not current_file.startswith("scripts/review/"):
            added.append((current_file, new_line, line[1:]))
        new_line += 1

def is_test(path: str) -> bool:
    lower = path.lower()
    return "__tests__/" in lower or ".test." in lower or ".spec." in lower or path.startswith("scripts/db-tests/")

def is_doc(path: str) -> bool:
    return path.startswith("docs/") or path.endswith(".md")

checks = [
    (
        "fallback_numeric_default (`?? *[0-9]{2,}` outside tests)",
        lambda f, t: (not is_test(f)) and (not is_doc(f)) and bool(re.search(r"\?\?\s*[0-9]{2,}", t)),
    ),
    (
        "console.* with req/body/secret/apiKey/email",
        lambda f, t: (not is_test(f)) and (not is_doc(f)) and bool(re.search(r"console\.[a-zA-Z]+\s*\(.*\b(req|body|secret|apiKey|email)\b", t, re.I)),
    ),
    (
        "provider_key_literals (sk_live|sk_test|rk_|whsec_|pdl_|hsc_)",
        lambda f, t: (not is_doc(f)) and bool(re.search(r"(sk_(live|test)|rk_|whsec_|pdl_|hsc_)", t)),
    ),
    (
        "stripe imports outside supabase/functions/_shared/payments/stripe",
        lambda f, t: (not is_test(f)) and (not is_doc(f)) and (not f.startswith("supabase/functions/_shared/payments/stripe/")) and bool(re.search(r"""(?:import|from)\s+['"][^'"]*stripe[^'"]*['"]""", t)),
    ),
    (
        "Deno.env.get outside index.ts and config.ts",
        lambda f, t: (not is_test(f)) and (not is_doc(f)) and (not f.endswith("/index.ts")) and (not f.endswith("/config.ts")) and ("Deno.env.get" in t),
    ),
    (
        "fetch( outside client.ts and resolver.ts in payments code",
        lambda f, t: (not is_test(f)) and f.startswith("supabase/functions/") and (not f.endswith("/client.ts")) and (not f.endswith("/resolver.ts")) and bool(re.search(r"\bfetch\s*\(", t)),
    ),
    (
        "`as any` or `: any`",
        lambda f, t: (not is_doc(f)) and bool(re.search(r"(\bas\s+any\b|:\s*any\b)", t)),
    ),
    (
        "SQL SECURITY DEFINER (check SET search_path)",
        lambda f, t: f.endswith(".sql") and bool(re.search(r"SECURITY\s+DEFINER", t, re.I)) and not bool(re.search(r"SET\s+search_path\s*=", t, re.I)),
    ),
    (
        "SQL dynamic EXECUTE",
        lambda f, t: f.endswith(".sql") and bool(re.search(r"\bEXECUTE\b", t, re.I)) and not bool(re.search(r"^\s*(?:GRANT|REVOKE)\s+.*?\bEXECUTE\b", t, re.I)),
    ),
    (
        "SQL GRANT to PUBLIC or anon",
        lambda f, t: f.endswith(".sql") and bool(re.search(r"\bGRANT\b.*\b(PUBLIC|anon)\b", t, re.I)),
    ),
    (
        "SQL DROP / DELETE / TRUNCATE",
        lambda f, t: f.endswith(".sql") and (not is_test(f)) and bool(re.search(r"\b(DROP|DELETE|TRUNCATE)\b", t, re.I)),
    ),
    (
        "TODO / FIXME / HACK",
        lambda f, t: (not is_doc(f)) and bool(re.search(r"\b(TODO|FIXME|HACK)\b", t)),
    ),
]

for label, pred in checks:
    matches = [f"{f}:{ln}: {t}" for f, ln, t in added if pred(f, t)]
    print(f"[{label}] ({len(matches)} matches)")
    for m in matches:
        print(f"  {m}")
PY

echo ""
echo "--- (5) test inventory ---"
python3 - "$MERGE_BASE" "$HEAD_REF" <<'PY'
import re
import subprocess
import sys

base, head = sys.argv[1], sys.argv[2]
files = subprocess.check_output(
    ["git", "diff", "--name-only", base, head], text=True
).splitlines()

test_files = [
    f for f in files
    if "__tests__/" in f.lower() or ".test." in f.lower() or ".spec." in f.lower() or f.startswith("scripts/db-tests/")
]

deno_test_re = re.compile(r"""Deno\.test\s*\(\s*(?:\{\s*name:\s*)?['"`]([^'"`]+)['"`]""")
vitest_re = re.compile(r"""(?:it|test)\s*\(\s*['"`]([^'"`]+)['"`]""")
sql_pass_re = re.compile(r"""'PASS:\s*([^']+)'""")

total = 0
for tf in test_files:
    try:
        content = subprocess.check_output(["git", "show", f"{head}:{tf}"], text=True)
    except subprocess.CalledProcessError:
        continue
    names = []
    for line in content.splitlines():
        if m := deno_test_re.search(line):
            names.append(m.group(1))
        elif m := vitest_re.search(line):
            names.append(m.group(1))
        elif m := sql_pass_re.search(line):
            names.append(f"PASS: {m.group(1)}")
    total += len(names)
    print(f"{tf} ({len(names)}):")
    for n in names:
        print(f"  - {n}")
print(f"Total tests in changed test files: {total}")
PY

echo ""
echo "--- (8) eight frozen hashes ---"
HASH_CMD="shasum -a 256"
if ! command -v shasum >/dev/null 2>&1; then
  HASH_CMD="sha256sum"
fi
$HASH_CMD \
  drizzle/migrations/0035_payment_providers_probe.sql \
  drizzle/migrations/0036_payment_neutral_tables.sql \
  drizzle/migrations/0037_payment_safety_triggers.sql \
  drizzle/migrations/0038_payment_core_functions.sql \
  drizzle/migrations/0039_payment_operational_functions.sql \
  supabase/seeds/01_payment_foundation.sql \
  supabase/functions/_shared/payments/core/contract.ts \
  supabase/functions/_shared/payments/core/types.ts
