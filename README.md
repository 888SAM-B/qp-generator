# QP Generator

AI-powered academic question paper generation platform built on a modular monolithic MERN stack (MongoDB, Express 5, React 19, Node.js ESM).

## Core Principles
- **Pattern as a Strict Contract**: Examination patterns (sections, marks, Either/Or choices, unit & difficulty splits) are validated deterministically on the backend.
- **Complete Separation of Answer Keys**: Questions and Answers live in separate collections and render through separate export pipelines. Answers never leak into student-facing question papers.
- **Document Intelligence**: Supports PDF (native & scanned via OCR), DOCX, and PPTX with page/slide traceability.
- **Honest Evidence Labeling**: Distinguishes syllabus-scoped generation from source-grounded answers, and never auto-marks AI answers as faculty-approved.
- **Security by Design**: JWT auth, bcrypt hashing, RBAC & ownership isolation, private Cloudinary storage, server-side Gemini calls only, and prompt-injection guards.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Contract](docs/API_CONTRACT.md)
- [Implementation Phases](docs/PHASES.md)

## Quick Start (Phases 1 & 2)

### 1. Prerequisites
- Node.js 20+ (verified on `v24.15.0`)
- MongoDB Atlas connection string (or local MongoDB for development)
- Cloudinary account credentials (required for live document uploads in Phase 2)

### 2. Environment Setup
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Fill in `MONGODB_URI`, `JWT_SECRET` (minimum 32 characters), and Cloudinary credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) in `server/.env`.

### 3. Install Dependencies
```bash
npm run install:all
```

### 4. Run Development Servers
```bash
# Backend (http://localhost:5000)
npm run dev:server

# Frontend (http://localhost:5173)
npm run dev:client
```

### 5. Run Tests
```bash
npm test
```

## Phase 2 — Document Intelligence Flow
1. **Upload & Validation:** Multer buffers uploads up to `MAX_UPLOAD_FILE_SIZE_MB` (default `25`). Backend verifies file extension, MIME hint, magic-byte signature (`file-type`), and OOXML archive entries (`word/document.xml` for DOCX, `ppt/presentation.xml` for PPTX).
2. **Private Cloudinary Storage:** Assets are uploaded with `resource_type: 'raw'` and `type: 'authenticated'` under `qp-generator/users/<ownerId>/subjects/<subjectId>/(syllabus|materials)`. Short-lived signed URLs are generated on demand only after ownership checks.
3. **Async Idempotent Queue:** Documents enter `QUEUED` and return immediately (`201 Created`). An in-process bounded-concurrency queue (`DOC_QUEUE_CONCURRENCY`) atomically transitions each job through `EXTRACTING → OCR_PROCESSING (scanned pages only) → ORGANIZING → CHUNKING → COMPLETED | FAILED`, preventing duplicate processing.
4. **Extraction & OCR:**
   - PDF: `pdf-parse` v2 (`PDFParse`) per-page extraction + metadata + scanned page detection (`OCR_MIN_CHARS_PER_PAGE`). Password-protected and corrupted PDFs fail with explicit error codes.
   - DOCX: `mammoth` HTML conversion preserving headings, lists, and tables.
   - PPTX: `jszip` + `fast-xml-parser` slide-by-slide extraction preserving slide numbers, titles, bullets, and tables.
   - OCR: `tesseract.js` runs only on PDF pages lacking sufficient native text; OCR-derived output carries `extractionMethod: 'ocr'` (or `'hybrid'`) and confidence metadata.
5. **Organization & Chunking:** Deterministic normalization and unit heading detection (`UNIT I`, `UNIT 1`, `UNIT – I`, `MODULE 1`, `CHAPTER 1`, `PART I`). Uncertain/unassigned content is explicitly flagged for review. Boundary-aware chunking (`CHUNK_MAX_CHARS`, `CHUNK_OVERLAP_CHARS`) persists `ContentChunk` records ready for Phase 4 embeddings & retrieval.

