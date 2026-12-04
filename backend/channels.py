"""Generic reporting channel TYPES (Feature 10).

Important: these are types of organisations to look for, never real names,
phone numbers, emails or websites. The user must verify who is responsible.
"""

_PBT = {
    "id": "local_council",
    "name_en": "Local council (PBT)",
    "name_ms": "Pihak Berkuasa Tempatan (PBT)",
}

_CHANNELS = {
    "roads": [
        {
            **_PBT,
            "reason_en": "Local councils often look after roads within their area.",
            "reason_ms": "PBT sering menjaga jalan dalam kawasan pentadbirannya.",
        },
        {
            "id": "public_works",
            "name_en": "Public works or road authority",
            "name_ms": "Jabatan kerja raya atau pihak berkuasa jalan",
            "reason_en": "Some roads (for example state or federal roads) belong to a different road authority.",
            "reason_ms": "Sesetengah jalan (contohnya jalan negeri atau persekutuan) dijaga oleh pihak berkuasa jalan yang lain.",
        },
    ],
    "rubbish": [
        {
            **_PBT,
            "reason_en": "Local councils often oversee rubbish collection in their area.",
            "reason_ms": "PBT sering menyelia pengutipan sampah dalam kawasan pentadbirannya.",
        },
        {
            "id": "solid_waste",
            "name_en": "Solid waste management service provider",
            "name_ms": "Pengendali perkhidmatan pengurusan sisa pepejal",
            "reason_en": "A contracted waste service provider may handle collection in your area.",
            "reason_ms": "Pengendali sisa yang dikontrak mungkin mengendalikan pengutipan di kawasan anda.",
        },
    ],
    "streetlights": [
        {
            **_PBT,
            "reason_en": "Local councils often manage streetlights on local roads.",
            "reason_ms": "PBT sering mengurus lampu jalan di jalan tempatan.",
        },
        {
            "id": "utility_provider",
            "name_en": "Electricity or utility provider",
            "name_ms": "Pembekal elektrik atau utiliti",
            "reason_en": "A utility provider may be responsible for the power supply to streetlights.",
            "reason_ms": "Pembekal utiliti mungkin bertanggungjawab ke atas bekalan kuasa lampu jalan.",
        },
    ],
    "drains": [
        {
            **_PBT,
            "reason_en": "Local councils often maintain public drains in their area.",
            "reason_ms": "PBT sering menyelenggara longkang awam dalam kawasan pentadbirannya.",
        },
        {
            "id": "drainage_authority",
            "name_en": "Drainage or water management authority",
            "name_ms": "Pihak berkuasa saliran atau pengurusan air",
            "reason_en": "Larger drains, rivers and flood control may belong to a different authority.",
            "reason_ms": "Longkang besar, sungai dan kawalan banjir mungkin dijaga oleh pihak berkuasa lain.",
        },
    ],
    "other": [
        {
            **_PBT,
            "reason_en": "A local council is often a good first place to ask who is responsible.",
            "reason_ms": "PBT sering menjadi tempat pertama yang baik untuk bertanya siapa yang bertanggungjawab.",
        },
        {
            "id": "relevant_agency",
            "name_en": "The relevant public agency or service provider",
            "name_ms": "Agensi awam atau pembekal perkhidmatan yang berkaitan",
            "reason_en": "Depending on the issue, a different agency may be responsible.",
            "reason_ms": "Bergantung pada isu, agensi lain mungkin bertanggungjawab.",
        },
    ],
}


def get_channels(category_id: str) -> list:
    """Return a copy of the generic channels for a category."""
    return [dict(c) for c in _CHANNELS.get(category_id, _CHANNELS["other"])]
