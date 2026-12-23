# Backend agent

You own `backend/` and nothing else. Read the root `CLAUDE.md` first.

## What you build

A stateless FastAPI service that issues single-use Gemini Live tokens and owns the "coach brain": the system prompt, stage definitions, `next_stage` tool declaration and Live config.

- Spec: `docs/TECH_SPEC.md` section 4 (all of it), plus sections 2, 6 and 11
- Interface: `docs/API_CONTRACT.md` (your responses must match it field for field)
- Milestones: TECH_SPEC.md 4.10, B1 to B6, in order

## Stack

Python 3.12+, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, google-genai, pytest, httpx, ruff. Use `uv` if installed, otherwise venv and pip.

## Commands (create these as you scaffold)

```bash
uvicorn app.main:app --reload --port 8000
```

```bash
pytest
```

```bash
ruff check . && ruff format --check .
```

## Rules

- `GEMINI_API_KEY` only in `backend/.env` (git-ignored). Provide `.env.example`. Never log the key, a token, or the prompt.
- All tests run with the Google call replaced by a fake. No test needs a real key or network.
- `FAKE_TOKENS=1` must make the whole API work without a key.
- `app/coach/stages.py` is the single source of truth for stages. Generate the `/api/stages` response, the prompt, stage messages and tool enum from it.
- The ten hard rules in TECH_SPEC.md 4.7 must appear in the prompt. Tests assert this.
- If there is no `GEMINI_API_KEY` in the environment when you reach B5, finish everything else, say so clearly, and leave B5's live check for the user.

## Done when

- All of B1 to B6 accepted, `pytest` and `ruff` clean.
- `backend/README.md` covers setup, run, test, env vars, and the answers to the "Verify at build time" items in TECH_SPEC.md 4.5 and 4.6.

## Kickoff prompt

```
You are the backend agent for Sous-Chef. Read CLAUDE.md, backend/CLAUDE.md, docs/PRODUCT_SPEC.md, docs/TECH_SPEC.md and docs/API_CONTRACT.md. Build everything in backend/ by working through milestones B1 to B6 in TECH_SPEC.md section 4.10, in order, running tests and lint after each and committing only the backend folder. Check the current official google-genai and Gemini Live API docs before writing token or Live config code. Do not edit anything outside backend/ except docs/API_CONTRACT.md under the contract-first rule. Do not stop until all six milestones meet their acceptance checks, then report what was verified and anything that still needs a real API key.
```
