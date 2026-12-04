"""Checks that every text key used by the website exists in BOTH the English and BM dictionaries.

Run:  python scripts/check-i18n.py
"""
import glob
import re
import sys

source = open("frontend/js/i18n.js", encoding="utf-8").read()
en_part, ms_part = source.split("ms: {", 1)
en_keys = set(re.findall(r'^\s*"([\w.]+)":', en_part, re.M))
ms_keys = set(re.findall(r'^\s*"([\w.]+)":', ms_part, re.M))

used = set()
for path in glob.glob("frontend/*.html"):
    used |= set(re.findall(r'data-i18n(?:-placeholder|-aria-label)?="([\w.]+)"', open(path, encoding="utf-8").read()))
    used |= set(re.findall(r'data-title-key="([\w.]+)"', open(path, encoding="utf-8").read()))
builder = open("frontend/js/builder.js", encoding="utf-8").read() + open("frontend/js/api.js", encoding="utf-8").read()
used |= set(re.findall(r'\bt\("([\w.]+)"', builder))
used |= set(re.findall(r'localError\("([\w.]+)"', builder))
used |= set(re.findall(r'"(err\.\w+)"', builder))
used |= set(re.findall(r'tIn\(\w+, "([\w.]+)"', builder))
used |= {f"ex.{e}.{part}" for e in ["rubbish", "roads", "streetlights"] for part in ["desc", "location"]}
# Keys built at run time
used |= {f"cat.{c}" for c in ["unsure", "roads", "rubbish", "streetlights", "drains", "other"]}
used |= {f"status.{s}" for s in ["needs_info", "almost", "ready"]}
used |= {f"importance.{i}" for i in ["high", "medium", "low"]}

# Ignore prefixes such as "status." that are completed at run time (checked above).
used = {k for k in used if not k.endswith(".")}

problems = 0
for key in sorted(used):
    missing = [lang for lang, keys in (("en", en_keys), ("ms", ms_keys)) if key not in keys]
    if missing:
        problems += 1
        print(f"MISSING {key}: {', '.join(missing)}")
for key in sorted(en_keys ^ ms_keys):
    problems += 1
    print(f"ONLY IN ONE LANGUAGE: {key}")
print(f"Checked {len(used)} keys. Problems: {problems}")
sys.exit(1 if problems else 0)
