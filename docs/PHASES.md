# QP Generator — Implementation Phases & Status

| Phase | Scope | Status |
|---|---|---|
| **Phase 0** | Repository inspection, architecture, DB schema, API contract, `.env.example` | **Completed** |
| **Phase 1** | Project foundation, Express 5 + MongoDB Atlas config, Auth & RBAC, Dashboard, Subject Management, React UI shell, tests | **In Progress** |
| **Phase 2** | Cloudinary private storage, file upload & magic-byte validation, PDF/DOCX/PPTX extraction, scanned PDF OCR, chunking & syllabus outline preview | Pending |
| **Phase 3** | Dynamic Examination Pattern Builder, strict marks/choice validation, unit & difficulty distribution | Pending |
| **Phase 4** | Gemini service (`@google/genai`), prompt-injection-safe templates, Blueprint Generator, embeddings/retrieval, batched Question & Answer generation | Pending |
| **Phase 5** | QA & Validation Engine (duplicates, coverage, marking scheme checks, bounded retries, single-slot regeneration) | Pending |
| **Phase 6** | Faculty review editors (Question Paper & Answer Key), preview, completely separate PDF & DOCX export pipelines | Pending |
| **Phase 7** | Question Bank, history & versioning, duplication, security audit, E2E testing, deployment guide | Pending |

---

## Phase 1 Deliverables
- Root monorepo-style helper scripts (`package.json`), `.gitignore`, `.env.example`
- Backend (`server/`):
  - Zod-validated env config, Pino logger, MongoDB Atlas connection manager
  - Express 5 app factory with Helmet, CORS, rate limiting, request IDs, centralized error handler
  - `User` and `Subject` Mongoose models with indexes and safe serialization
  - Auth module (`/register`, `/login`, `/logout`, `/me`, password update) with bcrypt + JWT (Bearer & HttpOnly cookie)
  - Dashboard summary endpoint (`/dashboard/summary`) returning real owner-scoped counts (with explicit zero-state readiness for upcoming collections)
  - Subjects CRUD module (`/subjects`) with ownership enforcement, search, filtering, and pagination
  - Admin seed script (`src/scripts/seedAdmin.js`)
  - Automated Vitest + Supertest integration tests using in-memory MongoDB or mocked/test DB
- Frontend (`client/`):
  - React 19 + Vite + Tailwind CSS v4 + React Router + Axios + React Hook Form + Zod + Lucide React
  - Design system primitives (`Button`, `Input`, `Select`, `Card`, `Badge`, `Modal`, `EmptyState`, `Alert`, `Spinner`)
  - AuthContext + ProtectedRoute / PublicOnlyRoute
  - Professional SaaS AppShell with responsive sidebar navigation
  - Login, Register, Dashboard, Subjects list/CRUD, Subject Details, Settings pages
  - Clean placeholder states for Phase 2–7 modules (labeled clearly, no fake/mock data pretending to be live)