### Phase 2 Dependencies Added
- Backend: `cloudinary`, `multer`, `file-type`, `pdf-parse`, `mammoth`, `jszip`, `fast-xml-parser`, `tesseract.js` (dev: `pdf-lib`, `docx`)

### Known Limitations (Phase 2)
- The background queue is in-process (suitable for single-node deployments). For horizontally scaled production deployments, swap `processingQueue.service.js` to BullMQ/Redis.
- Live Cloudinary uploads and live Tesseract OCR recognition require valid Cloudinary credentials and initial language traineddata download at runtime; automated integration tests mock Cloudinary and OCR deterministically while testing real PDF/DOCX/PPTX extraction.
- On Windows, run `vitest` from an uppercase `C:\` working directory to avoid a Vitest 5 path-matching issue.

## Security Notes
- Never commit `.env`, `server/.env`, or `client/.env`.
- Never place `GEMINI_API_KEY`, `CLOUDINARY_API_SECRET`, `MONGODB_URI`, or `JWT_SECRET` in `client/.env`.

## Phase 3 — Dynamic Examination Pattern Builder
- **Deterministic Marks Engine** (`server/src/services/validation/marksCalculator.service.js`): Computes section & total marks for `answer_all`, `answer_any_n`, `either_or`, and `grouped_choice` (plus custom per-question marks and largest-remainder rounding) without any AI dependency. Internal-choice alternatives are never double-counted.
- **Pattern Validation Engine** (`server/src/services/validation/patternValidator.service.js`): Separates blocking `errors`, non-blocking `warnings`, and `info` across general metadata, section rules, marks consistency, unit/difficulty/Bloom's distributions, and syllabus unit alignment.
- **Pattern Templates & Reuse**: Faculty can save patterns as standalone templates, duplicate/reuse them for another subject, and automatically trigger unit revalidation against the target subject's active syllabus.
- **Strict Activation Guard**: `POST /api/v1/patterns/:id/activate` always revalidates fresh on the server and blocks activation with `400` if any blocking error exists.


## Phase 5 & 6 — Document Generation, Editor, Versioning & Export System
- **Strict Export Isolation**: `pdfExporter.service.js` (`pdfkit`) and `docxExporter.service.js` (`docx`) expose completely independent pipelines for **Student Question Papers** (zero access to `Answer`/`AnswerKey` collections) and **Confidential Faculty Answer Keys** (including explanations, key evaluation points, marking schemes, step-by-step numerical solutions, code solutions, and alternatives).
- **Templates**: 4 built-in presets (`Traditional University Format`, `Modern Academic Format`, `Minimal Examination Format`, `Custom Institution Format`) plus custom template CRUD at `/templates` and `/api/v1/document-templates`.
- **Private Cloudinary Exports**: Stored under `qp-generator/users/<user_id>/generated-papers/<paper_id>/(question-paper|answer-key)` as `resource_type: 'raw'`, `type: 'authenticated'`. Always served via short-lived signed URLs.
- **Version Management & Approval**: Every edit, regeneration, approval, and restore creates an immutable `QuestionPaperVersion` snapshot. Editing an approved paper automatically revokes approval and creates a `REVOKED` `ApprovalRecord`. Restoring a previous version is non-destructive and creates a brand-new revision requiring re-approval.
- **PDF/DOCX Dependencies Added**: `pdfkit`, `docx` (promoted to runtime `dependencies` in `server/package.json`).
- **Known Limitations**:
  - Live Cloudinary export uploads require `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `server/.env`. Automated integration tests mock Cloudinary and Gemini deterministically while running real PDFKit/`docx` rendering and `pdf-parse`/`jszip` content verification.
  - Standard PDF fonts (`Times`, `Helvetica`, `Courier`) use WinAnsi encoding; `normalizeTextForPdf` translates common Greek/math symbols cleanly to ASCII equivalents. Full LaTeX/KaTeX equation rendering in PDFs is not yet bundled.
