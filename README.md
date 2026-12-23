# Sous-Chef

A mobile web app that talks a complete beginner through fluffy scrambled eggs, watching through the phone camera.

## Documents

- [Product spec](docs/PRODUCT_SPEC.md): what it does
- [Tech spec](docs/TECH_SPEC.md): how it is built
- [API contract](docs/API_CONTRACT.md): the interface between frontend and backend

## Layout

| Folder | What | Stack |
| --- | --- | --- |
| `frontend/` | The app on the phone | Next.js, TypeScript |
| `backend/` | Temporary tokens and the coach's prompt | Python, FastAPI |

The two folders are built independently, by separate agents, against the API contract. Each has a `CLAUDE.md` with a kickoff prompt.

## Run locally

Once both halves are built:

```bash
cd backend && uvicorn app.main:app --reload --port 8000
```

```bash
cd frontend && npm run dev
```

See the tech spec, section 8, for testing on a real phone.
