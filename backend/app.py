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
from constants import (
    CATEGORIES,
    EMERGENCY_EN,
    EMERGENCY_MS,
    EMERGENCY_REGEX,
    MAX_BODY_BYTES,
    NOT_SUBMITTED_EN,
    NOT_SUBMITTED_MS,
    OFF_TOPIC_EN,
    OFF_TOPIC_MS,
    VERIFY_NOTE_EN,
    VERIFY_NOTE_MS,
)
from validation import (
    RequestError,
    validate_ai_analyze,
    validate_ai_generate,
    validate_analyze_request,
    validate_generate_request,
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
}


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


def _with_note(report: dict, note: str) -> dict:
    """Add the 'not submitted' line to the end of a report (done in code, not by the AI)."""
    return {"subject": report["subject"], "body": f"{report['body']}\n\n{note}"}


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
        max_tokens=1500,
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

    # BM clean-up: fix known wrong words the AI sometimes writes.
    report_ms = {
        "subject": fix_bm(ai["report_ms"]["subject"]),
        "body": fix_bm(ai["report_ms"]["body"]),
    }
    # Suggestions: fixed text for each missing detail (from code) first,
    # then at most 2 extra clarity tips from the AI. Maximum 5 in total.
    ai_tips = [{"en": s["en"], "ms": fix_bm(s["ms"])} for s in ai["improvement_suggestions"][:2]]
    suggestions = (scoring.build_suggestions(details) + ai_tips)[:5]

    return {
        "status": "ok",
        "report_ms": _with_note(report_ms, NOT_SUBMITTED_MS),
        "report_en": _with_note(ai["report_en"], NOT_SUBMITTED_EN),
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


ROUTES = {
    "/analyze": (validate_analyze_request, handle_analyze),
    "/generate": (validate_generate_request, handle_generate),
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
        validate, handle = ROUTES[route]

        raw_body = event.get("body") or ""
        if len(raw_body.encode("utf-8")) > MAX_BODY_BYTES:
            raise RequestError("input_too_long")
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
