"""Downloads one openly licensed pothole photo from Wikimedia Commons for API testing.

The file is only used for local tests and is git-ignored (not part of the website).
Run:  python scripts/fetch-test-photo.py
Writes: scripts/test-photo.jpg, scripts/test-photo.b64, scripts/test-photo-source.txt
"""
import base64
import json
import os
import urllib.parse
import urllib.request

API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {"User-Agent": "CommunityVoiceAI-test/1.0 (student competition project)"}
here = os.path.dirname(os.path.abspath(__file__))


def get_json(params):
    url = API + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=30) as r:
        return json.load(r)


data = get_json({
    "action": "query", "format": "json", "generator": "search", "gsrsearch": "pothole road filetype:bitmap",
    "gsrnamespace": 6, "gsrlimit": 10, "prop": "imageinfo", "iiprop": "url|mime|extmetadata",
    "iiurlwidth": 800,
})
pages = sorted((data.get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
for page in pages:
    info = (page.get("imageinfo") or [{}])[0]
    if info.get("mime") != "image/jpeg" or not info.get("thumburl"):
        continue
    with urllib.request.urlopen(urllib.request.Request(info["thumburl"], headers=HEADERS), timeout=30) as r:
        photo = r.read()
    meta = info.get("extmetadata", {})
    licence = meta.get("LicenseShortName", {}).get("value", "unknown")
    with open(os.path.join(here, "test-photo.jpg"), "wb") as f:
        f.write(photo)
    with open(os.path.join(here, "test-photo.b64"), "w", encoding="ascii") as f:
        f.write(base64.b64encode(photo).decode("ascii"))
    with open(os.path.join(here, "test-photo-source.txt"), "w", encoding="utf-8") as f:
        f.write(f"{page['title']}\n{info.get('descriptionurl')}\nLicence: {licence}\n")
    print(f"Saved {page['title']} ({len(photo)} bytes, licence: {licence})")
    break
else:
    print("No suitable photo found")
