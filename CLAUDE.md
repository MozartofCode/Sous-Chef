# Sous-Chef

A mobile web app that talks a complete beginner through scrambled eggs, watching through the phone camera and speaking through the Gemini Live API.

## Read first

1. `docs/PRODUCT_SPEC.md`: what the product does. Do not change it.
2. `docs/TECH_SPEC.md`: how it is built. Follow it.
3. `docs/API_CONTRACT.md`: the only interface between the two halves.

## Two lanes

| Folder | Stack | Agent |
| --- | --- | --- |
| `frontend/` | Next.js, TypeScript, npm | frontend agent |
| `backend/` | Python, FastAPI | backend agent |

Two agents work at the same time. To keep them from colliding:

- Edit only your own folder. If you are in `frontend/`, never touch `backend/`, and the reverse.
- No shared code, no root `package.json`, no workspace tooling.
- Commit only your own folder: `git add frontend` or `git add backend`. Never `git add -A` or `git add .` from the root.
- Contract first: if you need an API change, edit `docs/API_CONTRACT.md` in a commit that touches nothing else, then change code. Do not work around the contract.
- Do not wait for the other half. Frontend uses `NEXT_PUBLIC_MOCK=1`; backend uses `FAKE_TOKENS=1`.

## Rules that are never broken

- `GEMINI_API_KEY` lives only in `backend/.env`. It is never committed, logged, or sent to the browser.
- The browser connects to Gemini with a single-use temporary token. Audio and video never pass through the backend.
- No server storage, no accounts, no analytics, no recording.
- No camera or mic access before the user accepts the consent screen.
- Every stage has a Next button.
- Coach rules (enforced in the prompt, backed by fixed UI text): one instruction at a time; under 15 words per sentence while the heat is on; explain cooking words; if the view is unclear, say so and ask, never guess; never declare food safe.
- Scope is version 1 only. Not included: accounts, other recipes, a custom vision model, a skill map, deployment setup.

## Working practices

- Check current official docs before writing code against the Gemini Live API or Next.js. Items marked "Verify at build time" in the tech spec must be settled against the installed SDK, with the finding written in that folder's README.
- Work through your folder's milestones in order (TECH_SPEC.md 4.10 or 5.11). Run lint and tests before each commit.
- Model names and config values come from backend env vars and the session response. The frontend never hard-codes a model name or prompt text.
