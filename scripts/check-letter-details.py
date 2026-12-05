"""Tests the browser-side "Letter details" logic in builder.js with a small JavaScript engine.

Needs:  python -m pip install --user quickjs
Run:    python scripts/check-letter-details.py
"""
import json
import re
import sys

import quickjs

src = open("frontend/js/builder.js", encoding="utf-8").read()
start = src.index("  var letterDetails = {};")
end = src.index("  function onLetterDetailsInput")
logic = src[start:end]

ctx = quickjs.Context()
ctx.eval(logic + "\nfunction setDetails(d) { letterDetails = d; }")

letter = {
    "sender": ["[Your full name]", "[Your house address]", "[Postcode, city, state]", "[Your email address (optional)]"],
    "date": "5 December 2026",
    "recipient": ["[Name of officer (if known)]", "[Position]", "[Name of local council or department]",
                  "[Office address]", "[Postcode, city, state]"],
    "salutation": "Dear Sir/Madam,",
    "subject_line": "COMPLAINT REGARDING A POTHOLE",
    "paragraphs": ["I am writing to report a pothole.",
                   "Should you require any further information, I can be contacted at [Your phone number] or [Your email address]."],
    "closing": ["Thank you for your attention to this matter.", "Yours faithfully,"],
    "signature": ["(Signature)", "[Your full name]"],
}
report = {"subject": "Complaint regarding a pothole", "body": "original body", "letter": letter}


def run(details):
    ctx.eval(f"setDetails({json.dumps(details)})")
    return json.loads(ctx.eval(f"JSON.stringify(personalize({json.dumps(report)}, 'en'))"))


failed = 0


def check(name, ok):
    global failed
    failed += 0 if ok else 1
    print(("OK   " if ok else "FAIL ") + name)


empty = run({})
check("No details: report unchanged", empty["body"] == "original body")

full = run({"name": "Ali Bin Abu", "address": "12 Jalan Mawar", "city": "43000 Kajang, Selangor",
            "email": "ali@example.com", "office": "Majlis Perbandaran Contoh", "position": "Yang Dipertua",
            "officeAddress": "Jalan Pejabat 1", "officeCity": "43000 Kajang, Selangor"})
body = full["body"]
check("Name in sender and signature", body.startswith("Ali Bin Abu\n") and body.rstrip().endswith("Ali Bin Abu"))
check("Email in sender line", "ali@example.com" in full["letter"]["sender"])
check("Email replaces contact blank", "[Your email address]" not in body and "[Your phone number] or ali@example.com" in body)
check("Officer line dropped when unknown", "[Name of officer (if known)]" not in body)
check("Recipient filled", "Majlis Perbandaran Contoh" in body and "Yang Dipertua" in body)
check("Phone blank kept", "[Your phone number]" in body)
check("Date and subject kept", "5 December 2026" in body and "COMPLAINT REGARDING A POTHOLE" in body)

part = run({"name": "Ali"})
check("Optional email line dropped once name given", "[Your email address (optional)]" not in part["body"])
check("Unfilled address blank kept", "[Your house address]" in part["body"])
check("Recipient untouched when not filled", "[Name of officer (if known)]" in part["body"])

ctx.eval("setDetails({})")
cleaned = ctx.eval("cleanDetail('  [Ali]\\n bin   Abu ')")
check("Brackets and line breaks removed from typed text", cleaned == "Ali bin Abu")

print(f"Failures: {failed}")
sys.exit(1 if failed else 0)
