"""Fixed values used across the backend: categories, scoring weights, messages."""

import re

# ---- Complaint categories (Feature 3) -------------------------------------
CATEGORIES = {
    "roads": {"label_en": "Roads and Potholes", "label_ms": "Jalan dan Lubang"},
    "rubbish": {"label_en": "Uncollected Rubbish", "label_ms": "Sampah Tidak Dikutip"},
    "streetlights": {"label_en": "Broken Streetlights", "label_ms": "Lampu Jalan Rosak"},
    "drains": {
        "label_en": "Blocked Drains and Flooding",
        "label_ms": "Longkang Tersumbat dan Banjir",
    },
    "other": {"label_en": "Other Community Issues", "label_ms": "Isu Komuniti Lain"},
}

# ---- Details we look for, in display order ---------------------------------
# weight = points for the completeness score (the description itself is 20).
DESCRIPTION_POINTS = 20
DETAILS = {
    "location": {
        "weight": 25,
        "importance": "high",
        "label_en": "Exact street name or location",
        "label_ms": "Nama jalan atau lokasi tepat",
        "question_en": "Can you provide the name of the affected street or area?",
        "question_ms": "Bolehkah anda nyatakan nama jalan atau kawasan yang terjejas?",
        "suggest_en": "Add the exact street name, taman or a nearby landmark so the authority can find the place easily.",
        "suggest_ms": "Nyatakan nama jalan, taman atau mercu tanda berhampiran yang tepat supaya pihak berkuasa dapat mengesan lokasi dengan mudah.",
    },
    "safety_risk": {
        "weight": 15,
        "importance": "high",
        "label_en": "Safety risks",
        "label_ms": "Risiko keselamatan",
        "question_en": "Does this cause any danger to people or vehicles? If so, what kind?",
        "question_ms": "Adakah ini menyebabkan bahaya kepada orang atau kenderaan? Jika ya, jenis bahaya apa?",
        "suggest_en": "Explain any danger to people or vehicles, for example a risk of accidents.",
        "suggest_ms": "Terangkan sebarang bahaya kepada orang ramai atau kenderaan, contohnya risiko kemalangan.",
    },
    "date": {
        "weight": 15,
        "importance": "medium",
        "label_en": "Date you first noticed the issue",
        "label_ms": "Tarikh anda mula perasan isu ini",
        "question_en": "When did you first notice this issue?",
        "question_ms": "Bilakah anda mula perasan isu ini?",
        "suggest_en": "Add the date you first noticed the problem.",
        "suggest_ms": "Nyatakan tarikh anda mula perasan masalah ini.",
    },
    "duration": {
        "weight": 15,
        "importance": "medium",
        "label_en": "How long the issue has existed",
        "label_ms": "Tempoh isu ini telah wujud",
        "question_en": "Approximately how long has this issue existed?",
        "question_ms": "Kira-kira berapa lama isu ini telah wujud?",
        "suggest_en": "State how long the problem has existed, for example \"about two weeks\".",
        "suggest_ms": "Nyatakan tempoh masalah ini telah wujud, contohnya \"kira-kira dua minggu\".",
    },
    "extent": {
        "weight": 10,
        "importance": "low",
        "label_en": "Extent or severity of the problem",
        "label_ms": "Tahap atau keterukan masalah",
        "question_en": "How big or widespread is the problem? (for example size or number of places affected)",
        "question_ms": "Sebesar atau seluas mana masalah ini? (contohnya saiz atau bilangan tempat terjejas)",
        "suggest_en": "Describe how big or widespread the problem is, for example its size or how many places are affected.",
        "suggest_ms": "Terangkan saiz atau keluasan masalah, contohnya ukurannya atau bilangan tempat yang terjejas.",
    },
}
DETAIL_KEYS = list(DETAILS.keys())

# ---- Input limits -----------------------------------------------------------
MAX_DESCRIPTION = 1500
MAX_LOCATION = 200
MAX_DATE = 40
MAX_ANSWER = 300
MAX_QUESTION = 300
MAX_ANSWERS = 6
MAX_BODY_BYTES = 20000

# ---- Image analysis (Feature 7) ----------------------------------------------
# The website shrinks photos to about 1280 px JPEG before sending (usually < 400 KB).
# Limits: Bedrock accepts up to 3.75 MB per image; Lambda requests up to 6 MB.
IMAGE_FORMATS = {"jpeg", "png", "webp"}
MAX_IMAGE_BYTES = 3_000_000        # decoded image
MAX_IMAGE_BODY_BYTES = 4_200_000   # whole JSON request (base64 adds about 33%)
MIN_IMAGE_BYTES = 100

# ---- Messages ---------------------------------------------------------------
EMERGENCY_EN = (
    "This looks urgent. Call 999 (or 112 from a mobile phone) now. "
    "This app does not contact anyone."
)
EMERGENCY_MS = (
    "Perkara ini nampak mendesak. Hubungi 999 (atau 112 dari telefon bimbit) sekarang. "
    "Aplikasi ini tidak menghubungi sesiapa."
)

OFF_TOPIC_EN = (
    "Please describe a genuine community issue, such as a damaged road, "
    "uncollected rubbish, a broken streetlight or a blocked drain."
)
OFF_TOPIC_MS = (
    "Sila huraikan isu komuniti yang sebenar, seperti jalan rosak, sampah tidak dikutip, "
    "lampu jalan rosak atau longkang tersumbat."
)

VERIFY_NOTE_EN = "Please verify with the relevant authority."
VERIFY_NOTE_MS = "Sila sahkan dengan pihak berkuasa yang berkaitan."


# ---- Backup emergency keyword check (in case the AI misses it) --------------
_EMERGENCY_PATTERNS = [
    r"fallen (power )?(wire|cable|line)s?",
    r"live wires?",
    r"exposed (wire|cable)s?",
    r"downed (power|electric)",
    r"gas leak",
    r"smell(s)? (of )?gas",
    r"wayar (elektrik )?(jatuh|terdedah|putus)",
    r"gas bocor",
    r"kebocoran gas",
    r"bau gas",
    r"collaps(e|ed|ing)",
    r"runtuh",
    r"roboh",
    r"injur(y|ed|ies)",
    r"cedera",
    r"terperangkap",
    r"\btrapped\b",
    r"flash flood",
    r"banjir kilat",
    r"banjir (teruk|besar)",
    r"(serious|severe) flood",
    r"kebakaran",
    r"\bon fire\b",
]
EMERGENCY_REGEX = re.compile("|".join(_EMERGENCY_PATTERNS), re.IGNORECASE)

# Answers that mean "I do not know" and must NOT count as information.
NON_ANSWERS = {
    "", "-", "--", "n/a", "na", "x", "unknown", "not sure", "dont know",
    "don't know", "no idea", "tidak tahu", "tak tahu", "tidak pasti", "tak pasti",
}
