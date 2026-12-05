"""Lambda entry point: POST /analyze and POST /generate.

Privacy: we never log complaint text, answers, locations or AI output.
We log only: request id, route, status, latency, token counts.
"""

import json
import logging
import os
import time

import bedrock_client
import prompts
import scoring
from bm_style import fix_bm
from bedrock_client import BedrockError, call_json
from channels import get_channels
from letter import build_letter
from constants import (
    CATEGORIES,
    EMERGENCY_EN,
    EMERGENCY_MS,
    EMERGENCY_REGEX,
    MAX_BODY_BYTES,
    MAX_IMAGE_BODY_BYTES,
    OFF_TOPIC_EN,
    OFF_TOPIC_MS,
    VERIFY_NOTE_EN,
    VERIFY_NOTE_MS,
)
from validation import (
    RequestError,
    validate_ai_analyze,
    validate_ai_generate,
    validate_ai_image,
    validate_analyze_request,
    validate_generate_request,
    validate_image_request,
)

logger = logging.getLogger()
logger.setLevel(logging.INFO)

ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "")
TIME_BUDGET_SECONDS = 26

# code -> (HTTP status, English message, Bahasa Melayu message)
ERRORS = {
    "invalid_json": (400, "The request could not be read. Please try again.",
                     "Permintaan tidak dapat dibaca. Sila cuba lagi."),
    "invalid_input": (400, "Some information was not in the expected format. Please check and try again.",
                      "Sebahagian maklumat tidak mengikut format yang dijangka. Sila semak dan cuba lagi."),
    "description_required": (400, "Please describe the issue first.",
                             "Sila huraikan isu tersebut terlebih dahulu."),
    "input_too_long": (400, "Your text is too long. The description can be up to 1500 characters.",
                       "Teks anda terlalu panjang. Huraian boleh sehingga 1500 aksara."),
    "not_found": (404, "This part of the service does not exist.", "Bahagian perkhidmatan ini tidak wujud."),
    "ai_busy": (429, "The AI service is busy right now. Please wait a moment and try again.",
                "Perkhidmatan AI sedang sibuk. Sila tunggu sebentar dan cuba lagi."),
    "ai_timeout": (504, "The AI took too long to answer. Please try again.",
                   "AI mengambil masa terlalu lama. Sila cuba lagi."),
    "bad_ai_output": (502, "The AI gave an answer we could not use. Please try again.",
                      "AI memberi jawapan yang tidak dapat digunakan. Sila cuba lagi."),
    "model_access": (503, "The AI model is not available for this account yet. The team needs to request model access in Amazon Bedrock (for Claude models, submit the Anthropic use case form), or switch the ModelId setting to Amazon Nova 2 Lite.",
                     "Model AI belum tersedia untuk akaun ini. Pasukan perlu memohon akses model di Amazon Bedrock (untuk model Claude, hantar borang use case Anthropic), atau menukar tetapan ModelId kepada Amazon Nova 2 Lite."),
    "model_unavailable": (503, "The selected AI model was not found in this Region. The team needs to check the ModelId setting or switch to Amazon Nova 2 Lite.",
                          "Model AI yang dipilih tidak ditemui di Rantau ini. Pasukan perlu menyemak tetapan ModelId atau beralih kepada Amazon Nova 2 Lite."),
    "ai_error": (502, "Something went wrong with the AI service. Please try again.",
                 "Sesuatu telah berlaku pada perkhidmatan AI. Sila cuba lagi."),
    "server_error": (500, "Something went wrong. Please try again.",
                     "Sesuatu telah berlaku. Sila cuba lagi."),
    "invalid_image": (400, "This file could not be used. Please choose a JPG, PNG or WebP photo.",
                      "Fail ini tidak dapat digunakan. Sila pilih gambar JPG, PNG atau WebP."),
    "image_too_large": (400, "This photo is too large. Please choose a smaller photo.",
                        "Gambar ini terlalu besar. Sila pilih gambar yang lebih kecil."),
}

