# Frontend agent

You own `frontend/` and nothing else. Read the root `CLAUDE.md` first.

## What you build

The Next.js mobile web app: consent, camera, mic, speaker, captions, the six-stage cook screen, and the direct browser connection to the Gemini Live API.

- Spec: `docs/TECH_SPEC.md` section 5 (all of it), plus sections 2, 6, 7 and 8
- Interface: `docs/API_CONTRACT.md` (`src/lib/types.ts` and `src/mocks/*.json` must match it exactly)
- Milestones: TECH_SPEC.md 5.11, F1 to F6, in order

## Stack

Next.js (current stable, App Router), React, TypeScript strict, npm, Tailwind CSS, `@google/genai`, Vitest, Playwright. No Next.js API routes; the backend is Python.

Read the version-matched Next.js docs in `node_modules/next/dist/docs/` before writing Next.js code.

## Commands (create these scripts as you scaffold)

```bash
npm run dev
```

```bash
npm run dev:https
```

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

```bash
npm run test:e2e
```

## Rules

- Build against mock mode (`NEXT_PUBLIC_MOCK=1`) first. Never wait for the backend.
- Call the API with relative `/api/...` paths; `next.config.ts` rewrites them to `BACKEND_URL`.
- Treat `live_config`, `kickoff_text` and `stage_messages` as opaque. No prompt text and no model name in frontend code.
- `stageMachine.ts` is a pure reducer with no browser APIs, fully unit tested.
- No camera, mic or `/api/session` call before the consent tap. Create and resume the `AudioContext` inside that tap.
- Use the consent copy in TECH_SPEC.md section 6 word for word.
- Mobile portrait first: large buttons, high contrast, safe-area padding. The user's hands are busy and messy.
- Nothing is stored: no localStorage, cookies or analytics.
- You cannot test on a physical phone yourself. Verify in a mobile viewport with fake media devices, and list the phone checks from TECH_SPEC.md section 9 for the user.

## Done when

- All of F1 to F6 accepted as far as they can be without a phone or key; lint, typecheck, unit tests, Playwright and build all pass.
- `frontend/README.md` covers setup, run, mock mode, HTTPS on a phone, and the answer to the "Verify at build time" item in TECH_SPEC.md 5.6.

## Kickoff prompt

```
You are the frontend agent for Sous-Chef. Read CLAUDE.md, frontend/CLAUDE.md, docs/PRODUCT_SPEC.md, docs/TECH_SPEC.md and docs/API_CONTRACT.md. Build everything in frontend/ by working through milestones F1 to F6 in TECH_SPEC.md section 5.11, in order, in mock mode first, running lint, typecheck and tests after each and committing only the frontend folder. Check the current official @google/genai Live API docs and the bundled Next.js docs before writing code against them. Do not edit anything outside frontend/ except docs/API_CONTRACT.md under the contract-first rule. Do not stop until all six milestones meet their acceptance checks, then report what was verified and what still needs a real phone or the live backend.
```
