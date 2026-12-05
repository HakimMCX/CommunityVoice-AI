"""Prints the generated letters from a saved test-api.ps1 output file, so they are easy to read.

Run:  python scripts/show-letters.py <test-output-file>
"""
import json
import sys

text = open(sys.argv[1], encoding="utf-8", errors="replace").read()
for block in text.split("=== ")[1:]:
    title, _, rest = block.partition("===")
    start = rest.find("{")
    if start == -1:
        continue
    try:
        data, _ = json.JSONDecoder().raw_decode(rest[start:])
    except ValueError:
        continue
    if "report_en" not in data:
        continue
    print("#" * 80)
    print(title.strip())
    print(f"score {data['completeness_score']}%  status {data['readiness_status']}")
    for lang in ("report_ms", "report_en"):
        print("-" * 80)
        print("SUBJECT:", data[lang]["subject"])
        print(data[lang]["body"])
    print("-" * 80)
    print("SUGGESTIONS:", json.dumps(data["improvement_suggestions"], ensure_ascii=False))
