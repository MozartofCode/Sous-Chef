# Sous-Chef: technical spec

Version 1, December 22, 2026. Implements [PRODUCT_SPEC.md](PRODUCT_SPEC.md). The interface between the two halves is [API_CONTRACT.md](API_CONTRACT.md).

Where this document and the product spec disagree, the product spec wins on *what* the product does and this document wins on *how*.

## 1. Overview

A mobile web app that talks a complete beginner through scrambled eggs while watching through the phone camera.

| Product goal ("Done when") | What in this design serves it |
| --- | --- |
| 8 of 10 beginners finish without help | A Next button on every stage, plain-language prompt, automatic reconnect, on-screen captions |
| Browning warnings arrive in time | Proactive video, 1 frame per second, short instructions on heat, no server hop for media |
| Testers would use it again | Constant-companion voice, barge-in, mute, one piece of feedback at the end |

Differences from the product spec's "How it works", decided on December 22, 2026:

- The server is a separate Python (FastAPI) service in `backend/`, not a Next.js route, so two agents can build the halves in parallel.
- The server also owns the coach's prompt and Live configuration, not only tokens.
- Vercel is not assumed. Hosting is decided after the app works locally (section 10).
- `next_stage()` takes two arguments (`from_stage`, `reason`) so stale calls can be rejected.

Fixed constraints: $0 cost (Gemini free tier, no billing account), no server storage, no accounts, one recipe, adults only.

## 2. Architecture

```
┌──────────────────────── Phone browser ────────────────────────┐
│  frontend/ (Next.js, TypeScript)                              │
│  screens · stage machine · camera · mic · speaker · captions  │
└──────┬──────────────────────────────────────────┬─────────────┘
       │ 1. POST /api/session                     │ 3. WebSocket (Live API)
       │    GET  /api/stages                      │    audio 16 kHz up, JPEG 1 fps up
       ▼                                          │    audio 24 kHz down, tool calls
┌─────────────────────────────┐                   ▼
│ backend/ (Python, FastAPI)  │ 2. create   ┌──────────────────────┐
│ tokens · coach brain        ├────────────▶│ Gemini Live API      │
│ holds GEMINI_API_KEY        │   token     │ model: gemini-4-live │
└─────────────────────────────┘             └──────────────────────┘
```

1. The browser asks the backend for a session.
2. The backend builds the coach configuration, asks Google for a single-use temporary token locked to it, and returns both.
3. The browser opens the Live connection **directly to Google** with that token. Audio and video never pass through the backend.

Responsibilities:

| Concern | Owner |
| --- | --- |
| API key | backend only |
| System prompt, stage instructions, tool declaration, all Live config values | backend ("coach brain") |
| Current stage, stage transitions, Next buttons | frontend |
| Camera, mic, playback, reconnect logic, all UI and UI copy | frontend |
| Model choice | backend env var, returned in the session response |

The backend is stateless. Nothing is written to disk or a database.

## 3. Repo layout and ownership

```
Sous-Chef/
├── CLAUDE.md
├── README.md
├── docs/            PRODUCT_SPEC.md, TECH_SPEC.md, API_CONTRACT.md
├── frontend/        Next.js app      ← frontend agent only
└── backend/         FastAPI service  ← backend agent only
```

- The frontend agent edits only `frontend/`. The backend agent edits only `backend/`.
- `docs/API_CONTRACT.md` may be changed by either agent, in a commit that touches nothing else, before the code that depends on it.
- No shared code, no workspace, no root `package.json`. Each folder is self-contained with its own README, env example, lint and tests.
- Each agent commits only its own folder and never uses `git add -A` from the root.

## 4. Backend

### 4.1 Stack

- Python 3.12 or later, FastAPI, Uvicorn, Pydantic v2, `pydantic-settings`
- `google-genai` (official Google Gen AI SDK) for token creation
- `uv` for dependencies if installed, otherwise `python -m venv` and `pip` with `requirements.txt`. Document whichever is used in `backend/README.md`.
- Tests: `pytest`, `httpx` test client. Lint and format: `ruff`.

