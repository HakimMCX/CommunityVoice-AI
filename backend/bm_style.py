"""Bahasa Melayu (BM) quality helpers.

1. BM_STYLE_RULES: extra instructions added to the AI prompts.
2. fix_bm(): replaces known wrong words in AI-written BM text
   (Indonesian forms and non-words seen in testing) with standard
   Bahasa Melayu. Add new pairs to _REPLACEMENTS when you spot them.
"""

import re

BM_STYLE_RULES = """\
BAHASA MELAYU STYLE RULES (very important)
- Write standard Bahasa Melayu as used in Malaysia (Dewan Bahasa dan Pustaka spelling). Do NOT use Indonesian words or spelling.
- Write the Bahasa Melayu text naturally from the facts. Do not translate the English word by word.
- Use only real, common Bahasa Melayu words. If unsure of a word, use a simpler common word.
- Preferred terms: accident = kemalangan; motorcyclist = penunggang motosikal; driver = pemandu; road users = pengguna jalan raya; vehicle = kenderaan; pothole = lubang jalan; streetlight = lampu jalan; drain = longkang; rubbish = sampah; flood = banjir; authority = pihak berkuasa; inspect = memeriksa; repair = membaiki; government = kerajaan; please state = sila nyatakan; please include = sila sertakan; if possible = jika boleh; to notice = perasan / mula menyedari; to locate = mengesan.
- Never use: kecelakaan, pengendara, kendaraan, jalanan, trotoar, pemerintah, Ikalankan, melokalisasikan, keparahan, menyebutkan, memperburuk.
- Do not start a sentence or a title with "Adalah"."""

# (wrong word, correct word). Matched as whole words, case-insensitive.
_REPLACEMENTS = [
    ("kecelakaan", "kemalangan"),
    ("pengendara motosikal", "penunggang motosikal"),
    ("pengendara motor", "penunggang motosikal"),
    ("para pengendara", "pengguna jalan raya"),
    ("pengendara", "pengguna jalan raya"),
    ("kendaraan", "kenderaan"),
    ("lampu jalanan", "lampu jalan"),
    ("jalanan", "jalan"),
    ("trotoar", "kaki lima"),
    ("pemerintah", "kerajaan"),
    ("ikalankan", "sertakan"),
    ("keparahan", "tahap keterukan"),
    ("menyebutkan", "menyebut"),
    ("memperburuk", "memburukkan"),
    ("memperburukkan", "memburukkan"),
    ("tidak diubahkan", "tidak berubah"),
    ("melokalisasikannya", "mengesannya"),
    ("melokalisikannya", "mengesannya"),
    ("melokalisasikan", "mengesan"),
    ("melokalisikan", "mengesan"),
]

_PATTERNS = [
    (re.compile(r"\b" + re.escape(wrong) + r"\b", re.IGNORECASE), right)
    for wrong, right in _REPLACEMENTS
]


def _keep_case(match_text: str, replacement: str) -> str:
    """Keep a capital first letter if the original word had one."""
    if match_text[:1].isupper():
        return replacement[:1].upper() + replacement[1:]
    return replacement


def fix_bm(text: str) -> str:
    """Replace known wrong words in Bahasa Melayu text."""
    if not text:
        return text
    for pattern, right in _PATTERNS:
        text = pattern.sub(lambda m, r=right: _keep_case(m.group(0), r), text)
    return text
