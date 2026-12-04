"""Local check of the BM word fixer and prompt loading (no AWS needed).

Run:  python scripts/check-bm.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from bm_style import fix_bm  # noqa: E402
import prompts  # noqa: E402  (fails here if a prompt has a formatting error)
import scoring  # noqa: E402

cases = [
    ("Ikalankan tarikh apabila anda mula menyedari lubang tersebut.",
     "Sertakan tarikh apabila anda mula menyedari lubang tersebut."),
    ("pengendara motosikal mungkin terdedah kepada kecelakaan.",
     "penunggang motosikal mungkin terdedah kepada kemalangan."),
    ("membantu pihak berkuasa melokalisikannya dengan cepat.",
     "membantu pihak berkuasa mengesannya dengan cepat."),
    ("Lampu jalanan rosak dan kendaraan sukar melihat.",
     "Lampu jalan rosak dan kenderaan sukar melihat."),
    ("Kecelakaan boleh berlaku.", "Kemalangan boleh berlaku."),
    ("Jalan Mawar, Taman Seri Murni", "Jalan Mawar, Taman Seri Murni"),  # must not change
]

failed = 0
for text, expected in cases:
    result = fix_bm(text)
    status = "OK  " if result == expected else "FAIL"
    if result != expected:
        failed += 1
    print(f"{status} {result}")

missing = {"location": False, "date": False, "duration": False, "safety_risk": True, "extent": True}
print("\nSuggestions for the pothole example:")
for s in scoring.build_suggestions(missing):
    print(" -", s["ms"])

print(f"\nPrompts loaded: analyze {len(prompts.ANALYZE_SYSTEM)} chars, generate {len(prompts.GENERATE_SYSTEM)} chars")
print(f"Failures: {failed}")
sys.exit(1 if failed else 0)