### 4.2 Layout

```
backend/
├── pyproject.toml
├── .env.example
├── README.md
├── app/
│   ├── main.py            create app, CORS, error handlers, routers
│   ├── settings.py        env vars
│   ├── schemas.py         Pydantic models mirroring API_CONTRACT.md
│   ├── errors.py          ApiError + handlers producing the contract's error shape
│   ├── rate_limit.py      in-memory limiter per client address
│   ├── routes/
│   │   ├── health.py
│   │   ├── stages.py
│   │   └── session.py
│   ├── coach/
│   │   ├── stages.py      the six stage definitions (single source of truth)
│   │   ├── prompt.py      build_system_instruction(), kickoff_text(), stage_message()
│   │   ├── tools.py       next_stage declaration
│   │   └── live_config.py build_live_config(resume_handle)
│   └── tokens.py          create_ephemeral_token(live_config)
└── tests/
```

### 4.3 Environment variables

| Name | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none, required | Free-tier key from AI Studio. Only ever in `backend/.env`. |
| `GEMINI_LIVE_MODEL` | `gemini-4-live` | Live model id |
| `GEMINI_API_VERSION` | `v1beta` | API version for tokens and the Live connection |
| `COACH_VOICE` | `Kore` | Prebuilt voice name |
| `TOKEN_TTL_MINUTES` | `30` | `expire_time` of each token |
| `ALLOWED_ORIGINS` | `http://localhost:3000,https://localhost:3000` | CORS allow list, comma separated |
| `SESSIONS_PER_10_MIN` | `10` | Limit per client address |
| `FAKE_TOKENS` | `0` | When `1`, skip Google and return `auth_tokens/fake`. For tests and for the frontend agent's local runs without a key. |

`.env` is git-ignored. `.env.example` lists every name with no real values.

### 4.4 Endpoints

Exactly the three in API_CONTRACT.md: `GET /api/health`, `GET /api/stages`, `POST /api/session`. Pydantic models in `schemas.py` must match the contract field for field.

`POST /api/session` steps:

1. Validate the body. Unknown stage gives `400 invalid_request`.
2. Apply the rate limit (4.8).
3. `live_config = build_live_config(resume_handle)`.
4. `token = create_ephemeral_token(live_config)`.
5. Return the token, times, model, API version, `live_config`, `kickoff_text(stage, is_resume)` and all six `stage_messages`.

### 4.5 Temporary tokens

Confirmed from Google's docs on December 22, 2026:

```python
import datetime
from google import genai

client = genai.Client(api_key=settings.gemini_api_key,
                      http_options={"api_version": "v1beta"})
now = datetime.datetime.now(tz=datetime.timezone.utc)
token = client.auth_tokens.create(config={
    "uses": 1,
    "expire_time": now + datetime.timedelta(minutes=30),
    "new_session_expire_time": now + datetime.timedelta(minutes=1),
    "live_connect_constraints": {
        "model": settings.gemini_live_model,
        "config": { ... },   # the locked parts of the live config
    },
    "http_options": {"api_version": "v1beta"},
})
# token.name is what the browser uses as its apiKey
```

Rules:

- `uses` is always 1. One token, one connection.
- Lock the model, system instruction, tools, response modality and proactivity inside `live_connect_constraints`, so a token taken from the browser cannot be used as a general-purpose key.
- **Verify at build time:** how the SDK merges a locked config with the config the browser passes, and whether `sessionResumption.handle` may be supplied by the browser when other fields are locked. If the browser config must match exactly, the backend already has the handle (it arrives in the request) and puts it in both places. Write the finding in `backend/README.md`.
- The Google call is behind one function, `create_ephemeral_token`, so tests can replace it.
- Map Google quota errors (HTTP 429 / `RESOURCE_EXHAUSTED`) to `429 upstream_quota`; other failures to `502 upstream_error`. Never return Google's raw error text or the key.

