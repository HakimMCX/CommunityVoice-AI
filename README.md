# CommunityVoice AI

Turning Community Voices into Clearer Action.

CommunityVoice AI helps Malaysian residents turn a rough description of a community problem
(pothole, rubbish, broken streetlight, blocked drain) into a clear complaint report in
Bahasa Melayu and English.

**It only prepares reports. It never submits anything to any authority.**

Built for AWS CendekiAwan 2026, Phase 2 (theme: AI for Malaysia) by CivicTech Innovators.

## How it works

```
Browser -> CloudFront (HTTPS) -> S3 (website files)
Browser -> API Gateway (API key, throttling, CORS) -> Lambda (Python) -> Amazon Bedrock
```

- `backend/` : Lambda code
  - `POST /analyze`: category, missing details, follow-up questions, emergency check
  - `POST /generate`: formal complaint letters in BM and EN (`letter.py` builds the letter layout)
  - `POST /analyze-image`: AI observations from one photo (processed in memory, never stored)
- `frontend/` : plain HTML, CSS and JavaScript (Home, Report Builder, Examples, How It Works)
- `template.yaml` : AWS SAM file that creates every AWS resource
- `scripts/` : deploy, test and check scripts

Daily cost protection: 200 API requests per day, 2 per second (in `template.yaml`, UsagePlan).

## Choosing the AI model

The model is set in ONE place: the `MODEL_ID` environment variable of
`ApiFunction` in `template.yaml`. Change it and run the deploy script.

- Claude Haiku 4.5: `global.anthropic.claude-haiku-4-5-20251001-v1:0`
  (needs the one-time Anthropic use case form in the Bedrock console for your account)
- Amazon Nova 2 Lite: `global.amazon.nova-2-lite-v1:0` (currently used)

Both IDs were verified in ap-southeast-5 with
`aws bedrock list-inference-profiles --region ap-southeast-5`.

## Security and privacy rules

- No AWS keys, passwords or personal data in this repository. Deploy with SSO sign-in only.
- The server never stores complaint text. Logs contain only request ID, status, latency and token counts.
- The API key is visible in the website, so it is not a secret. It only supports rate limiting.
- Photos are shrunk in the browser (which also drops hidden EXIF data such as GPS), checked once and never stored.
- Report history stays in the user's own browser (localStorage), and only after "Save to History".

## Redeploying after the sandbox expires

Everything is in this repository.

```powershell
aws sso login --profile cendekiawan
powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1            # backend + website
powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -FrontendOnly   # website only
powershell -ExecutionPolicy Bypass -File scripts\test-api.ps1          # API tests with curl
python scripts\fetch-test-photo.py ; python scripts\test-photo-api.py   # real photo test
```

Local checks (no AWS needed):

```powershell
python scripts\make-test-image.py
python scripts\check-bm.py        # letter format + BM word fixer
python scripts\check-image.py     # photo input rules
python scripts\check-i18n.py      # every text exists in BM and EN
python scripts\check-ids.py       # every page element used by builder.js exists
```

The deploy script writes `frontend/config.json` (API address and the public
API key). That file is git-ignored.
