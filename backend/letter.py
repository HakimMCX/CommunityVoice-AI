"""Builds the full formal complaint letter around the paragraphs written by the AI.

Letter layout (same order as a standard formal complaint letter):
  sender address -> date -> recipient address -> salutation -> subject line ->
  introduction -> issue -> impact -> request -> supporting information ->
  follow-up period -> contact -> closing -> signature

The fixed parts are written here in code, so the format is always complete and
correct. The AI only writes the subject topic and the four main paragraphs.
Everything in [square brackets] is for the user to fill in themselves; the app
never asks for or stores the user's name, address, phone number or email.
"""

import re
from datetime import datetime, timedelta, timezone

from bm_style import fix_bm

_MALAYSIA_TIME = timezone(timedelta(hours=8))

_MONTHS = {
    "en": ["January", "February", "March", "April", "May", "June", "July",
           "August", "September", "October", "November", "December"],
    "ms": ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai",
           "Ogos", "September", "Oktober", "November", "Disember"],
}

# Change the fixed wording here (for example the 14-day follow-up period).
TEXT = {
    "en": {
        "sender": [
            "[Your full name]",
            "[Your house address]",
            "[Postcode, city, state]",
            "[Your email address (optional)]",
        ],
        "recipient": [
            "[Name of officer (if known)]",
            "[Position]",
            "[Name of local council or department]",
            "[Office address]",
            "[Postcode, city, state]",
        ],
        "salutation": "Dear Sir/Madam,",
        "subject_prefix": "Complaint regarding ",
        "opening": None,
        "enclosure": (
            "If necessary, I am prepared to provide further information, including "
            "photographs of the location, to assist your inspection."
        ),
        "follow_up": (
            "I would be grateful if this matter could be given due attention and if I "
            "could be informed of the action taken within 14 days of the date of this letter."
        ),
        "contact": (
            "Should you require any further information, I can be contacted at "
            "[Your phone number] or [Your email address]."
        ),
        "closing": ["Thank you for your attention to this matter.", "Yours faithfully,"],
        "signature": ["(Signature)", "[Your full name]"],
        "numbered": False,
    },
    "ms": {
        "sender": [
            "[Nama penuh anda]",
            "[Alamat rumah anda]",
            "[Poskod, bandar, negeri]",
            "[Alamat e-mel anda (pilihan)]",
        ],
        "recipient": [
            "[Nama pegawai (jika diketahui)]",
            "[Jawatan]",
            "[Nama pihak berkuasa tempatan atau jabatan]",
            "[Alamat pejabat]",
            "[Poskod, bandar, negeri]",
        ],
        "salutation": "Tuan/Puan,",
        "subject_prefix": "Aduan mengenai ",
        "opening": "Dengan hormatnya, saya merujuk perkara di atas.",
        "enclosure": (
            "Sekiranya perlu, saya bersedia memberikan maklumat tambahan, termasuk gambar "
            "lokasi, bagi membantu pemeriksaan oleh pihak tuan/puan."
        ),
        "follow_up": (
            "Saya amat berharap perkara ini dapat diberikan perhatian yang sewajarnya dan "
            "saya dimaklumkan tentang tindakan yang diambil dalam tempoh 14 hari dari "
            "tarikh surat ini."
        ),
        "contact": (
            "Sekiranya pihak tuan/puan memerlukan sebarang maklumat lanjut, saya boleh "
            "dihubungi melalui [Nombor telefon anda] atau [Alamat e-mel anda]."
        ),
        "closing": ["Sekian, terima kasih.", "Yang benar,"],
        "signature": ["(Tandatangan)", "[Nama penuh anda]"],
        "numbered": True,  # Malaysian formal letters number paragraphs 2, 3, 4 ...
    },
}

PARAGRAPH_KEYS = ("introduction", "issue", "impact", "request")

# Blanks for details the user has not given yet (the AI is told to use exactly these).
PLACEHOLDERS = {
    "en": {
        "location": "[Street name / location]",
        "date": "[Date first noticed]",
        "duration": "[Duration of the problem]",
    },
    "ms": {
        "location": "[Nama jalan / lokasi]",
        "date": "[Tarikh mula dikesan]",
        "duration": "[Tempoh masalah]",
    },
}

