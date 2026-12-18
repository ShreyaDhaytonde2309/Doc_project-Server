# Doc Assistant Server

REST API for **Doc Assistant**, a retrieval-augmented generation (RAG) app that lets a team upload company documents and ask questions about them. Answers are grounded in the uploaded files and come with citations that point back to the exact excerpts used.

The web client lives in [Doc_project-Client](https://github.com/ShreyaDhaytonde2309/Doc_project-Client).

## Features

- **Document ingestion** for PDF, DOCX, PPTX, XLSX and HTML files, with extension and file-signature validation
- **Background processing queue** that extracts text (with OCR for embedded images), chunks it, runs content moderation and embeds it into ChromaDB
- **Grounded Q&A** that retrieves the best chunks from each document, answers only from them, flags conflicting sources and returns ranked citations
- **Document management** with versioned storage, in-browser viewing (PPTX is converted to PDF), downloads and per-version deletion
- **Role-based access** for admins (upload and delete) and employees (browse and ask), using JWT in an `httpOnly` cookie
- **Safeguards**: login rate limiting, OpenAI moderation on uploaded content, request validation and consistent JSON error responses

## Tech stack

| Area | Technology |
|---|---|
| Runtime | Node.js, TypeScript, Express 5 |
| Metadata and users | SQLite via better-sqlite3 |
| Vector store | ChromaDB |
| LLM and embeddings | OpenAI through LangChain (`gpt-4o-mini`, `text-embedding-3-small`) |
| Moderation | OpenAI `omni-moderation-latest` |
| Parsing | officeparser (with tesseract.js OCR), LibreOffice for PPTX to PDF |
| Auth | jsonwebtoken, bcryptjs, cookie-parser |
| Testing | Vitest, Supertest |

## How it works

### Ingestion

```mermaid
flowchart LR
    A[Admin uploads files] --> B[Validate type and signature]
    B --> C[Store file and record as pending]
    C --> D[Processing queue]
    D --> E[Extract text and OCR]
    E --> F[Chunk by page, slide or sheet]
    F --> G[Moderate content]
    G --> H[Embed and store in ChromaDB]
    H --> I[Mark processed]
```

Uploads return immediately. Each document moves through `pending`, then `processed` or `failed`, and a failed document carries a readable error message. At most two documents are processed at a time, and failed documents can be retried.

### Question answering

```mermaid
flowchart LR
    Q[Employee question] --> R[Retrieve best chunks per document]
    R --> P[Build grounded prompt]
    P --> L[Chat model with structured output]
    L --> C[Answer with ranked citations]
```

The model returns its answer together with the excerpts it used. Citations are deduplicated per document and ranked by match percentage.

## Getting started

### Prerequisites

- Node.js 20.9 or newer
- An OpenAI API key
- LibreOffice (optional, only needed to preview PPTX files as PDF)

### Install and run

```bash
git clone https://github.com/ShreyaDhaytonde2309/Doc_project-Server.git
cd Doc_project-Server
npm install
cp .env.example .env
```

Fill in `.env` (see below), then start ChromaDB and the API in two terminals:

```bash
npm run chroma
```

```bash
npm run dev
```

The API listens on `http://localhost:4000` by default. Open the client at `http://localhost:3000`.

On first boot, if the `users` table is empty, one admin and one employee account are created from the `ADMIN_*` and `EMPLOYEE_*` variables.

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | yes | Used for embeddings, chat and moderation |
| `CHROMA_URL` | yes | ChromaDB address, for example `http://localhost:8000` |
| `PORT` | yes | Port the API listens on |
| `FRONTEND_ORIGIN` | yes | Allowed CORS origin, for example `http://localhost:3000` |
| `JWT_SECRET` | yes | Secret used to sign the auth cookie |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | yes | Admin account seeded on first boot |
| `EMPLOYEE_USERNAME` / `EMPLOYEE_PASSWORD` | yes | Employee account seeded on first boot |

The server exits at startup with a clear message if a required variable is missing.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the API with nodemon and ts-node |
| `npm start` | Start the API without file watching |
| `npm run chroma` | Start a local ChromaDB server on port 8000, storing data in `./chroma-data` |
| `npm run typecheck` | Type-check the whole project |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage |
| `npm run inspect-store` | Print what is stored in the vector store |

## API

All routes are under the server root. Everything except login requires the auth cookie.

| Method and path | Access | Description |
|---|---|---|
| `POST /api/auth/login` | public | Body: `username`, `password`, optional `rememberMe` and `portal`. Sets the auth cookie. Limited to 5 attempts per 15 minutes per IP |
| `POST /api/auth/logout` | public | Clears the auth cookie |
| `GET /api/auth/me` | signed in | Returns the current `username` and `role` |
| `GET /api/documents` | signed in | Lists document versions with status, chunk count and size |
| `GET /api/documents/:id/view` | signed in | Streams a document for in-browser viewing |
| `GET /api/documents/:id/download` | signed in | Downloads a document |
| `GET /api/documents/by-name/:name/view` and `/download` | signed in | Same, resolved by name to the latest version |
| `DELETE /api/documents/:id` | admin | Deletes one version, its vectors and its stored file |
| `POST /api/ingest` | admin | Multipart upload in the `files` field. Returns `uploaded` and `failed` lists and queues processing |
| `POST /api/ingest/process` | admin | Body: `documentIds`. Re-queues pending or failed documents |
| `POST /api/query` | signed in | Body: `question`. Returns `answer` and `citations` |

Errors are returned as `{ "error": "message" }` with an appropriate status code.

### Limits

| Limit | Value |
|---|---|
| File size | 25 MB |
| Files per upload | 10 |
| Question length | 2000 characters |
| Concurrent document processing | 2 |
| Chunk size and overlap | 1000 and 150 characters |
| Retrieval | top 4 chunks per document, interleaved by document and capped at 8 (or 2 per document when there are more than 4 documents) |

## Project structure

```
server.ts                  Express app entry point
src/
├── routes/                Route definitions per area
├── controllers/           Request handlers (auth, documents, ingest, query)
├── middleware/            auth, CORS, upload, login rate limit, validation, error handler
├── pipeline/              extraction, chunking, embeddings, vector store, RAG
├── lib/                   database, auth, document store, queue, moderation, helpers
├── constants/             Limits, models, prompts, messages, schemas and other constants
└── types/                 Shared TypeScript types
tests/                     Vitest suites mirroring src
scripts/                   Developer utilities
patches/                   patch-package fix for officeparser OCR error handling
```

## Data and security notes

- Runtime data (`storage/`, `tmp-uploads/`, `data/`, `chroma-data/`) is created locally and excluded from Git, as is `.env`.
- The auth cookie is `httpOnly` and `sameSite=lax`, and it is `secure` when `NODE_ENV=production`.
- `.npmrc` sets `legacy-peer-deps=true` because an optional LangChain community peer dependency conflicts with the pinned `zod` version.
- Use a long random `JWT_SECRET` and change the seeded account passwords outside local development.

## Contributing

Work happens on short-lived branches named `feature/<area>` or `docs/<topic>` and lands on `main` through pull requests. Run `npm run typecheck` and `npm test` before opening one.