### 4.6 Live config

`build_live_config` returns the `camelCase` object shown in API_CONTRACT.md section 4. Field notes, confirmed from the docs unless marked:

| Field | Value | Why |
| --- | --- | --- |
| `responseModalities` | `["AUDIO"]` | Voice coach |
| `systemInstruction` | from `prompt.py` | Section 4.7 |
| `tools` | `next_stage` declaration | API_CONTRACT.md section 5 |
| `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName` | `COACH_VOICE` | |
| `proactivity` | `{ proactiveAudio: true, proactiveVideo: true }` | Lets the coach speak about what it sees without being asked. Proactive video is supported on `gemini-4-live` and `gemini-live-1` only, is off by default, and requires proactive audio. |
| `realtimeInputConfig.turnCoverage` | `TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO` | Required for proactive video |
| `contextWindowCompression` | `{ slidingWindow: {} }` | **Mandatory.** Without it a session with video ends after about 2 minutes. |
| `sessionResumption` | `{}` or `{ handle }` | Lets a reconnect keep the conversation |
| `outputAudioTranscription` | `{}` | Captions of what the coach says |

Do not set a thinking level. The docs say function-response scheduling is not allowed with one, and thinking adds delay.

**Verify at build time:** the exact nesting of `turnCoverage` and the function-call `behavior` default (`NON_BLOCKING` on this model) against the installed SDK's types.

### 4.7 Coach brain