IMAGE_OFF_TOPIC_EN = (
    "This photo does not appear to show a community issue. Please choose a photo of the "
    "problem, such as a damaged road, rubbish, a streetlight or a drain."
)
IMAGE_OFF_TOPIC_MS = (
    "Gambar ini nampaknya tidak menunjukkan isu komuniti. Sila pilih gambar masalah tersebut, "
    "seperti jalan rosak, sampah, lampu jalan atau longkang."
)
IMAGE_NOTE_EN = (
    "These are AI observations from the photo only. They are not confirmed facts. "
    "Check them before you add them to your report."
)
IMAGE_NOTE_MS = (
    "Ini ialah pemerhatian AI daripada gambar sahaja. Ia bukan fakta yang disahkan. "
    "Semak dahulu sebelum menambahnya ke dalam laporan anda."
)


def _response(status_code: int, body: dict) -> dict:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
            "Vary": "Origin",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
        "body": json.dumps(body, ensure_ascii=False),
    }


def _error(code: str) -> dict:
    status, message_en, message_ms = ERRORS.get(code, ERRORS["server_error"])
    return _response(
        status,
        {"status": "error", "error_code": code, "message_en": message_en, "message_ms": message_ms},
    )


def _off_topic() -> dict:
    """Body only. handler() turns it into the HTTP response."""
    return {"status": "off_topic", "message_en": OFF_TOPIC_EN, "message_ms": OFF_TOPIC_MS}


def _emergency(ai_flag: bool, *texts: str) -> dict:
    """Emergency if the AI says so OR a backup keyword matches."""
    keyword_hit = any(EMERGENCY_REGEX.search(t or "") for t in texts)
    is_emergency = bool(ai_flag or keyword_hit)
    return {
        "is_emergency": is_emergency,
        "message_en": EMERGENCY_EN if is_emergency else "",
        "message_ms": EMERGENCY_MS if is_emergency else "",
    }


def _category(category_id: str) -> dict:
    return {"id": category_id, **CATEGORIES[category_id]}


def _score_block(details: dict, description: str) -> dict:
    score = scoring.compute_score(details, scoring.is_valid_description(description))
    ready = scoring.readiness(score)
    return {
        "completeness_score": score,
        "readiness_status": ready["status"],
        "readiness_code": ready["code"],
    }





def handle_analyze(req: dict, deadline: float, usage: dict) -> dict:
    ai, tokens_in, tokens_out = call_json(
        prompts.ANALYZE_SYSTEM,
        prompts.build_analyze_message(req),
        validate_ai_analyze,
        max_tokens=800,
        temperature=0.2,
        deadline=deadline,
    )
    usage["in"], usage["out"] = tokens_in, tokens_out

    if ai["is_off_topic"]:
        return _off_topic()

    details = scoring.merge_details(ai["details_present"], req["location"], req["date_noticed"], [])
    ai_questions = [{**q, "question_ms": fix_bm(q["question_ms"])} for q in ai["follow_up_questions"]]
    return {
        "status": "ok",
        "category": _category(ai["category_id"]),
        "details_present": details,
        "missing_info": scoring.build_missing_info(details),
        "follow_up_questions": scoring.build_follow_up_questions(details, ai_questions),
        "suggested_channels": get_channels(ai["category_id"]),
        "verification_note_en": VERIFY_NOTE_EN,
        "verification_note_ms": VERIFY_NOTE_MS,
        "emergency": _emergency(ai["is_emergency"], req["description"]),
        **_score_block(details, req["description"]),
    }