# Safety net: if the AI forgot a blank, this sentence is added to the introduction,
# so the user can always see and fill in every missing detail.
_MISSING_SENTENCE = {
    "en": {
        "location": "The problem is located at [Street name / location].",
        "date": "I first noticed it on [Date first noticed].",
        "duration": "It has existed for approximately [Duration of the problem].",
    },
    "ms": {
        "location": "Masalah ini terletak di [Nama jalan / lokasi].",
        "date": "Saya mula perasan masalah ini pada [Tarikh mula dikesan].",
        "duration": "Masalah ini telah wujud selama kira-kira [Tempoh masalah].",
    },
}

_PREFIX = re.compile(
    r"^\s*(?:aduan(?:\s+(?:mengenai|tentang|berkenaan))?|complaint(?:\s+(?:regarding|about|on))?)"
    r"\s*[:\-\u2013]?\s*",
    re.IGNORECASE,
)
_NUMBERING = re.compile(r"^\s*\d+\s*[.)]\s*")
_PLACEHOLDER_SPLIT = re.compile(r"(\[[^\]]*\])")


def letter_date(lang: str) -> str:
    """Today's date in Malaysia, written out, e.g. '5 December 2026' / '5 Disember 2026'."""
    now = datetime.now(_MALAYSIA_TIME)
    return f"{now.day} {_MONTHS[lang][now.month - 1]} {now.year}"


def _clean_paragraph(text: str) -> str:
    """One clean paragraph: single spaces, no leading numbering such as '2.'."""
    return _NUMBERING.sub("", re.sub(r"\s+", " ", text or "").strip())


def _clean_topic(text: str) -> str:
    """Remove a repeated 'Aduan:' / 'Complaint:' prefix and a final full stop."""
    topic = _PREFIX.sub("", _clean_paragraph(text)).rstrip(" .")
    # "A large pothole ..." -> "a large pothole ..." (it follows "Complaint regarding").
    # Only an ordinary capitalised first word is changed; acronyms such as "PBT" are kept.
    first_word = topic.split(" ", 1)[0]
    if first_word[:1].isupper() and (len(first_word) == 1 or first_word[1:].islower()):
        topic = topic[0].lower() + topic[1:]
    return topic


def _upper_keep_placeholders(text: str) -> str:
    """Upper-case the subject line, but keep [placeholders] readable."""
    return "".join(
        part if part.startswith("[") else part.upper()
        for part in _PLACEHOLDER_SPLIT.split(text)
    )


def _to_text(letter: dict) -> str:
    """The whole letter as plain text (used for Copy and Email)."""
    blocks = [
        "\n".join(letter["sender"]),
        letter["date"],
        "\n".join(letter["recipient"]),
        letter["salutation"],
        letter["subject_line"],
        *letter["paragraphs"],
        letter["closing"][0],
        letter["closing"][1] + "\n\n\n" + "\n".join(letter["signature"]),
    ]
    return "\n\n".join(blocks)


def build_letter(lang: str, ai_report: dict, fallback_topic: str, missing_keys=()) -> dict:
    """Returns {"subject": short title, "body": plain text, "letter": structured parts}.

    missing_keys: details still unknown ("location", "date", "duration"). Each one is
    guaranteed to appear as a [blank] in the letter.
    """
    text = TEXT[lang]
    fix = fix_bm if lang == "ms" else (lambda value: value)

    topic = fix(_clean_topic(ai_report["subject_topic"])) or fallback_topic
    subject = text["subject_prefix"] + topic

    paragraphs = [fix(_clean_paragraph(ai_report[key])) for key in PARAGRAPH_KEYS]

    written = " ".join(paragraphs)
    for key in ("location", "date", "duration"):
        if key in missing_keys and PLACEHOLDERS[lang][key] not in written:
            paragraphs[0] = f"{paragraphs[0]} {_MISSING_SENTENCE[lang][key]}"

    paragraphs += [text["enclosure"], text["follow_up"], text["contact"]]
    if text["numbered"]:
        paragraphs = [f"{number}. {p}" for number, p in enumerate(paragraphs, start=2)]
        paragraphs.insert(0, text["opening"])

    letter = {
        "sender": list(text["sender"]),
        "date": letter_date(lang),
        "recipient": list(text["recipient"]),
        "salutation": text["salutation"],
        "subject_line": _upper_keep_placeholders(subject),
        "paragraphs": paragraphs,
        "closing": list(text["closing"]),
        "signature": list(text["signature"]),
    }
    return {"subject": subject, "body": _to_text(letter), "letter": letter}
