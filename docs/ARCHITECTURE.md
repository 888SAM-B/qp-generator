# QP Generator — System Architecture

## 1. Overview

**QP Generator** is an academic question paper generation platform built as a **modular monolithic MERN application** (MongoDB, Express.js, React, Node.js). It enforces a strict separation between:

- **Source Documents** (stored privately in Cloudinary; extracted and normalized into `ContentChunk` records in MongoDB).
- **Examination Pattern Contract** (user-configured rules validated deterministically on the backend — AI never chooses marks, counts, or sections).
- **Student-Facing Question Paper** (`questions` collection & dedicated export renderer).
- **Faculty Answer Key** (`answers` collection & completely separate export renderer — answers can **never** leak into the Question Paper).

---

## 2. High-Level Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (React + Vite + Tailwind)"]
    UI["Pages & Components"]
    Forms["React Hook Form + Zod"]
    API["Axios API Client"]
  end

  subgraph Server["Backend (Node.js + Express 5 ESM)"]
    Routes["REST Routes (/api/v1)"]
    MW["Auth, RBAC, Ownership, Rate Limit, Validation"]
    Ctrl["Controllers"]
    Svc["Domain Services"]
    Models["Mongoose Models"]
  end

  subgraph External["External Services"]
    Mongo[("MongoDB Atlas")]
    Cloud["Cloudinary (Private/Auth Assets)"]
    Gemini["Google Gemini API (@google/genai)"]
  end

  UI --> Forms --> API --> Routes --> MW --> Ctrl --> Svc
  Svc --> Models --> Mongo
  Svc --> Cloud
  Svc --> Gemini
```

---

## 3. Repository & Folder Structure

```text
qp-generator/
├── .env.example                 # Combined reference env template
├── .gitignore
├── README.md
├── package.json                 # Root helper scripts (concurrent dev/test helpers)
├── docs/
│   ├── ARCHITECTURE.md          # System architecture & security model
│   ├── DATABASE_SCHEMA.md       # MongoDB collections, indexes, relationships
│   ├── API_CONTRACT.md          # REST API endpoints & response envelopes
│   └── PHASES.md                # Phase-by-phase plan & status log
├── server/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── server.js            # Entry point (DB connect + HTTP listen + graceful shutdown)
│       ├── app.js               # Express app factory (used by server.js and Supertest)
│       ├── config/
│       │   ├── env.js           # Zod-validated environment configuration
│       │   ├── db.js            # Mongoose Atlas connection manager
│       │   └── logger.js        # Structured Pino logger
│       ├── constants/
│       │   └── roles.js         # Roles, error codes, domain enums
│       ├── middleware/
│       │   ├── auth.middleware.js         # JWT verification (Bearer or HttpOnly cookie)
│       │   ├── authorize.middleware.js    # RBAC role guard
│       │   ├── validate.middleware.js     # Zod request validation (body/query/params)
│       │   ├── rateLimit.middleware.js    # Global, auth, and AI rate limiters
│       │   ├── error.middleware.js        # Centralized safe error handler & 404
│       │   └── requestId.middleware.js    # Request correlation ID
│       ├── models/
│       │   ├── User.model.js              # Phase 1
│       │   ├── Subject.model.js           # Phase 1
│       │   ├── Document.model.js          # Phase 2
│       │   ├── ContentChunk.model.js      # Phase 2
│       │   ├── ExaminationPattern.model.js # Phase 3
│       │   ├── QuestionPaper.model.js     # Phase 4
│       │   ├── Question.model.js          # Phase 4
│       │   ├── Answer.model.js            # Phase 4
│       │   ├── GenerationJob.model.js     # Phase 4
│       │   └── GeneratedFile.model.js     # Phase 6
│       ├── modules/
│       │   ├── auth/            # routes, controller, service, validation (Phase 1)
│       │   ├── dashboard/       # routes, controller, service (Phase 1)
│       │   ├── subjects/        # routes, controller, service, validation (Phase 1)
│       │   ├── documents/       # Phase 2
│       │   ├── patterns/        # Phase 3
│       │   ├── generation/      # Phase 4
│       │   ├── papers/          # Phase 4 / 6 / 7
│       │   ├── questions/       # Phase 6 / 7
│       │   ├── answers/         # Phase 4 / 6
│       │   └── export/          # Phase 6
│       ├── services/            # Cross-module independent engines
│       │   ├── storage/         # Cloudinary private upload/sign/delete (Phase 2)
│       │   ├── document-intel/  # PDF/DOCX/PPTX extract, OCR, clean, chunk, outline (Phase 2)
│       │   ├── ai/              # Gemini client, prompts, schemas, embeddings (Phase 4)
│       │   ├── retrieval/       # Atlas Vector Search + text fallback retriever (Phase 4)
│       │   ├── validation/      # Pattern, duplicate, coverage, answer QA engine (Phase 3/5)
│       │   └── exporters/       # Separate QP & AnswerKey PDFKit/docx builders (Phase 6)
│       ├── utils/
│       │   ├── ApiError.js      # Operational error class
│       │   ├── apiResponse.js   # Standard response envelope helper
│       │   └── asyncHandler.js  # Async route wrapper
│       └── scripts/
│           └── seedAdmin.js     # Optional idempotent admin bootstrap
│   └── tests/
│       ├── helpers/             # Test DB (mongodb-memory-server) & auth helpers
│       ├── auth.test.js         # Phase 1
│       └── subjects.test.js     # Phase 1
└── client/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css            # Tailwind CSS v4 + design tokens
        ├── api/
        │   ├── client.js        # Axios instance with auth interceptors
        │   ├── auth.api.js
        │   ├── dashboard.api.js
        │   └── subjects.api.js
        ├── context/
        │   └── AuthContext.jsx  # Session hydration, login/register/logout
        ├── components/
        │   ├── layout/          # AppShell, Sidebar, Topbar
        │   ├── ui/              # Button, Input, Select, Card, Badge, Modal, EmptyState, Spinner, Alert
        │   └── routing/         # ProtectedRoute, PublicOnlyRoute
        ├── pages/
        │   ├── auth/            # LoginPage, RegisterPage
        │   ├── dashboard/       # DashboardPage
        │   ├── subjects/        # SubjectsPage, SubjectDetailsPage
        │   ├── settings/        # SettingsPage
        │   └── common/          # NotFoundPage, ComingSoonModulePage
        └── utils/
            └── validation.js    # Reusable Zod schemas
