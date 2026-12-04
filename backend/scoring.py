"""Completeness score and readiness status (Feature 6).

The score is calculated HERE, in code. The AI only tells us which details are
present; it never produces a number.
"""

from constants import (
    DESCRIPTION_POINTS,
    DETAIL_KEYS,
    DETAILS,
    NON_ANSWERS,
)


def is_valid_description(description: str) -> bool:
    """A usable description has some length and at least 3 words."""
    text = (description or "").strip()
    return len(text) >= 15 and len(text.split()) >= 3


def is_real_answer(text: str) -> bool:
    """True if a user's text contains information (not 'I don't know')."""
    cleaned = (text or "").strip().lower().rstrip(".!")
    return len(cleaned) >= 2 and cleaned not in NON_ANSWERS


def merge_details(ai_details: dict, location: str, date_noticed: str, answers: list) -> dict:
    """Combine what the AI found with what the user typed in the form fields
    and in follow-up answers. Returns {detail_key: bool}."""
    details = {key: bool(ai_details.get(key, False)) for key in DETAIL_KEYS}

    if is_real_answer(location) and len(location.strip()) >= 3:
        details["location"] = True
    if is_real_answer(date_noticed):
        details["date"] = True

    for item in answers:
        key = item.get("key")
        if key in details and is_real_answer(item.get("answer", "")):
            details[key] = True

    return details


def compute_score(details: dict, description_ok: bool) -> int:
    """Add up the points. Maximum 100."""
    score = DESCRIPTION_POINTS if description_ok else 0
    for key, info in DETAILS.items():
        if details.get(key):
            score += info["weight"]
    return min(score, 100)


def readiness(score: int) -> dict:
    """Map a score to a status. Guidance only, not a guarantee."""
    if score >= 80:
        return {"status": "Ready to Review", "code": "ready"}
    if score >= 50:
        return {"status": "Almost Ready", "code": "almost"}
    return {"status": "Needs More Information", "code": "needs_info"}


def build_missing_info(details: dict) -> list:
    """List the missing details, in priority order."""
    missing = []
    for key, info in DETAILS.items():  # DETAILS is already in priority order
        if not details.get(key):
            missing.append(
                {
                    "key": key,
                    "label_en": info["label_en"],
                    "label_ms": info["label_ms"],
                    "importance": info["importance"],
                    "points": info["weight"],
                }
            )
    return missing


def build_suggestions(details: dict) -> list:
    """Fixed, checked EN/BM suggestions for each missing detail (not written by the AI)."""
    return [
        {"en": DETAILS[key]["suggest_en"], "ms": DETAILS[key]["suggest_ms"]}
        for key in DETAIL_KEYS
        if not details.get(key)
    ]


def build_follow_up_questions(details: dict, ai_questions: list, limit: int = 4) -> list:
    """Ask only about missing details. Use the AI's wording when it gave a
    usable question, otherwise use our standard question."""
    ai_by_key = {}
    for q in ai_questions:
        if q["key"] not in ai_by_key:
            ai_by_key[q["key"]] = q

    questions = []
    for item in build_missing_info(details):
        key = item["key"]
        base = DETAILS[key]
        ai_q = ai_by_key.get(key)
        questions.append(
            {
                "key": key,
                "question_en": (ai_q or {}).get("question_en") or base["question_en"],
                "question_ms": (ai_q or {}).get("question_ms") or base["question_ms"],
            }
        )
        if len(questions) >= limit:
            break
    return questions
