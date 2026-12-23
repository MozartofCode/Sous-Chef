# API contract

This file is the only interface between `frontend/` and `backend/`. Both agents build against it.

**Rule:** if either side needs a change here, change this file first, in its own commit, then change code. Never work around the contract in code.

- Base URL in local development: `http://localhost:8000`
- The frontend calls relative paths (`/api/...`). Next.js rewrites them to the backend (see TECH_SPEC.md section 8).
- All bodies are JSON, UTF-8. All field names are `snake_case`, **except** everything inside `live_config`, which is `camelCase` because the browser passes it unchanged to the `@google/genai` SDK.
- All timestamps are ISO 8601 UTC, for example `2026-12-22T20:15:00Z`.

## 1. Stage ids

Fixed, ordered. Both sides hard-code this order.

| Order | `id` | Title shown to user | Heat on |
| --- | --- | --- | --- |
| 1 | `gather` | Gather | no |
| 2 | `whisk` | Crack and whisk | no |
| 3 | `move_phone` | Move phone | no |
| 4 | `melt_butter` | Melt butter | yes |
| 5 | `cook` | Cook | yes |
| 6 | `review` | Plate and review | no |

After `review` comes the terminal state `done`. `done` is a frontend state only. It is never sent to the backend as a stage.

## 2. `GET /api/health`

Response `200`:

```json
{ "status": "ok", "model": "gemini-4-live", "version": "0.1.0" }
```

## 3. `GET /api/stages`

Static content for the UI. Safe to cache for the life of the page.

Response `200`:

```json
{
  "recipe": {
    "title": "Fluffy scrambled eggs",
    "ingredients": ["2 eggs", "A pinch of salt", "1 tablespoon butter"],
    "tools": ["Nonstick pan", "Spatula", "Bowl", "Fork"],
    "heat": "Medium"
  },
  "stages": [
    {
      "id": "gather",
      "order": 1,
      "title": "Gather",
      "phone_position": "On the counter, facing your workspace",
      "user_hint": "Put everything where the camera can see it.",
      "checklist": ["Eggs", "Butter", "Salt", "Bowl", "Pan", "Spatula", "Fork"],
      "heat_on": false,
      "next_label": "I have everything"
    }
  ]
}
```

`stages` always contains all six stages in order. Every stage has every field. `checklist` is an empty array when a stage has none. `next_label` is the text on that stage's Next button.

## 4. `POST /api/session`

Issues one temporary token and the full configuration for one Gemini Live connection. The frontend calls this once per connection: at start, and again for every reconnect.

Request:

```json
{
  "stage": "gather",
  "resume_handle": null
}
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `stage` | stage id | yes | The stage the app is on right now |
| `resume_handle` | string or null | no | Latest session resumption handle from Gemini, if reconnecting |

Response `200`:

```json
{
  "token": "auth_tokens/abc123",
  "expires_at": "2026-12-22T20:45:00Z",
  "new_session_expires_at": "2026-12-22T20:16:00Z",
  "model": "gemini-4-live",
  "api_version": "v1beta",
  "live_config": {
    "responseModalities": ["AUDIO"],
    "systemInstruction": "…full coach prompt…",
    "tools": [
      {
        "functionDeclarations": [
          {
            "name": "next_stage",
            "description": "…",
            "parameters": {
              "type": "OBJECT",
              "properties": {
                "from_stage": { "type": "STRING", "enum": ["gather", "whisk", "move_phone", "melt_butter", "cook", "review"] },
                "reason": { "type": "STRING" }
              },
              "required": ["from_stage", "reason"]
            }
          }
        ]
      }
    ],
    "speechConfig": { "voiceConfig": { "prebuiltVoiceConfig": { "voiceName": "Kore" } } },
    "proactivity": { "proactiveAudio": true, "proactiveVideo": true },
    "realtimeInputConfig": { "turnCoverage": "TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO" },
    "contextWindowCompression": { "slidingWindow": {} },
    "sessionResumption": {},
    "outputAudioTranscription": {}
  },
  "kickoff_text": "[APP] Session started. Current stage: gather. …",
  "stage_messages": {
    "gather": "[APP] Current stage: gather. …",
    "whisk": "[APP] Current stage: whisk. …",
    "move_phone": "[APP] Current stage: move_phone. …",
    "melt_butter": "[APP] Current stage: melt_butter. …",
    "cook": "[APP] Current stage: cook. …",
    "review": "[APP] Current stage: review. …"
  }
}
```

| Field | Meaning |
| --- | --- |
| `token` | Temporary token. The browser uses it as the `apiKey` of the `@google/genai` client. Single use. |
| `expires_at` | After this, the live connection can no longer send messages. Frontend reconnects before then. |
| `new_session_expires_at` | The token must be used to open a connection before this time (about 1 minute). |
| `model`, `api_version` | Passed to the SDK as given. The frontend never hard-codes a model name. |
| `live_config` | Passed **unchanged** as `config` to `ai.live.connect`. When `resume_handle` was sent, `sessionResumption` is `{ "handle": "<that handle>" }`. |
| `kickoff_text` | The frontend sends this as text immediately after the connection opens. It differs for a fresh start and a reconnect. |
| `stage_messages` | The text the frontend sends when the stage changes because the user tapped Next. One entry per stage id. |

The frontend treats `live_config`, `kickoff_text` and `stage_messages` as opaque. It does not read or edit the prompt.

## 5. The `next_stage` tool (model to app)

Declared by the backend inside `live_config.tools`. Handled by the frontend.

The model calls `next_stage({ from_stage, reason })` when it sees the current stage's exit condition.

Frontend rules:

1. If `from_stage` equals the app's current stage, advance one stage and reply with the success response.
2. If it does not match (a stale or repeated call), do not advance. Reply with the rejected response.
3. A call with `from_stage: "review"` moves the app to `done`.

Success response, sent with `sendToolResponse`:

```json
{
  "id": "<functionCall.id>",
  "name": "next_stage",
  "response": {
    "ok": true,
    "current_stage": "whisk",
    "instruction": "<stage_messages.whisk>"
  }
}
```

Rejected response:

```json
{
  "id": "<functionCall.id>",
  "name": "next_stage",
  "response": {
    "ok": false,
    "current_stage": "cook",
    "instruction": "The app is already on stage cook. Continue coaching that stage."
  }
}
```

When the app reaches `done`, `current_stage` is `"done"` and `instruction` is `"The session is finished. Say a short goodbye."`

## 6. Errors

Every non-2xx response has this shape:

```json
{ "error": { "code": "rate_limited", "message": "Too many sessions. Try again in a few minutes.", "retry_after_seconds": 120 } }
```

`message` is safe to show to the user. `retry_after_seconds` is present only for `rate_limited` and `upstream_quota`.

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | Bad JSON, unknown stage id |
| 429 | `rate_limited` | This client asked for too many sessions |
| 429 | `upstream_quota` | Google's free limit is used up |
| 502 | `upstream_error` | Google's token call failed for another reason |
| 500 | `internal_error` | Anything else |

## 7. Mock fixtures

The frontend keeps fixtures at `frontend/src/mocks/` that match sections 2 to 4 exactly:

- `health.json`, `stages.json`, `session.json`

With `NEXT_PUBLIC_MOCK=1` the frontend serves these instead of calling the backend, and replaces the Gemini connection with a scripted fake (see TECH_SPEC.md section 5.8). The backend has a test that validates its real responses against the same field list, so the two cannot drift silently.
