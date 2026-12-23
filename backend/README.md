# Sous-Chef backend

A stateless FastAPI service. It issues single-use Gemini Live tokens and owns the "coach brain": the system prompt, the six stage definitions, the `next_stage` tool declaration and the Live config. Audio and video never pass through it.

The interface is [docs/API_CONTRACT.md](../docs/API_CONTRACT.md). The design is [docs/TECH_SPEC.md](../docs/TECH_SPEC.md) section 4.

## Setup

Needs Python 3.12 or later and [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
cp .env.example .env
```

Then put a free-tier key from [AI Studio](https://aistudio.google.com/apikey) in `.env` as `GEMINI_API_KEY`. `.env` is git-ignored. The key is never logged, returned or sent to the browser.

No key yet? Set `FAKE_TOKENS=1` in `.env`. Every endpoint then works and `/api/session` returns the token `auth_tokens/fake`.

## Run

```bash
uv run uvicorn app.main:app --reload --port 8000
```

Without a key:

```bash
FAKE_TOKENS=1 uv run uvicorn app.main:app --reload --port 8000
```

## Test and lint

```bash
uv run pytest
```

```bash
uv run ruff check . && uv run ruff format --check .
```

No test needs a key or the network. `tests/test_tokens.py` runs the real SDK code with only its HTTP transport replaced, so it checks the exact request the installed `google-genai` would send.

The full prompt is pinned by a snapshot (`tests/snapshots/system_instruction.txt`). After a deliberate prompt change:

```bash
UPDATE_SNAPSHOTS=1 uv run pytest tests/test_prompt.py
```

## Environment variables

| Name | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Free-tier key. Required unless `FAKE_TOKENS=1`. Without it `/api/session` returns `500 internal_error`. |
| `GEMINI_LIVE_MODEL` | `gemini-4-live` | Live model id. Returned in `/api/health` and `/api/session`, and locked into each token. Switching model is this one variable. |
| `GEMINI_API_VERSION` | `v1beta` | API version for token creation, returned to the browser for the Live connection. |
| `COACH_VOICE` | `Kore` | Prebuilt voice name. |
| `TOKEN_TTL_MINUTES` | `30` | Token `expire_time`. |
| `ALLOWED_ORIGINS` | `http://localhost:3000,https://localhost:3000` | CORS allow list, comma separated. |
| `SESSIONS_PER_10_MIN` | `10` | `/api/session` calls allowed per client address in 10 minutes. |
| `FAKE_TOKENS` | `0` | `1` skips Google and returns `auth_tokens/fake`. |

## Layout

```
app/
├── main.py            app factory, CORS, request log line
├── settings.py        env vars
├── schemas.py         Pydantic mirror of the contract
├── errors.py          the contract's error shape
├── rate_limit.py      in-memory sliding window per client address
├── tokens.py          create_ephemeral_token: the only code that calls Google
├── routes/            health, stages, session
└── coach/
    ├── stages.py      the six stages: single source of truth
    ├── prompt.py      system instruction, kickoff text, stage messages
    ├── tools.py       next_stage declaration
    └── live_config.py build_live_config
```

To tune the coach, edit `app/coach/prompt.py` (one constant per section) or the prompt-only fields in `app/coach/stages.py`, then update the snapshot. Do not weaken `HARD_RULES`; a test compares them with the spec's wording.

## Behavior notes

- Rate limit: counted per client address (first address in `X-Forwarded-For`, else the socket address). Only valid `/api/session` requests count. Memory only, so a restart clears it and it is per process.
- Errors: every non-2xx response has the contract's shape. Google's error text is never passed on.
- Logging: one line per request with method, path, status and duration. No bodies, headers or query strings, so the key, tokens, resumption handles and the prompt cannot appear.
- Extra, not in the contract: `429` responses also carry a `Retry-After` header with the same value as `retry_after_seconds`.

## "Verify at build time" findings

Checked on December 22, 2026 against `google-genai` 3.12.0 (installed) and Google's Live API docs. **No API key was available, so nothing below was tried against the live service.** Each item says how it was settled.

### 4.5: how a locked config merges with the browser's config

Settled from the SDK source (`google/genai/tokens.py`); the docs page does not describe merging.

- `lock_additional_fields` not passed (what this backend does): the SDK sends no field mask and Google locks the **whole** `live_connect_constraints`. The SDK's own example says a field changed by the client at connect time "will be ignored by the API".
- `lock_additional_fields=[]`: only the fields that are set in the constraints are locked. The browser may set the others.
- `lock_additional_fields=[...]`: the set fields plus the named ones are locked.

Decision: lock everything. The token carries the model and the full live config: system instruction, tools, response modality, voice, proactivity, turn coverage, compression, transcription and session resumption.

### 4.5: may the browser supply `sessionResumption.handle`?

Not needed, and not relied on. With the whole config locked, a handle supplied only by the browser would be ignored. The backend receives the handle in the request and puts it in **both** places: inside the token's locked config and in the `live_config` returned to the browser. The frontend passes `live_config` unchanged, so the two are identical.

Consequence for the frontend: never edit `live_config`. To reconnect with a new handle, or without one, call `POST /api/session` again. The spec's "retry once without the handle" is a new `/api/session` call with `resume_handle: null`.

Not confirmed without a key: that Google accepts a token whose locked config contains a resumption handle, and that a browser config equal to the locked one connects cleanly. If the first live test fails on reconnect only, the fallback is to leave `sessionResumption` out of the locked config and pass `lock_additional_fields=[]` so the browser's handle is honored; that is a small change in `app/tokens.py`.

### 4.5: other token facts

- Tokens work only on `v1beta` (docs). The SDK's async docstring still says "v1alpha only", which is out of date; the sync client is used here with `v1beta`.
- Defaults match what is sent: `uses` 1, `expire_time` 30 minutes, `new_session_expire_time` 1 minute.
- The SDK accepts the contract's camelCase `live_config` as is (`LiveConnectConfig.model_validate`), so one object serves the token and the browser. A test asserts every field survives into the request body.
- The SDK marks `auth_tokens` as experimental and warns on each call; the warning is silenced in `app/tokens.py`.

### 4.6: nesting of `turnCoverage`

Confirmed in the SDK types and the API reference: `realtimeInputConfig.turnCoverage`, value `TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO`. `proactivity` is a top-level setup field with `proactiveAudio` and `proactiveVideo`; proactive video requires proactive audio. `contextWindowCompression`, `sessionResumption` and `outputAudioTranscription` are top-level too. The contract's shape is right.

### 4.6: function-call `behavior` default

Confirmed in the docs: `NON_BLOCKING` is the default on `gemini-4-live` and `gemini-live-1`. In the SDK, `FunctionDeclaration.behavior` is optional and unset means "keep the model's default". The declaration therefore leaves `behavior` out, as in the contract.

What that means: the model may keep talking while it waits for the tool response. The response's `scheduling` (`INTERRUPT`, `WHEN_IDLE` or `SILENT`; default `WHEN_IDLE`) is chosen by whoever sends the response, which is the frontend. The prompt tells the coach not to announce a stage change before the tool responds. If real cooks show the coach talking over stage changes, set `"behavior": "BLOCKING"` in `app/coach/tools.py`; the docs say it is supported on both models when no thinking level is set.

No thinking level is set. The docs say that with a thinking level of LOW or higher, only `NON_BLOCKING` is allowed and response scheduling is not supported.

## Free tier limits

Read from Google's rate-limits, pricing and models pages on December 22, 2026. Limits apply per project, not per key, and daily counts reset at midnight Pacific time. Google can change them; the live numbers for your project are in AI Studio under rate limits.

| Free tier | `gemini-4-live` | `gemini-live-1` |
| --- | --- | --- |
| Requests per minute | "Not set" on the page | 5 |
| Requests per day | "Not set" on the page | 20 |
| Tokens per minute | 65,000 | 65,000 |
| Concurrent sessions | not stated on its row | 5 (shared cap) |
| Free of charge | yes (pricing page has a free column) | yes ("Available on both the Free and Paid tiers") |

Confirmed:

- The numbers above, as written on the pages.
- Both model ids exist and both are usable through the Live API with temporary tokens.
- A connection lasts about 60 minutes, so one cook normally needs one connection.

Not confirmed:

- **What counts as one request for a Live session.** The docs do not say whether it is one per connection or one per message. The spec's assumption (one per connection, plus one per reconnect) is the natural reading but is unverified. If it is per message or per turn, 20 a day on `gemini-live-1` would not cover even one cook.
- Whether creating a temporary token counts as a request.
- What "Not set" means for `gemini-4-live`: no request cap, or a cap that is not published. Do not read it as unlimited.
- The concurrent-session cap for `gemini-4-live`.
- How much of the 65,000 tokens per minute a session with 1 frame per second and proactive video uses. This may be the limit that is hit first.

What to do with this:

- Start with the default, `gemini-4-live`. On paper it has the looser free limits.
- Before a test day, cook once and watch the usage page in AI Studio. That shows how requests and tokens are really counted.
- If the limit is hit, `/api/session` returns `429 upstream_quota` when Google rejects the token call. A rejection at connect time happens in the browser, not here.
- To switch model, set `GEMINI_LIVE_MODEL=gemini-live-1` in `.env` and restart. No code or frontend change. On `gemini-live-1` an idle resumption handle is dropped after 1 hour (2 hours on `gemini-4-live`).
- Keep connections few: each `/api/session` call is meant to become exactly one Live connection, and `SESSIONS_PER_10_MIN` caps how fast one client can ask.

## Still needs a real key

Milestone B5's live check is open. With `GEMINI_API_KEY` in `.env` and `FAKE_TOKENS=0`:

```bash
curl -s -X POST localhost:8000/api/session -H 'Content-Type: application/json' -d '{"stage":"gather"}'
```

Expect `200` and a `token` starting with `auth_tokens/` that is not `auth_tokens/fake`. Then run the integration checklist in TECH_SPEC.md section 9, watching step 8 (reconnect with a handle) because of the unconfirmed item above.
