"""Sends scripts/test-photo.b64 to the live /analyze-image endpoint and prints the answer.

Run:  python scripts/test-photo-api.py
The API key is read from AWS at run time (SSO sign-in). It is never saved.
"""
import json
import os
import subprocess
import urllib.error
import urllib.request

PROFILE, STACK, REGION = "cendekiawan", "communityvoice-ai", "ap-southeast-5"
here = os.path.dirname(os.path.abspath(__file__))


def aws(*args):
    out = subprocess.run(["aws", *args, "--region", REGION, "--profile", PROFILE, "--output", "text"],
                         capture_output=True, text=True, shell=(os.name == "nt"))
    return out.stdout.strip()


def output(key):
    return aws("cloudformation", "describe-stacks", "--stack-name", STACK,
               "--query", f"Stacks[0].Outputs[?OutputKey=='{key}'].OutputValue")


api, site = output("ApiUrl"), output("WebsiteUrl")
key = aws("apigateway", "get-api-key", "--api-key", output("ApiKeyId"), "--include-value", "--query", "value")
body = json.dumps({
    "image_base64": open(os.path.join(here, "test-photo.b64"), encoding="ascii").read().strip(),
    "image_format": "jpeg",
    "category_hint": "",
}).encode("utf-8")
request = urllib.request.Request(api + "/analyze-image", data=body, method="POST", headers={
    "Content-Type": "application/json", "x-api-key": key, "Origin": site})
try:
    with urllib.request.urlopen(request, timeout=40) as r:
        print("HTTP", r.status)
        print(json.dumps(json.load(r), ensure_ascii=False, indent=2))
except urllib.error.HTTPError as err:
    print("HTTP", err.code, err.read().decode("utf-8", "replace"))
