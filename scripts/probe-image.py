"""Checks that the Bedrock model accepts an image through the Converse API (uses the AWS CLI).

Run after make-test-image.py:  python scripts/probe-image.py [model-id]
"""
import json
import os
import subprocess
import sys
import tempfile

model = sys.argv[1] if len(sys.argv) > 1 else "global.amazon.nova-2-lite-v1:0"
here = os.path.dirname(os.path.abspath(__file__))
b64 = open(os.path.join(here, "test-image.b64"), encoding="ascii").read()

request = {
    "modelId": model,
    "messages": [{
        "role": "user",
        "content": [
            {"image": {"format": "png", "source": {"bytes": b64}}},
            {"text": "In one short sentence, describe what this picture shows."},
        ],
    }],
    "inferenceConfig": {"maxTokens": 80, "temperature": 0.2},
}
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
    json.dump(request, f)
    path = f.name

result = subprocess.run(
    ["aws", "bedrock-runtime", "converse", "--cli-input-json", f"file://{path}",
     "--region", "ap-southeast-5", "--profile", "cendekiawan", "--output", "json",
     "--query", "[output.message.content[0].text, usage]"],
    capture_output=True, text=True, shell=(os.name == "nt"),
)
os.unlink(path)
print(result.stdout or result.stderr)
