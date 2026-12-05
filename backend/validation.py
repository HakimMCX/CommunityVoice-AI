"""Input checks (what the website sends) and output checks (what the AI returns)."""

import base64
import binascii
import re

from constants import (
    CATEGORIES,
    DETAIL_KEYS,
    IMAGE_FORMATS,
    MAX_IMAGE_BYTES,
    MIN_IMAGE_BYTES,
    MAX_ANSWER,
    MAX_ANSWERS,
    MAX_DATE,
    MAX_DESCRIPTION,
    MAX_LOCATION,
    MAX_QUESTION,
)

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_ANGLE_BRACKETS = re.compile(r"[<>]")


class RequestError(Exception):
    """The website sent something we cannot accept."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class SchemaError(Exception):
    """The AI answer did not match the expected structure."""


def clean_text(value, max_len: int) -> str:
    """Trim, remove control characters and angle brackets.

    Angle brackets are removed so user text cannot close our <user_...> tags
    and pretend to be instructions (prompt-injection protection).
    """
    if value is None:
        return ""
    if not isinstance(value, str):
        raise RequestError("invalid_input")
    text = _CONTROL_CHARS.sub("", value)
    text = _ANGLE_BRACKETS.sub(" ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) > max_len:
        raise RequestError("input_too_long")
    return text


# ---------------------------------------------------------------------------
# Requests from the website
# ---------------------------------------------------------------------------
def _description(body: dict) -> str:
    description = clean_text(body.get("description"), MAX_DESCRIPTION)
    if not description:
        raise RequestError("description_required")
    return description


def validate_analyze_request(body: dict) -> dict:
    hint = body.get("category_hint")
    if hint in (None, ""):
        hint = ""
    elif hint not in CATEGORIES:
        raise RequestError("invalid_input")
    return {
        "description": _description(body),
        "category_hint": hint,
        "location": clean_text(body.get("location"), MAX_LOCATION),
        "date_noticed": clean_text(body.get("date_noticed"), MAX_DATE),
    }


def validate_generate_request(body: dict) -> dict:
    category_id = body.get("category_id")
    if category_id not in CATEGORIES:
        raise RequestError("invalid_input")

    raw_answers = body.get("answers") or []
    if not isinstance(raw_answers, list) or len(raw_answers) > MAX_ANSWERS:
        raise RequestError("invalid_input")

    answers = []
    for item in raw_answers:
        if not isinstance(item, dict):
            raise RequestError("invalid_input")
        key = item.get("key")
        if key not in DETAIL_KEYS:
            raise RequestError("invalid_input")
        answers.append(
            {
                "key": key,
                "question": clean_text(item.get("question"), MAX_QUESTION),
                "answer": clean_text(item.get("answer"), MAX_ANSWER),
            }
        )

    return {
        "description": _description(body),
        "category_id": category_id,
        "location": clean_text(body.get("location"), MAX_LOCATION),
        "date_noticed": clean_text(body.get("date_noticed"), MAX_DATE),
        "answers": answers,
    }


# ---------------------------------------------------------------------------
# AI answers
# ---------------------------------------------------------------------------
def _require_bool_dict(value, name: str) -> dict:
    if not isinstance(value, dict):
        raise SchemaError(f"{name} must be an object")
    return {key: value.get(key) is True for key in DETAIL_KEYS}


def _text(value, name: str, max_len: int) -> str:
    if not isinstance(value, str) or not value.strip():
        raise SchemaError(f"{name} must be a non-empty string")
    return value.strip()[:max_len]


def validate_ai_analyze(data) -> dict:
    if not isinstance(data, dict):
        raise SchemaError("answer must be an object")

    if data.get("is_off_topic") is True:
        return {"is_off_topic": True}

    category_id = data.get("category_id")
    if category_id not in CATEGORIES:
        raise SchemaError("category_id is not valid")

    questions = []
    raw_questions = data.get("follow_up_questions")
    if isinstance(raw_questions, list):
        for q in raw_questions[:6]:
            if (
                isinstance(q, dict)
                and q.get("key") in DETAIL_KEYS
                and isinstance(q.get("question_en"), str)
                and isinstance(q.get("question_ms"), str)
                and q["question_en"].strip()
                and q["question_ms"].strip()
            ):
                questions.append(
                    {
                        "key": q["key"],
                        "question_en": q["question_en"].strip()[:MAX_QUESTION],
                        "question_ms": q["question_ms"].strip()[:MAX_QUESTION],
                    }
                )

    return {
        "is_off_topic": False,
        "is_emergency": data.get("is_emergency") is True,
        "category_id": category_id,
        "details_present": _require_bool_dict(data.get("details_present"), "details_present"),
        "follow_up_questions": questions,
    }


_LETTER_PARAGRAPHS = ("introduction", "issue", "impact", "request")


def _report(value, name: str) -> dict:
    """The AI writes the subject topic and four paragraphs. letter.py builds the rest."""
    if not isinstance(value, dict):
        raise SchemaError(f"{name} must be an object")
    report = {"subject_topic": _text(value.get("subject_topic"), f"{name}.subject_topic", 200)}
    for key in _LETTER_PARAGRAPHS:
        report[key] = _text(value.get(key), f"{name}.{key}", 1500)
    return report


def validate_ai_generate(data) -> dict:
    if not isinstance(data, dict):
        raise SchemaError("answer must be an object")

    if data.get("is_off_topic") is True:
        return {"is_off_topic": True}

    suggestions = []
    raw = data.get("improvement_suggestions")
    if isinstance(raw, list):
        for item in raw[:5]:
            if (
                isinstance(item, dict)
                and isinstance(item.get("en"), str)
                and isinstance(item.get("ms"), str)
                and item["en"].strip()
                and item["ms"].strip()
            ):
                suggestions.append({"en": item["en"].strip()[:300], "ms": item["ms"].strip()[:300]})

    return {
        "is_off_topic": False,
        "report_ms": _report(data.get("report_ms"), "report_ms"),
        "report_en": _report(data.get("report_en"), "report_en"),
        "details_present": _require_bool_dict(data.get("details_present"), "details_present"),
        "improvement_suggestions": suggestions,
    }


# ---------------------------------------------------------------------------
# Image analysis (Feature 7). The image is checked here and kept only in memory.
# ---------------------------------------------------------------------------
def _image_type(raw: bytes):
    """Real file type from the first bytes (not trusting the name the browser sent)."""
    if raw[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "webp"
    return None


def validate_image_request(body: dict) -> dict:
    image_format = body.get("image_format")
    data = body.get("image_base64")
    if image_format not in IMAGE_FORMATS or not isinstance(data, str) or not data:
        raise RequestError("invalid_image")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise RequestError("invalid_image") from None
    if len(raw) > MAX_IMAGE_BYTES:
        raise RequestError("image_too_large")
    if len(raw) < MIN_IMAGE_BYTES or _image_type(raw) != image_format:
        raise RequestError("invalid_image")

    hint = body.get("category_hint") or ""
    if hint and hint not in CATEGORIES:
        raise RequestError("invalid_input")
    return {"image_bytes": raw, "image_format": image_format, "category_hint": hint}


def _bilingual_list(value, limit: int) -> list:
    items = []
    if isinstance(value, list):
        for item in value[:limit]:
            if (
                isinstance(item, dict)
                and isinstance(item.get("en"), str)
                and isinstance(item.get("ms"), str)
                and item["en"].strip()
                and item["ms"].strip()
            ):
                items.append({"en": item["en"].strip()[:300], "ms": item["ms"].strip()[:300]})
    return items


def validate_ai_image(data) -> dict:
    if not isinstance(data, dict):
        raise SchemaError("answer must be an object")
    if data.get("is_off_topic") is True:
        return {"is_off_topic": True}

    category_id = data.get("category_id")
    if category_id not in CATEGORIES:
        raise SchemaError("category_id is not valid")
    observations = _bilingual_list(data.get("observations"), 5)
    if not observations:
        raise SchemaError("observations missing")
    return {
        "is_off_topic": False,
        "is_emergency": data.get("is_emergency") is True,
        "category_id": category_id,
        "observations": observations,
        "to_confirm": _bilingual_list(data.get("to_confirm"), 4),
    }
