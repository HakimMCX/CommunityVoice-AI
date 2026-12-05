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

from letter import build_letter  # noqa: E402

sample_ms = {
    "subject_topic": "Aduan: Lubang besar yang membahayakan penunggang motosikal di [Nama jalan / lokasi].",
    "introduction": "Saya ingin melaporkan sebuah lubang besar di jalan hadapan rumah saya di [Nama jalan / lokasi].",
    "issue": "2. Lubang tersebut besar dan telah wujud sejak sekian lama.",
    "impact": "Lubang ini membahayakan pengendara motosikal dan boleh menyebabkan kecelakaan.",
    "request": "Saya memohon pihak tuan/puan memeriksa lokasi tersebut dan membaiki lubang itu dengan segera.",
}
sample_en = {
    "subject_topic": "Complaint: A large pothole endangering motorcyclists at [Street name / location]",
    "introduction": "I am writing to report a large pothole on the road in front of my house at [Street name / location].",
    "issue": "The pothole is large and has existed for a long time.",
    "impact": "It is dangerous for motorcyclists and may cause accidents.",
    "request": "I respectfully request your office to inspect the location and repair the pothole as soon as possible.",
}
ms_letter = build_letter("ms", sample_ms, "jalan dan lubang")
en_letter = build_letter("en", sample_en, "roads and potholes")
print("\n----- BM letter -----\n" + ms_letter["body"])
print("\n----- EN letter -----\n" + en_letter["body"])
print("\nBM subject:", ms_letter["subject"])
print("EN subject:", en_letter["subject"])
checks = [
    ("BM subject prefix removed once", ms_letter["subject"].startswith("Aduan mengenai lubang besar")),
    ("EN subject prefix removed once", en_letter["subject"].startswith("Complaint regarding a large pothole")),
    ("BM numbering not doubled", "2. 2." not in ms_letter["body"]),
    ("BM word fixer ran", "kemalangan" in ms_letter["body"] and "pengendara" not in ms_letter["body"]),
    ("Subject line upper-case, placeholder kept", "ADUAN MENGENAI LUBANG BESAR" in ms_letter["body"] and "[Nama jalan / lokasi]" in ms_letter["letter"]["subject_line"]),
    ("BM has 8 numbered paragraphs", ms_letter["body"].count("\n8. ") == 1),
]

# Safety net: the AI forgot the date and duration blanks -> code must add them.
net_ms = build_letter("ms", sample_ms, "jalan dan lubang", ["location", "date", "duration"])
net_en = build_letter("en", sample_en, "roads and potholes", ["location", "date", "duration"])
checks += [
    ("Safety net adds BM date + duration blanks",
     "[Tarikh mula dikesan]" in net_ms["body"] and "[Tempoh masalah]" in net_ms["body"]),
    ("Safety net adds EN date + duration blanks",
     "[Date first noticed]" in net_en["body"] and "[Duration of the problem]" in net_en["body"]),
    ("Safety net does not repeat the location blank",
     net_en["body"].count("[Street name / location]") == 2),  # subject line + introduction
]
for name, ok in checks:
    if not ok:
        failed += 1
    print(("OK   " if ok else "FAIL ") + name)

print(f"\nPrompts loaded: analyze {len(prompts.ANALYZE_SYSTEM)} chars, generate {len(prompts.GENERATE_SYSTEM)} chars")
print(f"Failures: {failed}")
sys.exit(1 if failed else 0)
