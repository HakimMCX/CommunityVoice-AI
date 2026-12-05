"""Talks to Amazon Bedrock using the Converse API.

The model is chosen by ONE environment variable: MODEL_ID.
"""

import json
import os
import re
import time

import boto3
from botocore.config import Config
from botocore.exceptions import (
    ClientError,
    ConnectTimeoutError,
    EndpointConnectionError,
    ReadTimeoutError,
)

from validation import SchemaError

MODEL_ID = os.environ.get("MODEL_ID", "global.amazon.nova-2-lite-v1:0")

# Lambda has 28 seconds in total. Keep each AI call under ~20 seconds.
_client = boto3.client(
    "bedrock-runtime",
    config=Config(read_timeout=20, connect_timeout=5, retries={"max_attempts": 1}),
)


class BedrockError(Exception):
    """A friendly error code (see ERRORS in app.py). Never contains user text."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _map_client_error(error: ClientError) -> str:
    code = error.response.get("Error", {}).get("Code", "")
    message = error.response.get("Error", {}).get("Message", "").lower()
    if code in ("ThrottlingException", "TooManyRequestsException", "ServiceQuotaExceededException"):
        return "ai_busy"
    # Model access not granted yet, or (for Anthropic models) the one-time
    # "use case details" form was not submitted for this AWS account.
    if code == "AccessDeniedException" or "use case" in message or "access" in message:
        return "model_access"
    if code == "ResourceNotFoundException" or (
        code == "ValidationException" and ("model" in message and "identifier" in message)
    ):
        return "model_unavailable"
    if code == "ModelTimeoutException":
        return "ai_timeout"
    return "ai_error"


def _extract_json(text: str):
    """Pull a JSON object out of the model's text (handles stray code fences)."""
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end == -1 or end < start:
        raise SchemaError("no JSON object found")
    try:
        return json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as exc:
        raise SchemaError("invalid JSON") from exc


def _converse(system: str, user_message, max_tokens: int, temperature: float):
    """user_message is plain text, or a ready list of content blocks (for example text + image)."""
    content = [{"text": user_message}] if isinstance(user_message, str) else user_message
    try:
        response = _client.converse(
            modelId=MODEL_ID,
            system=[{"text": system}],
            messages=[{"role": "user", "content": content}],
            inferenceConfig={"maxTokens": max_tokens, "temperature": temperature},
        )
    except ClientError as exc:
        raise BedrockError(_map_client_error(exc)) from None
    except (ReadTimeoutError, ConnectTimeoutError):
        raise BedrockError("ai_timeout") from None
    except EndpointConnectionError:
        raise BedrockError("ai_error") from None

    blocks = response.get("output", {}).get("message", {}).get("content", [])
    text = "".join(block.get("text", "") for block in blocks if "text" in block)
    usage = response.get("usage", {})
    return text, int(usage.get("inputTokens", 0)), int(usage.get("outputTokens", 0))


def call_json(system, user_message, validator, max_tokens, temperature, deadline):
    """Ask the AI for JSON, validate it, retry ONCE if it is invalid.

    Returns (validated_data, input_tokens, output_tokens).
    `deadline` is a time.time() value; we skip the retry if too little time is left.
    """
    total_in = total_out = 0
    for attempt in (1, 2):
        text, tokens_in, tokens_out = _converse(system, user_message, max_tokens, temperature)
        total_in += tokens_in
        total_out += tokens_out
        try:
            return validator(_extract_json(text)), total_in, total_out
        except SchemaError:
            if attempt == 2 or time.time() > deadline - 10:
                raise BedrockError("bad_ai_output") from None
    raise BedrockError("bad_ai_output")
