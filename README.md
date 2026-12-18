# Doc Assistant Server

![Node.js](https://img.shields.io/badge/Node.js-20.9%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![ChromaDB](https://img.shields.io/badge/ChromaDB-vector%20store-FF6446)
![OpenAI](https://img.shields.io/badge/OpenAI-embeddings%20%2B%20chat-412991?logo=openai&logoColor=white)
![Tests](https://img.shields.io/badge/tests-300%20passing-brightgreen)

REST API for **Doc Assistant**, a retrieval-augmented generation (RAG) app that lets a team upload company documents and ask questions about them in plain language. Answers come only from the uploaded files and include citations that point to the exact excerpts used, so people can check the source instead of trusting a black box.

The web client lives in [Doc_project-Client](https://github.com/ShreyaDhaytonde2309/Doc_project-Client).

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API reference](#api-reference)
- [Document lifecycle](#document-lifecycle)
- [Error handling](#error-handling)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

## Overview

Teams keep policies, handbooks, decks and spreadsheets in many formats, and finding one answer means opening several files. Doc Assistant turns that pile into a searchable knowledge base:

1. An **admin** uploads documents.
2. The server reads them, splits them into chunks, checks the content and stores searchable embeddings.
3. An **employee** asks a question and gets a short answer plus the passages it came from.

If the documents do not cover the question, the assistant says so instead of guessing.

## Features

- **Many formats**: PDF, DOCX, PPTX, XLSX and HTML, validated by extension and file signature
- **Background processing**: uploads return immediately while a queue extracts, moderates and embeds each document
- **OCR**: text inside embedded images and scanned pages is recovered with tesseract.js
- **Structure-aware chunking**: chunks keep their page, slide or sheet and the closest heading, which makes citations precise
- **Grounded answers**: the model answers only from retrieved context, handles greetings, and says plainly when the documents do not cover a question
- **Multi-document aware**: retrieval takes the best chunks from every document, names the source of each point, and calls out conflicting facts between documents
- **Ranked citations**: one citation per document with the excerpt, page, heading and a match percentage
- **Document management**: versioned storage, in-browser viewing (PPTX is converted to PDF), downloads and per-version deletion that also removes the vectors
- **Role-based access**: admins upload and delete, employees browse and ask
- **Safeguards**: OpenAI moderation on uploaded content, login rate limiting, input validation, prompt-injection hardening and consistent JSON errors

## Architecture

```mermaid
flowchart TB
    Client["Web client<br/>(Next.js)"]

    subgraph API["Express API"]
        Auth["Auth<br/>JWT cookie, roles"]
        Docs["Documents<br/>list, view, download, delete"]
        Ingest["Ingest<br/>upload, retry"]
        Query["Query<br/>ask a question"]
        Queue["Processing queue<br/>2 workers"]
    end

    SQLite[("SQLite<br/>users, document records")]
    Files[("Disk<br/>original files")]
    Chroma[("ChromaDB<br/>chunk embeddings")]
    OpenAI["OpenAI<br/>embeddings, chat, moderation"]

    Client --> Auth
    Client --> Docs
    Client --> Ingest
    Client --> Query
    Auth --> SQLite
    Docs --> SQLite
    Docs --> Files
    Docs --> Chroma
    Ingest --> SQLite
    Ingest --> Files
    Ingest --> Queue
    Queue --> OpenAI
    Queue --> Chroma
    Query --> Chroma
    Query --> OpenAI
```

| Store | Holds |
|---|---|
| SQLite (`storage/app.db`) | Users and one record per document version, including status and error message |
| Disk (`storage/files`) | The original uploaded files, named by random id |
| ChromaDB | One embedding per chunk, with its document, page, heading and content hash |

## How it works

### Ingestion

```mermaid
flowchart LR
    A[Admin uploads files] --> B[Validate type and signature]
    B --> C[Check the file can be read]
    C --> D[Store file, record as pending]
    D --> E[Processing queue]
    E --> F[Extract text and OCR]
    F --> G[Chunk by page, slide or sheet]
    G --> H[Moderate content]
    H --> I[Embed and store in ChromaDB]
    I --> J[Mark processed]
```

| Step | What happens |
|---|---|
| Validate | Extension must be supported and the file signature must match (`%PDF-` for PDF, a ZIP header for Office files). Files over 25 MB are rejected |
| Quick read check | The upload route opens the file once without OCR so corrupted or password-protected files are rejected immediately with a clear message |
| Store | The file is copied into `storage/files` under a random name and recorded as `pending`. A duplicate name becomes `name [1].ext`, so versions never overwrite each other |
| Extract | officeparser pulls text, tables, chart data and embedded-image text. PDFs split by page, PPTX by slide and XLSX by sheet |
| Chunk | Text is grouped under its closest heading and split into 1000-character chunks with 150 characters of overlap |
| Moderate | Chunks are screened in batches with OpenAI moderation. Flagged documents fail with the flagged categories |
| Embed | Chunks are embedded in batches and written to ChromaDB tagged with the document name and content hash |
| Finish | The record becomes `processed` with its chunk count, or `failed` with a readable error |

### Answering a question

```mermaid
flowchart LR
    Q[Question] --> R[Top chunks from each document]
    R --> I[Interleave by document]
    I --> P[Grounded prompt with numbered excerpts]
    P --> L[Chat model, strict JSON output]
    L --> C[Answer plus ranked citations]
```

- **Retrieval** searches each document separately (4 chunks each), then interleaves the results so one large document cannot crowd out the others. The merged list is capped at 8 chunks, or 2 per document when more than 4 documents exist.
- **Prompting** numbers every excerpt, groups them under their document name, and tells the model to answer only from that context, to name each contributing document, and to state conflicts between documents instead of picking a winner.
- **Structured output** forces the model to return `answer`, `usedContext` and `usedExcerpts`. Citations are built only from the excerpts the model says it used, so unused context never shows up as a source.
- **Edge cases** are handled in the prompt and the code: greetings get a short friendly reply with no citations, questions the documents do not cover get a specific "not covered" reply, and an empty library returns a clear message.
- **Prompt-injection hardening**: document text and the question are marked as untrusted data in the system message.

## Tech stack

| Area | Technology |
|---|---|
| Runtime and framework | Node.js, TypeScript, Express 5 |
| Users and document records | SQLite through better-sqlite3 |
| Vector store | ChromaDB |
| Embeddings and chat | OpenAI through LangChain (`text-embedding-3-small`, `gpt-4o-mini`) |
| Content moderation | OpenAI `omni-moderation-latest` |
| Parsing and OCR | officeparser with tesseract.js |
| PPTX preview | LibreOffice through libreoffice-convert |
| Auth | jsonwebtoken, bcryptjs, cookie-parser |
| Uploads | multer |
| Tests | Vitest, Supertest |

## Getting started

### Prerequisites

- Node.js 20.9 or newer
- An OpenAI API key
- LibreOffice, only if you want to preview PPTX files in the browser

### Install

```bash
git clone https://github.com/ShreyaDhaytonde2309/Doc_project-Server.git
cd Doc_project-Server
npm install
cp .env.example .env
```

### Configure

Open `.env` and set at least `OPENAI_API_KEY`, `JWT_SECRET` and the four account variables. See [Configuration](#configuration).

### Run

Start ChromaDB in one terminal:

```bash
npm run chroma
```

Start the API in another:

```bash
npm run dev
```

Check that it is up:

```bash
curl http://localhost:4000/
```

```json
{ "message": "RAG Document Q&A Assistant API is running." }
```

On first boot, if no users exist, an admin and an employee account are created from the `ADMIN_*` and `EMPLOYEE_*` variables. Then start the [client](https://github.com/ShreyaDhaytonde2309/Doc_project-Client) on `http://localhost:3000`.

## Configuration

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

The server exits at startup and names the missing variables if any required one is empty.

### Tuning

Limits and models are constants rather than environment variables. Change them in `src/constants`:

| Setting | Default | File |
|---|---|---|
| Max file size | 25 MB | `limits.ts` |
| Files per upload | 10 | `limits.ts` |
| Max question length | 2000 characters | `limits.ts` |
| Concurrent document processing | 2 | `limits.ts` |
| Chunk size and overlap | 1000 and 150 characters | `limits.ts` |
| Chunks per document and overall | 4 and 8 | `limits.ts` |
| Login attempts | 5 per 15 minutes per IP | `limits.ts` |
| OCR timeouts | 20 s to load, 15 s to recognize | `limits.ts` |
| Chat, embedding and moderation models | `gpt-4o-mini`, `text-embedding-3-small`, `omni-moderation-latest` | `models.ts` |
| Auth cookie lifetime | 8 hours | `auth.ts` |

### Scripts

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

## API reference

Everything except login and logout requires the auth cookie. Errors always look like `{ "error": "message" }`.

| Method and path | Access | Description |
|---|---|---|
| `POST /api/auth/login` | public | Sign in and set the auth cookie |
| `POST /api/auth/logout` | public | Clear the auth cookie. Returns `{ "success": true }` |
| `GET /api/auth/me` | signed in | Current user |
| `GET /api/documents` | signed in | List document versions |
| `GET /api/documents/:id/view` | signed in | Stream a document for viewing |
| `GET /api/documents/:id/download` | signed in | Download a document |
| `GET /api/documents/by-name/:name/view` and `/download` | signed in | Same, resolved by name to the latest version |
| `DELETE /api/documents/:id` | admin | Delete one version, its vectors and its file |
| `POST /api/ingest` | admin | Upload up to 10 files and queue processing |
| `POST /api/ingest/process` | admin | Re-queue pending or failed documents |
| `POST /api/query` | signed in | Ask a question |

### Sign in

```bash
curl -i -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{"username":"admin","password":"<your admin password>","portal":"admin"}'
```

```json
{ "username": "admin", "role": "admin" }
```

`portal` is optional. When set, the account must have that role. `rememberMe: true` makes the cookie last 8 hours instead of ending with the browser session.

### Upload documents

```bash
curl -X POST http://localhost:4000/api/ingest \
  -b cookies.txt \
  -F "files=@./handbook.pdf" \
  -F "files=@./benefits.docx"
```

```json
{
  "uploaded": [
    { "id": 1, "name": "handbook.pdf" },
    { "id": 2, "name": "benefits.docx" }
  ],
  "failed": []
}
```

Each rejected file appears in `failed` with its `originalName` and an `error`. Uploaded documents start as `pending` and are processed in the background.

### Retry processing

```bash
curl -X POST http://localhost:4000/api/ingest/process \
  -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"documentIds":[2]}'
```

```json
{ "accepted": [2] }
```

### List documents

```bash
curl http://localhost:4000/api/documents -b cookies.txt
```

```json
[
  {
    "id": 1,
    "name": "handbook.pdf",
    "chunkCount": 42,
    "fileSize": 248113,
    "uploadedAt": "2026-12-18T09:30:00.000Z",
    "status": "processed",
    "errorMessage": null
  }
]
```

### Ask a question

```bash
curl -X POST http://localhost:4000/api/query \
  -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"question":"How many vacation days do new employees get?"}'
```

```json
{
  "answer": "New employees get 20 vacation days per year.",
  "citations": [
    {
      "document": "handbook.pdf",
      "page": 12,
      "heading": "Time off",
      "text": "Full-time employees accrue 20 days of paid vacation each year...",
      "matchPercent": 87
    }
  ]
}
```

## Document lifecycle

| Status | Meaning | Next |
|---|---|---|
| `pending` | Stored and waiting in the queue, or being processed | `processed` or `failed` |
| `processed` | Chunks are embedded and searchable | Can be deleted |
| `failed` | Processing stopped. `errorMessage` says why | Retry with `POST /api/ingest/process`, or delete |

Deleting a document version removes its vectors from ChromaDB, its database row and its stored file.

## Error handling

| Situation | Status | Message |
|---|---|---|
| Not signed in or session expired | 401 | Please log in to continue. |
| Wrong role for the route | 403 | This action is restricted to admins. |
| Wrong username or password | 401 | Invalid username or password. |
| Too many login attempts | 429 | Too many login attempts. Please try again in a few minutes. |
| Unsupported file type | 400 | Unsupported file type. Supported formats: PDF, DOCX, PPTX, XLSX, HTML. |
| File over 25 MB | 400 | File exceeds the 25MB upload limit. |
| Password-protected file | 400 | This file is password-protected. Please remove the password and re-upload. |
| Corrupted file | 400 | This file could not be read. It may be corrupted or in an unsupported format. |
| Scanned or empty document | document marked `failed` | No extractable text was found in this document (it may be scanned, blank, or image-only). |
| Flagged content | document marked `failed` | This document was rejected because it contains content flagged for: ... |
| Vector store down | 503 | The document store is currently unreachable. Please try again shortly. |
| Model unavailable | 503 | The assistant is temporarily unavailable. Please try again shortly. |
| Invalid question | 400 | Question is required, cannot be empty, or is too long |
| Unexpected failure | 500 | Internal server error |

## Testing

```bash
npm run typecheck
npm test
```

The suite has 300 tests in 27 files that mirror `src`. Pure logic, middleware, the extraction and RAG pipeline, the document store and every route are covered. External services (OpenAI, ChromaDB, LibreOffice) are mocked, so the tests run offline in about a second and never spend API credits. Route tests use Supertest against the real Express routers.

## Project structure

```
server.ts                  Express app entry point
src/
├── routes/                Route definitions per area
├── controllers/           Request handlers: auth, documents, ingest, query
├── middleware/            auth, CORS, upload, login rate limit, validation, error handler
├── pipeline/              extraction, chunking, embeddings, vector store, RAG
├── lib/                   database, auth, document store, queue, moderation, helpers
├── constants/             limits, models, prompts, messages, schemas, file types
└── types/                 shared TypeScript types
tests/                     Vitest suites mirroring src
scripts/                   developer utilities (vector store inspector)
patches/                   patch-package fix for officeparser OCR error handling
```

## Security

- Passwords are stored as bcrypt hashes and never returned by the API.
- The auth token is a JWT in an `httpOnly`, `sameSite=lax` cookie, marked `secure` when `NODE_ENV=production`, so scripts in the page cannot read it.
- Admin routes are guarded server-side. Hiding buttons in the client is not what protects them.
- Login is limited to 5 attempts per 15 minutes per IP.
- Uploads are checked by extension and file signature, size-limited, and removed from the temporary folder after processing.
- Document content is moderated before it is embedded.
- The system prompt treats document text and questions as untrusted, which blunts prompt-injection attempts hidden inside uploaded files.
- Secrets live in `.env`, which is never committed. Runtime data (`storage/`, `tmp-uploads/`, `data/`, `chroma-data/`) is also ignored.
- Before deploying: use a long random `JWT_SECRET`, change the seeded passwords, serve over HTTPS and set `NODE_ENV=production`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing required environment variable(s)` at startup | Fill in every required value in `.env` |
| `Port 4000 is already in use` | Stop the other process or change `PORT` |
| `npm install` fails with a peer dependency error | Keep the committed `.npmrc`, which sets `legacy-peer-deps=true` |
| Uploads or questions return "document store is currently unreachable" | Start ChromaDB with `npm run chroma` and check `CHROMA_URL` |
| Browser shows a CORS or cookie error | Set `FRONTEND_ORIGIN` to the exact client origin, including the port |
| PPTX preview fails | Install LibreOffice and make sure `soffice` is on the PATH. Download and upload still work without it |
| A scanned PDF fails with "No extractable text" | The OCR did not find readable text. Upload a clearer scan or a text-based version |
| First OCR run is slow or an `eng.traineddata` file appears | tesseract.js downloads English language data once and caches it in the working directory. The file is ignored by Git |
| Lost the admin password | Delete `storage/app.db` and restart to reseed. This also removes document records, so clear ChromaDB too |

## Contributing

Work happens on short-lived branches named `feature/<area>` or `docs/<topic>` and lands on `main` through pull requests. Run `npm run typecheck` and `npm test` before opening one.
