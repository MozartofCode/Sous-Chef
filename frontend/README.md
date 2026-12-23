# Sous-Chef frontend

The Next.js app that runs on the phone: consent, camera, mic, speaker, captions, the six-stage cook screen, and the direct browser connection to the Gemini Live API.

Specs: [product](../docs/PRODUCT_SPEC.md), [tech](../docs/TECH_SPEC.md) (section 5), [API contract](../docs/API_CONTRACT.md).

## Setup

Needs Node 20.19 or later.

```bash
npm install
```

```bash
cp .env.example .env.local
```

| Name | Default | Meaning |
| --- | --- | --- |
| `BACKEND_URL` | `http://localhost:8000` | Where Next.js rewrites `/api/*`. Server side only. |
| `NEXT_PUBLIC_MOCK` | `0` | `1` uses fixtures and a scripted fake coach. Read at build time. |

## Run

With the backend running on port 8000:

```bash
npm run dev
```

Without a backend or an API key (mock mode):

```bash
npm run dev:mock
```

Open `http://localhost:3000`. The app is built for a phone in portrait; use your browser's mobile viewport on a computer.

## Mock mode

`NEXT_PUBLIC_MOCK=1` changes two things and nothing else:

- `src/lib/api.ts` returns the fixtures in `src/mocks/*.json` instead of calling the backend. `stages.json` is a copy of the real backend's `/api/stages` response (taken December 22, 2026).
- `src/lib/liveSession.ts` opens `src/mocks/fakeLive.ts` instead of a Gemini connection. The fake coach writes a caption every few seconds (it has no voice) and calls `next_stage` for the current stage after 8 seconds.

The camera and mic are still real. On a computer with no webcam, add `?fakecam` to the address (`http://localhost:3000/?fakecam`) to get a painted countertop instead. That switch exists only in mock mode.

The fake coach can be driven from the browser console:

| Call | Effect |
| --- | --- |
| `__fakeLive.drop()` | Kills the socket, as if the network dropped |
| `__fakeLive.failNextConnects(3)` | Makes the next 3 connection attempts fail ("Connection lost") |
| `__fakeLive.interrupt()` | Emits an "interrupted" event |
| `__fakeLive.setAutoAdvance(false)` | Stops the fake coach advancing stages by itself |
| `__fakeLive.callNextStage("gather")` | Calls `next_stage` with any `from_stage`, to test stale calls |
| `__fakeLive.stats` | Counts of frames and audio chunks received, texts and tool responses sent |

## HTTPS on a phone

Phones only allow the camera and mic on a secure origin. Either:

```bash
npm run dev:https
```

then open `https://<your-computer's-LAN-address>:3000` on the phone and accept the certificate warning. Or run a tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

Because `/api/*` is rewritten by Next.js, only the frontend port has to be reachable from the phone.

## Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

```bash
npm run test:e2e
```

- `npm test` runs Vitest: the stage machine, PCM helpers, API error mapping, the fixtures against the contract's field lists, and the live session's reconnect logic.
- `npm run test:e2e` builds the app in mock mode into `.next-mock/`, serves it on port 3100 and runs Playwright in Chromium with fake camera and mic at 375 x 812. First run: `npx playwright install chromium`.

## How it is put together

| File | Job |
| --- | --- |
| `src/lib/stageMachine.ts` | Pure reducer. Stale `from_stage` is rejected; a second advance within 1.5 s is ignored. Time arrives on the event, so there is no clock inside. |
| `src/lib/liveSession.ts` | `LiveSession` owns connect, kickoff text, the resume handle and reconnects. `openRealConnection` is the only code that touches `@google/genai`. |
| `src/hooks/useCookSession.ts` | Ties the session, stage machine, camera, mic, player and wake lock to React. |
| `src/lib/camera.ts`, `micCapture.ts`, `audioPlayer.ts`, `pcm.ts`, `wakeLock.ts` | Media. |
| `src/mocks/` | Fixtures matching the contract, and the fake coach. |

`live_config`, `kickoff_text` and `stage_messages` are passed through untouched. There is no model name and no prompt text in this folder. The only fixed app-to-coach strings are the ones the specs dictate: the goodbye request (TECH_SPEC 5.5) and the `next_stage` response instructions (API_CONTRACT section 5).