```

---

## 4. Core Pipelines

### A. Document Intelligence Pipeline (Phase 2)
```mermaid
flowchart LR
  Upload["Upload (PDF/DOCX/PPTX)"] --> Magic["Validate Size & Magic Bytes"]
  Magic --> Cloud["Upload Private to Cloudinary"]
  Cloud --> Detect["Detect Format & Scanned PDF"]
  Detect --> Extract["Extract (pdf-parse v2 / mammoth / officeparser)"]
  Extract --> OCR["Tesseract OCR (if scanned/low density)"]
  OCR --> Clean["Clean Text & Detect Units/Topics"]
  Clean --> Chunk["Chunk with Page/Slide Refs"]
  Chunk --> Save["Save Document + ContentChunks"]
```

### B. AI Question & Answer Pipeline (Phase 4 & 5)
1. **Pattern Contract Validation**: Deterministic calculation of marks (including Either/Or and Answer N of M).
2. **Blueprint Generation**: Produces an editable slot-by-slot blueprint covering units, topics, marks, difficulty, and Bloom's taxonomy.
3. **Scoped Retrieval**:
   - **Syllabus Mode**: Uses faculty-approved syllabus units/topics (`evidenceMode: 'syllabus_scoped'`). Explicitly notes answers are not verified against study materials.
   - **Study Material Mode**: Retrieves top-K relevant `ContentChunk` records via Gemini embeddings + Atlas Vector Search (with MongoDB text/unit fallback) (`evidenceMode: 'source_grounded'`).
   - **Combined Mode (Extension Point)**: Syllabus constrains allowed topics; study materials ground answers (`evidenceMode: 'mixed'`).
4. **Batched Question Generation**: Calls `@google/genai` with strict JSON `responseSchema`, validates every returned slot, runs bounded retries on invalid items, and preserves valid results.
5. **Independent Answer Generation**: Generates answers, expected key points, and marking schemes (`sum <= marks`) using the same source references. Initial status is `'generated'` or `'source_supported'` — never auto-marked `'faculty_approved'`.
6. **QA & Validation Engine**: Structural checks, duplicate/similarity detection, unit/difficulty coverage, marking scheme caps, missing answers.

### C. Dual-Pipeline Export Architecture (Phase 6)
- `questionPaperExporter`: Queries **only** `QuestionPaper` header/sections and `Question` fields. **Never queries the `answers` collection.**
- `answerKeyExporter`: Queries `QuestionPaper` header, `Question` labels/prompts, and `Answer` records.
- Both upload privately to Cloudinary and create separate `GeneratedFile` records linked to `paperVersion`.

---

## 5. Security & Threat Model

- **Authentication**: bcrypt password hashing (cost 12), signed JWT (`HS256`), supported via `HttpOnly`, `SameSite=Lax` cookie and/or `Authorization: Bearer` header. Never returns `passwordHash`.
- **Authorization & Ownership**: Every query scopes by `ownerId: req.user._id` (unless `role === 'admin'` on explicitly permitted administrative endpoints). Cross-user access returns `404` or `403`.
- **Privilege Escalation Prevention**: `/auth/register` always assigns role `'faculty'` regardless of request body.
- **Prompt Injection Defense**: All extracted document text is treated as untrusted data, wrapped in strict XML-style delimiters inside prompts, with explicit system instructions ignoring directives embedded in documents.
- **File Security**: Backend enforces size cap, extension allowlist, and magic-byte verification (`file-type`) before Cloudinary upload; assets stored with `authenticated` / private delivery and served only via short-lived signed URLs after ownership check.
- **HTTP Hardening**: `helmet`, strict `cors` allowlist, `express-rate-limit` (global/auth/AI tiers), Zod request validation, safe error serialization (no stack traces in production).
- **Secrets**: Validated at boot by `config/env.js`; AI & Cloudinary SDKs live strictly on the server.

---

## 6. Verified External Dependencies

| Concern | Package | Verified Version / Notes |
|---|---|---|
| Backend Runtime | Node.js | `v24.15.0` (ES Modules) |
| HTTP Framework | `express` | `5.3.0` |
| Database ODM | `mongoose` | `9.13.6` |
| Validation | `zod` | `4.6.7` |
| Auth & Crypto | `bcryptjs`, `jsonwebtoken` | `3.0.3`, `9.0.3` |
| Security | `helmet`, `cors`, `express-rate-limit` | `9.0.0`, `2.8.6`, `8.7.6` |
| Logging | `pino`, `pino-http` | `11.0.0` (pino-http) |
| AI SDK | `@google/genai` | `3.12.0` (Phase 4) |
| Storage | `cloudinary` | `2.12.1` (Phase 2) |
| Uploads | `multer` | `2.5.0` (Phase 2) |
| Extraction & OCR | `pdf-parse`, `mammoth`, `officeparser`, `tesseract.js` | `2.4.5`, `1.13.1`, `8.9.1`, `7.0.0` (Phase 2) |
| Exporters | `pdfkit`, `docx` | `0.21.0`, `9.21.0` (Phase 6) |
| Frontend | `react`, `react-hook-form`, `@hookform/resolvers`, `lucide-react` | `19.3.1`, `7.94.0`, `7.0.29`, `1.96.0` |
| Testing | `vitest`, `supertest` | `5.1.2`, `7.3.2` |

### Required External Credentials
1. **MongoDB Atlas** — `MONGODB_URI` (connection string with Atlas cluster & optional Vector Search index in Phase 4).
2. **JWT Secret** — `JWT_SECRET` (minimum 32-char strong random secret; server validates this on startup).
3. **Google Gemini API** — `GEMINI_API_KEY` (required from Phase 4 onward; backend only).
4. **Cloudinary** — `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (required from Phase 2 onward; backend only).