def handle_generate(req: dict, deadline: float, usage: dict) -> dict:
    ai, tokens_in, tokens_out = call_json(
        prompts.GENERATE_SYSTEM,
        prompts.build_generate_message(req),
        validate_ai_generate,
        max_tokens=2000,  # two full letters (BM + EN) need more room than the old short format
        temperature=0.4,
        deadline=deadline,
    )
    usage["in"], usage["out"] = tokens_in, tokens_out

    if ai["is_off_topic"]:
        return _off_topic()

    details = scoring.merge_details(
        ai["details_present"], req["location"], req["date_noticed"], req["answers"]
    )
    answer_text = " ".join(a["answer"] for a in req["answers"])

    # Full formal letters: the AI wrote the main paragraphs, letter.py adds the
    # addresses, date, salutation, closing paragraphs and signature (and fixes BM words).
    category = CATEGORIES[req["category_id"]]
    missing = [key for key in ("location", "date", "duration") if not details.get(key)]
    report_ms = build_letter("ms", ai["report_ms"], category["label_ms"].lower(), missing)
    report_en = build_letter("en", ai["report_en"], category["label_en"].lower(), missing)

    # Suggestions: fixed text for each missing detail (from code) first,
    # then at most 2 extra clarity tips from the AI. Maximum 5 in total.
    ai_tips = [{"en": s["en"], "ms": fix_bm(s["ms"])} for s in ai["improvement_suggestions"][:2]]
    suggestions = (scoring.build_suggestions(details) + ai_tips)[:5]

    return {
        "status": "ok",
        "report_ms": report_ms,
        "report_en": report_en,
        # The user's chosen category is the final one (they can correct the AI).
        "suggested_category": req["category_id"],
        "category": _category(req["category_id"]),
        "details_present": details,
        "missing_info": scoring.build_missing_info(details),
        "suggested_channels": get_channels(req["category_id"]),
        "verification_note_en": VERIFY_NOTE_EN,
        "verification_note_ms": VERIFY_NOTE_MS,
        "improvement_suggestions": suggestions,
        "emergency": _emergency(False, req["description"], answer_text),
        **_score_block(details, req["description"]),
    }


def handle_image(req: dict, deadline: float, usage: dict) -> dict:
    """Feature 7. The photo stays in memory for this request only. It is never saved or logged."""
    ai, tokens_in, tokens_out = call_json(
        prompts.IMAGE_SYSTEM,
        prompts.build_image_content(req),
        validate_ai_image,
        max_tokens=600,
        temperature=0.2,
        deadline=deadline,
    )
    usage["in"], usage["out"] = tokens_in, tokens_out

    if ai["is_off_topic"]:
        return {"status": "off_topic", "message_en": IMAGE_OFF_TOPIC_EN, "message_ms": IMAGE_OFF_TOPIC_MS}

    observations = [{"en": o["en"], "ms": fix_bm(o["ms"])} for o in ai["observations"]]
    to_confirm = [{"en": c["en"], "ms": fix_bm(c["ms"])} for c in ai["to_confirm"]]
    return {
        "status": "ok",
        "category": _category(ai["category_id"]),
        "observations": observations,
        "to_confirm": to_confirm,
        "emergency": _emergency(ai["is_emergency"]),
        "note_en": IMAGE_NOTE_EN,
        "note_ms": IMAGE_NOTE_MS,
    }


# route -> (input check, handler, largest request allowed in bytes)
ROUTES = {
    "/analyze": (validate_analyze_request, handle_analyze, MAX_BODY_BYTES),
    "/generate": (validate_generate_request, handle_generate, MAX_BODY_BYTES),
    "/analyze-image": (validate_image_request, handle_image, MAX_IMAGE_BODY_BYTES),
}


def handler(event, context):
    started = time.time()
    deadline = started + TIME_BUDGET_SECONDS
    request_id = getattr(context, "aws_request_id", "local")
    route = event.get("resource") or event.get("path", "")
    usage = {"in": 0, "out": 0}
    result_status = "ok"

    try:
        if route not in ROUTES:
            result_status = "not_found"
            return _error("not_found")
        validate, handle, max_bytes = ROUTES[route]

        raw_body = event.get("body") or ""
        if len(raw_body.encode("utf-8")) > max_bytes:
            raise RequestError("image_too_large" if route == "/analyze-image" else "input_too_long")
        try:
            body = json.loads(raw_body)
        except (json.JSONDecodeError, TypeError):
            raise RequestError("invalid_json") from None
        if not isinstance(body, dict):
            raise RequestError("invalid_json")

        result = handle(validate(body), deadline, usage)
        result_status = result.get("status", "ok")
        return _response(200, result)

    except RequestError as exc:
        result_status = exc.code
        return _error(exc.code)
    except BedrockError as exc:
        result_status = exc.code
        return _error(exc.code)
    except Exception as exc:  # last safety net; log only the error TYPE
        result_status = f"unexpected:{type(exc).__name__}"
        return _error("server_error")
    finally:
        logger.info(
            json.dumps(
                {
                    "request_id": request_id,
                    "route": route,
                    "status": result_status,
                    "latency_ms": int((time.time() - started) * 1000),
                    "input_tokens": usage["in"],
                    "output_tokens": usage["out"],
                    "model_id": bedrock_client.MODEL_ID,
                }
            )
        )