Nothing is stored: no localStorage, cookies or analytics. Captions and the resume handle live in memory and are gone on reload. A reload, or opening `/cook` directly, goes back to Welcome.

## Verified at build time

Checked against `@google/genai` 3.12.0 and Google's Live API docs on December 22, 2026.

### Sending text (TECH_SPEC 5.6)

**Question:** does text sent with `sendRealtimeInput({ text })` reliably trigger a reply on `gemini-4-live`, or is `sendClientContent` with a completed user turn needed?

**Finding:** the docs name `sendRealtimeInput` as the way to send text to a live session ("Text can be sent using … `sendRealtimeInput` (JavaScript)"), and the installed SDK types it as `LiveSendRealtimeInputParameters.text` ("the realtime text input stream"). The docs do not state in so many words that it triggers a reply, and that could not be tested here without an API key. `sendClientContent({ turns, turnComplete: true })` remains available mid-session on this model as the documented way to send a completed turn.

**Decision:** the app uses `sendRealtimeInput({ text })` for the kickoff text and stage messages, as the tech spec's table says. This is **not yet proven against the live model**. It is integration checklist step 2 ("coach greets within a few seconds") and step 7 ("tap Next: the coach switches"). If either fails with a real key, the fix is one line in `openRealConnection` in `src/lib/liveSession.ts`:

```ts
sendText: (text) => safely(() => live.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true })),
```

### Other things confirmed while there

- Message fields used in `onmessage` match the SDK's `LiveServerMessage`: `serverContent.modelTurn.parts[].inlineData.data`, `serverContent.interrupted`, `serverContent.outputTranscription.text`, `serverContent.turnComplete`, `toolCall.functionCalls[]` (`id`, `name`, `args`), `sessionResumptionUpdate.resumable` / `.newHandle`, `goAway`.
- Temporary tokens work only with API version `v1beta`, used as `apiKey`. The app takes the version from the session response.
- `sendToolResponse({ functionResponses: [{ id, name, response }] })` is the reply shape. No `scheduling` is set, so the default applies.
- `next_stage` is NON_BLOCKING by default on this model (backend README), so the coach may keep talking while the app answers. The reply's `scheduling` is left at the default, `WHEN_IDLE`. If the coach is slow to switch stage in real cooks, try `scheduling: "INTERRUPT"` on the `ok: true` reply.
- The token locks the whole live config, so the browser never edits `live_config`. The resume handle goes to `POST /api/session` as `resume_handle`; "retry without the handle" is a new session request with `null`.
- Video is capped at 1 frame per second by the API; mic audio is `audio/pcm;rate=16000`; model audio is always 24 kHz.

## Differences from the tech spec

- **Mic resampling happens on the main thread, not in the worklet.** The worklet (`public/worklets/mic-capture.js`) posts 100 ms mono chunks at the context's rate; `src/lib/pcm.ts` resamples to 16 kHz and encodes. A worklet file cannot import from `src/`, so doing it there would have meant an untested copy of the maths.
- **The double-advance guard lives in the reducer**, driven by a timestamp on each event, instead of in the hook. It is still pure and is unit tested.
- **The Done screen shows the coach's last three review-stage sentences**, not one. The app cannot tell which sentence is the "one thing to try next time" without reading meaning into the captions.
- `ReviewScreen.tsx` holds the over-the-camera overlays for every stage (checklist, pan guide, plate guide), not a separate screen: review is stage six of the Cook screen.

## Needs a real phone and a real key

Nothing here has run against Gemini or on a physical phone. Run the integration checklist in TECH_SPEC section 9. The items this folder is most exposed on:

1. Rear camera appears after the consent tap on iPhone Safari and Android Chrome.
2. The coach greets within a few seconds (proves the text-sending decision above).
3. The coach's voice plays on iPhone (the `AudioContext` is created inside the consent tap).
4. Talking over the coach stops it within about half a second, and the coach does not interrupt itself through the speaker (echo cancellation).
5. Mute silences the voice and captions continue.
6. The coach calls `next_stage` by itself, and Next makes it switch stage.
7. Airplane mode for 10 seconds: "Reconnecting…", then back on the same stage.
8. Lock and unlock the phone: audio and coaching resume; the screen stays awake while cooking.
9. Safe-area padding looks right around the notch and home bar.
