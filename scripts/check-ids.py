"""Checks that every element id used in builder.js exists in builder.html.

Run:  python scripts/check-ids.py
"""
import re
import sys

js = open("frontend/js/builder.js", encoding="utf-8").read()
html = open("frontend/builder.html", encoding="utf-8").read()

used = set(re.findall(r'\$\("([\w-]+)"\)', js))
present = set(re.findall(r'\bid="([\w-]+)"', html))
missing = sorted(used - present)
for name in missing:
    print("MISSING id:", name)
print(f"Checked {len(used)} ids. Missing: {len(missing)}")
sys.exit(1 if missing else 0)
