"""Local check of the photo input rules (no AWS needed).

Run after make-test-image.py:  python scripts/check-image.py
"""
import base64
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(here, "..", "backend"))

from validation import RequestError, validate_image_request  # noqa: E402
import prompts  # noqa: E402  (fails if the image prompt has a formatting error)

png_b64 = open(os.path.join(here, "test-image.b64"), encoding="ascii").read()


def code_for(body):
    try:
        validate_image_request(body)
        return "ok"
    except RequestError as exc:
        return exc.code


cases = [
    ("real PNG accepted", {"image_format": "png", "image_base64": png_b64}, "ok"),
    ("PNG sent as 'jpeg' rejected", {"image_format": "jpeg", "image_base64": png_b64}, "invalid_image"),
    ("GIF format not allowed", {"image_format": "gif", "image_base64": png_b64}, "invalid_image"),
    ("text pretending to be an image", {"image_format": "png",
     "image_base64": base64.b64encode(b"hello " * 50).decode()}, "invalid_image"),
    ("broken base64", {"image_format": "png", "image_base64": "not-base64!!"}, "invalid_image"),
    ("missing image", {"image_format": "png"}, "invalid_image"),
    ("too large (3.2 MB)", {"image_format": "jpeg",
     "image_base64": base64.b64encode(b"\xff\xd8\xff" + b"0" * 3_200_000).decode()}, "image_too_large"),
    ("bad category hint", {"image_format": "png", "image_base64": png_b64, "category_hint": "x"}, "invalid_input"),
]

failed = 0
for name, body, expected in cases:
    got = code_for(body)
    ok = got == expected
    failed += 0 if ok else 1
    print(("OK   " if ok else "FAIL ") + f"{name}: {got}")

print(f"Image prompt loaded: {len(prompts.IMAGE_SYSTEM)} chars")
print(f"Failures: {failed}")
sys.exit(1 if failed else 0)