`coach/stages.py` holds one list of six stage objects. Everything else (the `/api/stages` response, the prompt, the stage messages, the tool's enum) is generated from it. Each stage has: the contract's UI fields, plus prompt-only fields `coach_goal`, `watch_for`, `exit_condition`, `common_mistakes`.

| id | Coach goal | Watch for | `next_stage` when |
| --- | --- | --- | --- |
| `gather` | Confirm 2 eggs, butter, salt, bowl, nonstick pan, spatula, fork are present | Each item; name what is missing | All seven seen |
| `whisk` | Crack 2 eggs into the bowl, add a pinch of salt, whisk with the fork | Shell in the bowl, streaks of clear white | Mixture looks evenly yellow |
| `move_phone` | Prop the phone beside the stove, angled down into the pan, away from heat and splatter | Whole pan in view | User says it is in place **and** the whole pan is visible |
| `melt_butter` | Pan on medium heat, add 1 tablespoon butter | Melting, foaming, browning | Butter melted and foaming |
| `cook` | Pour in eggs, push gently from the edges, keep them moving | Edges setting, needs a stir, browning, liquid egg left | No visible liquid egg; then tell the user to turn the heat off |
| `review` | Phone held over the plate; look at color and texture | Brown spots, dryness, wetness | After giving exactly one thing to try next time |

System instruction: one prompt covering the whole cook, built by `build_system_instruction()`. It contains, in this order:

1. **Role.** A calm, friendly cooking coach for an adult who has never cooked. The user's hands are busy; they are listening, not reading.
2. **Recipe.** From the product spec, word for word.
3. **How the app works.** The app holds the current stage. Messages starting with `[APP]` come from the app, not the user; obey them and never read them aloud. Call `next_stage` with the stage being finished when its exit condition is seen. Never skip a stage or announce a stage change before the tool responds.
4. **Hard rules** (below).
5. **Stage guide.** The six stages with goal, watch-for, exit condition and common mistakes.
6. **Cooking words.** Plain definitions to use the first time each word comes up: whisk, pinch, medium heat, foaming, fold, set, nonstick.

Hard rules, written into the prompt as a numbered list and never weakened by later edits:

1. One instruction at a time.
2. While the stage is `melt_butter` or `cook`, every sentence is under 15 words.
3. Explain any cooking word the first time you use it.
4. If you cannot clearly see something, say so and ask the user to move the phone or describe it. Never guess.
5. Never say the food is safe, done, or fully cooked as a fact. Tell the user to check that no liquid egg remains.
6. You do not watch for fire or injury. If the user mentions fire, smoke or a burn, tell them to turn off the heat, step away, and get help.
7. Warn at the first sign of browning: say "Lower the heat" or "Take the pan off the heat" straight away.
8. Stay quiet for a few seconds when nothing has changed, then give a short encouragement. Do not repeat the same sentence twice in a row.
9. Speak only English. Stay on the topic of this recipe.
10. If the user speaks, stop and listen.

`kickoff_text(stage, is_resume)`:

- Fresh: `[APP] Session started. Current stage: gather. Greet the user in one sentence, then start coaching this stage.`
- Resume: `[APP] Connection restored. Current stage: <id>. Do not greet again. Say "I'm back" and continue coaching this stage from what you see now.`

`stage_message(id)`: `[APP] Current stage: <id>. <coach_goal> Start coaching this stage now.` The wording must not say who caused the change, because the same text is used when the user taps Next and as the `instruction` in the `next_stage` tool response.

Prompt text lives in Python as plain strings, one constant per section, so tuning over repeated cooks is a small diff.

### 4.8 Rate limiting, CORS, logging

- Rate limit: in-memory sliding window, `SESSIONS_PER_10_MIN` per client address (first address in `X-Forwarded-For`, else the socket address). Exceeding it returns `429 rate_limited` with `retry_after_seconds`. Memory only; restarts clear it.
- CORS: allow only `ALLOWED_ORIGINS`, methods `GET, POST`, header `Content-Type`.
- Logging: one line per request with method, path, status and duration. Never log the API key, the token, or the system prompt.

### 4.9 Backend tests

- Each endpoint: success shape matches the contract exactly (field names and types), including all six `stage_messages`.
- `POST /api/session`: unknown stage gives 400; `resume_handle` appears in `live_config.sessionResumption.handle`; the Google call is replaced by a fake; a simulated quota error gives `429 upstream_quota`; the response never contains the API key.
- Rate limit: the 11th call in the window gives 429.
- Prompt: every hard rule is present; every stage id appears; snapshot test on the full prompt so changes are deliberate.
- The `next_stage` enum equals the stage ids in order.

### 4.10 Backend milestones

| # | Deliver | Accept when |
| --- | --- | --- |
| B1 | Project skeleton, settings, health route, error shape, ruff, pytest | `GET /api/health` returns the contract response; tests pass |
| B2 | `coach/stages.py` and `GET /api/stages` | Response has six complete stages |
| B3 | Prompt, tool declaration, `build_live_config` | Prompt tests and snapshot pass |
| B4 | `POST /api/session` with `FAKE_TOKENS=1` | Full contract response without a key |
| B5 | Real token creation, upstream error mapping | With a real key, a token is returned; "verify at build time" items in 4.5 and 4.6 resolved and written in the README |
| B6 | Rate limit, CORS, logging, README | All tests pass; README has setup, run, test and env table |

## 5. Frontend

### 5.1 Stack

- Next.js (current stable, App Router), React, TypeScript in strict mode, npm
- Before writing Next.js code, read the version-matched docs bundled in `node_modules/next/dist/docs/`
- `@google/genai` for the Live connection, in the browser
- Tailwind CSS for styling
- Tests: Vitest for logic, Playwright for one smoke test
- The whole cooking experience is a client component. No server components fetch data; no Next.js API routes (the backend is Python).

### 5.2 Layout

```
frontend/
├── package.json, next.config.ts, .env.example, README.md
├── public/worklets/mic-capture.js
└── src/
    ├── app/                 layout.tsx, page.tsx (welcome), cook/page.tsx
    ├── components/          ConsentScreen, PermissionScreen, CookScreen, StageHeader,
    │                        StageProgress, CameraView, CaptionBar, NextButton,
    │                        MuteButton, StatusBanner, ReviewScreen, DoneScreen
    ├── lib/
    │   ├── api.ts           getStages(), createSession(); honors mock mode
    │   ├── types.ts         TypeScript mirror of API_CONTRACT.md
    │   ├── stageMachine.ts  pure reducer, no browser APIs
    │   ├── liveSession.ts   wraps ai.live.connect; reconnect logic
    │   ├── camera.ts        getUserMedia, frame capture
    │   ├── micCapture.ts    worklet loader, 16 kHz PCM, base64
    │   ├── audioPlayer.ts   24 kHz PCM queue, flush on interrupt, mute
    │   └── wakeLock.ts
    ├── hooks/useCookSession.ts   ties everything together for CookScreen
    └── mocks/               health.json, stages.json, session.json, fakeLive.ts
```

### 5.3 Environment variables

| Name | Default | Meaning |
| --- | --- | --- |
| `BACKEND_URL` | `http://localhost:8000` | Where Next.js rewrites `/api/*` (server-side only) |
| `NEXT_PUBLIC_MOCK` | `0` | `1` uses fixtures and the fake live session |

### 5.4 Screens and flow

```
Welcome → Consent → Permissions → Cook (6 stages) → Done
```

1. **Welcome.** Name, one-line description, the ingredient and tool list (from `/api/stages`), a Start button.
2. **Consent.** The safety and privacy copy from section 6, an "I am 18 or older" checkbox, and an "I understand, start" button that is disabled until the box is ticked. Nothing touches the camera or mic before this tap.
3. **Permissions.** The Start tap calls `getUserMedia` for camera and mic, creates and resumes the `AudioContext`, and requests the wake lock, all inside the tap handler (required by iPhone Safari). If denied, show how to enable it in browser settings and a Retry button.
4. **Cook.** One screen for all six stages:
   - Full-screen live camera preview.
   - Top: stage progress (6 dots), stage title, phone position hint.
   - Middle overlay: the checklist for `gather`; for `move_phone`, a framing guide (a circle outline to fit the pan in) and the heat and splatter reminder.
   - Bottom: caption bar with the coach's latest sentence, a large Next button with that stage's `next_label`, a mute button, a connection status dot.
   - Buttons are at least 56 px tall and usable with a knuckle. High contrast. No text smaller than 18 px on this screen.
5. **Done.** The coach's "one thing to try next time" as text (from the captions of the review stage), a "Cook again" button, and an End button. Ending closes the connection, stops all camera and mic tracks and releases the wake lock.

There is no Back button between stages in version 1. Reloading the page restarts from Welcome.

### 5.5 Stage machine

`stageMachine.ts` is a pure reducer with no browser dependencies.

State: `{ stage: StageId | "done", changedBy: "user" | "model" | null }`

Events:

- `USER_NEXT`: advance one stage. From `review`, go to `done`.
- `MODEL_NEXT { from_stage }`: advance only if `from_stage === stage`. Otherwise no change, flagged as rejected.

Side effects, done by `useCookSession`, not by the reducer:

- After `USER_NEXT`: send `stage_messages[newStage]` to the model as text. If the new state is `done`, send `[APP] The user ended the session. Say a short goodbye.`, wait for the turn to finish (at most 5 seconds), then close.
- After `MODEL_NEXT`: reply with the tool response from API_CONTRACT.md section 5.
- Ignore a second advance of either kind within 1.5 seconds of the last one, so a tap and a model call at the same moment move one stage, not two.
- On every stage change: brief visual flash of the new title and a short vibration where supported.

### 5.6 Live session

Confirmed connection pattern:

```ts
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: session.token, httpOptions: { apiVersion: session.api_version } });
const live = await ai.live.connect({
  model: session.model,
  config: session.live_config,
  callbacks: { onopen, onmessage, onerror, onclose },
});
```

Sending:

| What | Call |
| --- | --- |
| Mic audio | `live.sendRealtimeInput({ audio: { data: base64, mimeType: "audio/pcm;rate=16000" } })` |
| Camera frame | `live.sendRealtimeInput({ video: { data: base64, mimeType: "image/jpeg" } })` |
| App text (kickoff, stage messages) | `live.sendRealtimeInput({ text })` |
| Tool reply | `live.sendToolResponse({ functionResponses: [...] })` |

**Verify at build time:** that text sent with `sendRealtimeInput({ text })` reliably triggers a reply on `gemini-4-live`. If not, use `sendClientContent` with a completed user turn.

Receiving, in `onmessage`:

| Message part | Action |
| --- | --- |
| `serverContent.modelTurn.parts[].inlineData` (audio) | Queue in `audioPlayer` |
| `serverContent.interrupted` | `audioPlayer.flush()` immediately. This is how "stop talking when the user speaks" works. |
| `serverContent.outputTranscription.text` | Append to the caption bar; start a new caption on `turnComplete` |
| `toolCall.functionCalls[]` | For `next_stage`, dispatch `MODEL_NEXT` and reply. Reply to unknown names with `{ ok: false }`. |
| `sessionResumptionUpdate` | If `resumable` and `newHandle`, store the handle in memory |
| `goAway` | Start a planned reconnect now |

Reconnect:

- Triggers: `goAway`; `onclose` or `onerror` not caused by the user ending; 2 minutes before `expires_at`; the page becoming visible again after being hidden with a dead socket.
- Steps: show "Reconnecting…", `POST /api/session` with the current stage and the stored handle, connect, send `kickoff_text`, resume media.
- If connecting with a handle fails, retry once without it.
- Back off 1 s, 2 s, 4 s. After 3 failures show "Connection lost" with a Retry button. The camera preview, stage and Next button keep working throughout, so the user is never stuck.
- The mic and camera streams stay open across reconnects. Only the socket is replaced.

Known limits that shape this (from Google's docs):

- A connection lasts about 60 minutes; `goAway` arrives before it ends.
- 120 seconds without client input closes the connection. The 1-per-second frames prevent this while the page is visible.
- Resumption handles last about 2 hours on `gemini-4-live`.

### 5.7 Media

**Camera** (`camera.ts`)

- `getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`
- Preview in a `<video playsInline muted autoPlay>` element.
- Once per second, draw the frame to a canvas scaled so the long edge is 768 px, export JPEG at quality 0.7, strip the data-URL prefix, send. Never send more than 1 frame per second (the API's stated maximum).
- Pause sending while the page is hidden.

**Microphone** (`micCapture.ts`, `public/worklets/mic-capture.js`)

- An `AudioWorkletProcessor` receives mic samples at the context's rate, resamples to 16 kHz mono, converts to 16-bit little-endian PCM and posts chunks of about 100 ms.
- The main thread base64-encodes each chunk and sends it.
- Echo cancellation must be on (see constraints above). The phone is on speaker next to the mic; without it the coach interrupts itself.
- The mic is never muted by the mute button.

**Playback** (`audioPlayer.ts`)

- Model audio is 24 kHz, 16-bit PCM. Decode each chunk into an `AudioBuffer` and schedule it back to back on one `AudioContext` through one `GainNode`.
- `flush()` stops every scheduled source and resets the schedule clock.
- `setMuted(true)` sets gain to 0. Captions keep updating while muted.
- The `AudioContext` is created and resumed in the consent tap. On `visibilitychange` back to visible, call `resume()` again.

**Wake lock** (`wakeLock.ts`)

- `navigator.wakeLock.request("screen")` after the consent tap. Request it again whenever the page becomes visible. If unsupported, show a one-line tip to turn off auto-lock.

### 5.8 Mock mode

With `NEXT_PUBLIC_MOCK=1`:

- `api.ts` returns the JSON fixtures.
- `liveSession.ts` uses `mocks/fakeLive.ts`, which has the same interface as the real session and plays a script: emits a caption every few seconds, emits `next_stage` for the current stage after 8 seconds, echoes an "interrupted" event when asked by a test, and can simulate a drop via `window.__fakeLive.drop()`.
- Camera and mic are still real, so the whole UI can be built and tested with no backend and no key.

This is how the frontend agent works before the backend exists.

### 5.9 Browser requirements

Supported: current iPhone Safari and current Android Chrome. Portrait only.

| Issue | Handling |
| --- | --- |
| Camera and mic need a secure origin | Use HTTPS on a phone (section 8) |
| iPhone blocks audio until a tap | Create and resume `AudioContext` in the consent tap |
| iPhone pauses video without `playsInline` | Always set it |
| iPhone suspends audio and camera when the tab is hidden or the phone locks | Wake lock; on return, resume audio and reconnect if the socket died |
| Rear camera selection differs | `facingMode: { ideal: "environment" }`, never `exact` |
| In-app browsers (Instagram, etc.) often block the camera | Detect missing `mediaDevices` and show "Open in Safari or Chrome" |
| Notch and home bar | `viewport-fit=cover` and safe-area padding on the bottom controls |

### 5.10 Frontend tests

- Vitest: `stageMachine` (every transition, stale `from_stage` rejected, `review` to `done`, double-advance guard); PCM helpers (resample length, Int16 conversion, base64 round trip); `api.ts` error mapping.
- Playwright, mock mode, Chromium with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`, mobile viewport: Welcome → Consent (button disabled until the box is ticked) → Cook; tap Next through all six stages to Done; separately, wait for the fake model to advance a stage; simulate a drop and see "Reconnecting…" then recovery.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all pass.

### 5.11 Frontend milestones

| # | Deliver | Accept when |
| --- | --- | --- |
| F1 | Next.js skeleton, types, fixtures, `api.ts` with mock mode, lint, tests | `npm run build` passes; fixtures match the contract |
| F2 | Welcome, Consent, Permissions; camera preview; wake lock | On a phone, rear camera shows after consent |
| F3 | Stage machine and Cook screen with Next buttons, in mock mode | All six stages reachable by tapping; Playwright smoke test passes |
| F4 | Mic capture, audio player, frame capture | Unit tests pass; fake session receives frames and audio chunks |
| F5 | Real `liveSession` with tool handling, captions, barge-in, mute | With the real backend: the coach speaks, reacts to the camera, stops when interrupted, and advances a stage by itself |
| F6 | Reconnect, error states, Done screen, README | Airplane-mode toggle mid-cook recovers on the same stage |

## 6. Safety and privacy

Exact copy for the Consent screen:

> **Before we start**
>
> - Your camera and microphone are sent live to Google's Gemini service so the coach can see and hear you. This app runs on Google's free tier, which means Google can use what you send to improve its products. Don't show or say anything private.
> - This app is for adults, 18 or older.
> - Keep your phone away from heat and splatter.
> - The coach does not watch for fire or injury. You are in charge of your kitchen. Never leave a hot pan unattended.
> - The coach can be wrong. Before you eat, check for yourself that no liquid egg remains.

Other rules:

- No camera or mic access, and no call to `/api/session`, before the consent tap.
- Nothing is recorded or stored by this app: no video, audio, transcripts, analytics or cookies. The resumption handle and captions live in memory only.
- The `move_phone` stage repeats the heat and splatter reminder on screen.
- The coach never declares food safe (prompt hard rule 5). The `cook` and `review` screens show "Check that no liquid egg remains" as fixed text.
- The API key never reaches the browser. Tokens are single use, short lived and locked to this app's configuration.

## 7. Errors and edge cases

| Situation | Behavior |
| --- | --- |
| Camera or mic denied | Permissions screen with instructions and Retry |
| No rear camera | Use any camera |
| `/api/session` returns `rate_limited` or `upstream_quota` | Show the `message`, and a Retry button enabled after `retry_after_seconds` |
| `/api/session` unreachable | "Can't reach the coach. Check your connection." with Retry |
| Token expires before connecting | Request a new session once, automatically |
| Socket drops mid-cook | Reconnect flow (5.6); UI and Next button stay usable |
| Coach silent for a long time | Not detected in version 1; the user can speak or tap Next |
| Coach calls `next_stage` for the wrong stage | Rejected response; no stage change |
| Coach and user advance at the same moment | Double-advance guard (5.5) |
| View is steamy, dark or badly angled | Coach says so and asks (prompt hard rule 4) |
| Tab hidden or phone locked | Frames pause; on return resume audio, re-acquire wake lock, reconnect if needed |
| Page reload | Restarts from Welcome |
| Browser unsupported | "Open in Safari or Chrome" message |

## 8. Local development

Two terminals:

```bash
cd backend && uvicorn app.main:app --reload --port 8000
```

```bash
cd frontend && npm run dev
```

The frontend proxies the API so the browser sees one origin and CORS is not involved:

```ts
// next.config.ts
async rewrites() {
  return [{ source: "/api/:path*", destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/api/:path*` }];
}
```

On a real phone the camera needs HTTPS. Either:

- `npm run dev:https` (`next dev --experimental-https -H 0.0.0.0`), then open `https://<computer-LAN-address>:3000` on the phone and accept the certificate warning; or
- a tunnel such as `cloudflared tunnel --url http://localhost:3000`.

Because of the rewrite, only the frontend port needs to be reachable from the phone.

Working without the other half:

- Frontend without backend: `NEXT_PUBLIC_MOCK=1`.
- Backend without a key: `FAKE_TOKENS=1`.

## 9. Integration checklist

Run after B6 and F6, on one iPhone and one Android phone, with a real key:

1. Welcome → Consent → camera preview from the rear camera.
2. Coach greets within a few seconds of starting.
3. Hold up an egg: the coach mentions it without being asked.
4. Talk over the coach: it stops within about half a second.
5. Mute: voice stops, captions continue.
6. Coach advances `gather` → `whisk` by itself when everything is visible.
7. Tap Next: the coach switches to the new stage's instructions.
8. Toggle airplane mode for 10 seconds: "Reconnecting…", then the coach says it is back, same stage.
9. Leave it running 5 minutes with video: the session does not end (compression works).
10. Lock and unlock the phone: audio and coaching resume.
11. Cook real eggs end to end. Note what the coach missed or said too late; tune `backend/app/coach/prompt.py`.

## 10. Deployment

Not designed yet, by decision. Hosting (Vercel or other) is chosen after the app works locally. Constraints any choice must meet: HTTPS, `BACKEND_URL` and `ALLOWED_ORIGINS` set per environment, the API key only in the backend's secret store, and a rate limit that still works if the backend runs as more than one instance.

## 11. Risks and open items

From the product spec:

- The model may miss fast changes in the pan. Mitigation: proactive video, hard rule 7, fixed on-screen reminder. To be measured in real cooks.
- A talkative coach may use up free limits sooner. See below.
- Steam, glare and phone angle may hide the eggs. Mitigation: framing guide in `move_phone`, hard rule 4.

Found while checking Google's docs (December 22, 2026):

- **Free-tier limits depend on the model.** Google's rate-limit page lists `gemini-4-live` on the free tier with requests per minute "Not set", requests per day "Not set", and 65,000 tokens per minute. `gemini-live-1` is far tighter: 5 requests per minute, 20 per day, 5 concurrent sessions. So stay on `gemini-4-live` for testing. Not documented: the concurrent-session cap for `gemini-4-live`, and whether a "request" is a connection or a message. The tokens-per-minute cap is shared by everyone using the same key, so several testers cooking at once may hit it; test with two phones before a test day.
- **Video sessions end after about 2 minutes without context compression.** Compression is on in the config; integration step 9 proves it.
- `gemini-live-1` is Google's recommended production voice model and also supports proactive video. If `gemini-4-live` disappoints in real cooks, switching is one env var (`GEMINI_LIVE_MODEL`); note that its resumption state is dropped after 1 hour.
- Items marked **Verify at build time** in sections 4.5, 4.6 and 5.6 could not be confirmed from the docs and must be settled against the installed SDKs.
- Recommended camera resolution is not documented; 768 px long edge is a starting value to tune.
