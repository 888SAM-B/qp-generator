# QP Generator — REST API Contract (`/api/v1`)

All protected endpoints require a valid JWT supplied either via `Authorization: Bearer <token>` or the `HttpOnly` cookie configured by `JWT_COOKIE_NAME`.

## Standard Response Envelopes

**Success:**
```json
{
  "success": true,
  "message": "Optional human-readable message",
  "data": { ... },
  "meta": { "page": 1, "limit": 20, "total": 42 }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Clear, safe message for the user",
    "details": [{ "field": "email", "message": "Invalid email address" }]
  }
}
```

---

## 1. Auth (`/api/v1/auth`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/auth/register` | Public | 1 | Register user (always creates `'faculty'` role by default; ignores client-supplied role unless privileged seed) |
| `POST` | `/auth/login` | Public | 1 | Authenticate with email/password, return JWT + user profile + optional HttpOnly cookie |
| `POST` | `/auth/logout` | Protected | 1 | Clear auth cookie |
| `GET` | `/auth/me` | Protected | 1 | Get current authenticated user profile |
| `PATCH` | `/auth/me` | Protected | 1 | Update profile fields (name, institutionName, department, designation) |
| `PATCH` | `/auth/me/password` | Protected | 1 | Change password (verifies current password) |

## 2. Dashboard (`/api/v1/dashboard`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/dashboard/summary` | Protected | 1 | Counts (subjects, documents, papers), recent history, recently used patterns (owner-scoped) |

## 3. Subjects (`/api/v1/subjects`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/subjects` | Protected | 1 | List user's subjects (search, department, semester, pagination) |
| `POST` | `/subjects` | Protected | 1 | Create subject |
| `GET` | `/subjects/:id` | Protected | 1 | Get subject detail with associated summary counts |
| `PATCH` | `/subjects/:id` | Protected | 1 | Update subject |
| `DELETE` | `/subjects/:id` | Protected | 1 | Delete subject (with safeguard check / cascade confirmation) |

## 4. Documents (`/api/v1/documents`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/documents/upload` | Protected | 2 | Multipart upload (`pdf`, `docx`, `pptx`), magic-byte check, Cloudinary private upload, async extraction trigger |
| `POST` | `/documents/syllabus/paste` | Protected | 2+ | Create syllabus from pasted multiline text, parse units/topics/subtopics, save raw text & chunks (`NEEDS_REVIEW`) |
| `POST` | `/documents/syllabus/manual` | Protected | 2+ | Create syllabus manually from structured units/topics/subtopics (draft or immediately `APPROVED`) |
| `GET` | `/documents` | Protected | 2 | List user's documents (filter by `subjectId`, `category`, `status`) |
| `GET` | `/documents/:id` | Protected | 2 | Document metadata, warnings, and signed preview URL (short TTL) |
| `GET` | `/documents/:id/status` | Protected | 2 | Processing status, stage, progress % |
| `GET` | `/documents/:id/topics` | Protected | 2+ | Effective `units`, raw `extractedUnits`, faculty `approvedUnits`, `syllabusStatus`, `sourceOfTruth`, `rawInputText` |
| `PATCH` | `/documents/:id/syllabus` | Protected | 2+ | Save faculty corrections to `approvedUnits` (never mutates raw `extractedUnits`); optional `approve: true` |
| `POST` | `/documents/:id/syllabus/approve` | Protected | 2+ | Explicitly approve syllabus as source of truth for Phases 3 & 4 |
| `GET` | `/documents/:id/chunks` | Protected | 2 | Paginated extracted content chunks with page/slide references |
| `POST` | `/documents/:id/reprocess` | Protected | 2+ | Re-run extraction (returns `409 APPROVED_SYLLABUS_PROTECTED` unless `confirmOverwriteApproved: true`) |
| `DELETE` | `/documents/:id` | Protected | 2 | Delete document record, chunks, and Cloudinary asset (when present) |

## 5. Examination Patterns (`/api/v1/patterns`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/patterns/validate` | Protected | 3 | Dry-run deterministic validation, marks calculation, and syllabus unit checks |
| `GET` | `/patterns/templates` | Protected | 3 | List saved reusable pattern templates |
| `POST` | `/patterns` | Protected | 3 | Create examination pattern (always validated & marks computed server-side) |
| `GET` | `/patterns` | Protected | 3 | List saved patterns (filter by `subjectId`, `isTemplate`, `validationStatus`, `search`) |
| `GET` | `/patterns/:id` | Protected | 3 | Get pattern by ID |
| `PATCH` | `/patterns/:id` | Protected | 3 | Partial update with automatic recalculation, revalidation, and auto-deactivation if invalid |
| `DELETE` | `/patterns/:id` | Protected | 3 | Delete pattern |
| `POST` | `/patterns/:id/duplicate` | Protected | 3 | Duplicate/reuse pattern for another subject (revalidates against target syllabus units) |
| `POST` | `/patterns/:id/save-template` | Protected | 3 | Save pattern as a standalone reusable template |
| `POST` | `/patterns/:id/activate` | Protected | 3 | Strictly revalidates and activates pattern (returns `400` if blocking errors exist) |

## 6. AI Generation (`/api/v1/generation`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/generation/blueprint` | Protected | 4 | Preview deterministic blueprint + source coverage check (no Gemini call) |
| `POST` | `/generation/start` | Protected | 4 | Start async idempotent batched question + separate answer + QA job (`202`) |
| `GET` | `/generation/history` | Protected | 4 | Paginated generation job history |
| `GET` | `/generation/:jobId/status` | Protected | 4 | Job status, discrete stage history, retries, metrics, errors |
| `POST` | `/generation/:jobId/retry` | Protected | 4 | Bounded retry preserving valid & faculty-edited items |

## 7. Question Papers & Separate Answer Keys (`/api/v1/papers`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/papers` | Protected | 4 | List generated question papers |
| `GET` | `/papers/:id` | Protected | 4 | Student-safe paper + questions (**NEVER exposes answers**) |
| `GET` | `/papers/:id/answer-key` | Protected (Faculty/Admin) | 4 | Separate Answer Key & marking schemes |
| `GET` | `/papers/:id/validation` | Protected | 4 | Re-run and fetch deterministic QA Validation Report |
| `PATCH` | `/papers/:id/questions/:questionId` | Protected | 4 | Edit question manually (flags linked answer `needsRegeneration: true`) |
| `POST` | `/papers/:id/questions/:questionId/regenerate` | Protected | 4 | Regenerate single question preserving blueprint slot contract |
| `PATCH` | `/papers/:id/answers/:answerId` | Protected (Faculty/Admin) | 4 | Edit answer manually (enforces marking scheme `<= allocatedMarks`) |
| `POST` | `/papers/:id/answers/:answerId/regenerate` | Protected (Faculty/Admin) | 4 | Regenerate single answer |
| `POST` | `/papers/:id/approve` | Protected (Faculty/Admin) | 4 | Approve paper & key (blocks failing QA; requires acknowledging warnings) |
| `DELETE` | `/papers/:id` | Protected (Faculty/Admin) | 4 | Delete paper, questions, answer key, and answers |

## 8. Questions (`/api/v1/questions`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/questions/bank` | Protected | 7 | Search/filter reusable Question Bank across user's papers |
| `PATCH` | `/questions/:id` | Protected | 6 | Edit question text/options/marks/unit/difficulty (flags linked answer `needsRegeneration: true`) |
| `DELETE` | `/questions/:id` | Protected | 6 | Delete question and linked answer, triggers paper re-validation |
| `POST` | `/questions/:id/regenerate` | Protected | 5/6 | Regenerate a single question slot with Gemini (preserves slot contract) |
| `POST` | `/questions/:id/replace-from-bank` | Protected | 7 | Replace question with an existing bank item |

## 9. Answers (`/api/v1/papers/:id/answers` & `/api/v1/answers`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/papers/:id/answers` | Protected | 4/6 | Fetch separate Answer Key records for a paper |
| `PATCH` | `/answers/:id` | Protected | 6 | Edit answer / marking scheme / verificationStatus (`faculty_approved` requires explicit user action) |
| `POST` | `/answers/:id/regenerate` | Protected | 5/6 | Regenerate answer for a question |

## 10. Export (`/api/v1/papers/:id/export` & `/api/v1/papers/:id/files`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/papers/:id/export` | Protected | 6 | Export separate artifact (`kind`: `'question_paper' \| 'answer_key'`, `format`: `'pdf' \| 'docx'`), upload privately to Cloudinary |
| `GET` | `/papers/:id/files` | Protected | 6 | List exported files with short-lived signed download URLs |
| `GET` | `/files/:fileId/download` | Protected | 6 | Ownership-checked redirect/stream download for generated files |

## 11. Health Check
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/health` | Public | 1 | Liveness + database connection state (no sensitive config exposed) |


---

## Phase 5 & 6 — Exports, Templates, Editor, Versioning & Approval (`/api/v1`)

All endpoints require authentication (`authenticate`) and enforce strict `ownerId` ownership checks.

### Document Templates (`/api/v1/document-templates`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/document-templates` | Auth | Returns 4 built-in presets + user custom templates |
| `POST` | `/document-templates` | Auth | Create a custom template (layout, typography, header, footer, logo) |
| `PATCH` | `/document-templates/:id` | Auth | Update a custom template |
| `DELETE` | `/document-templates/:id` | Auth | Delete a custom template |

### Exports (`/api/v1/exports`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/exports/question-paper/:id/pdf` | Auth | Generate student-facing Question Paper PDF (ZERO Answer access) |
| `POST` | `/exports/question-paper/:id/docx` | Auth | Generate editable student-facing Question Paper DOCX |
| `POST` | `/exports/answer-key/:id/pdf` | Faculty/Admin | Generate confidential Faculty Answer Key PDF |
| `POST` | `/exports/answer-key/:id/docx` | Faculty/Admin | Generate editable confidential Faculty Answer Key DOCX |
| `GET` | `/exports/history/:questionPaperId` | Auth | List export history with short-lived signed download URLs |
| `GET` | `/exports/:id/status` | Auth | Check status and signed URL of an export |
| `GET` | `/exports/:id/download` | Auth | Retrieve a fresh short-lived signed download URL |

### Question Papers, Versioning & Approval (`/api/v1/question-papers`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/question-papers` | Auth | Search, filter (subject, status, date, archive), sort, paginate |
| `GET` | `/question-papers/:id` | Auth | Student-safe Question Paper retrieval (NEVER exposes answers) |
| `PATCH` | `/question-papers/:id` | Faculty/Admin | Edit title, header, instructions, sectionDescriptions, archive/unarchive |
| `POST` | `/question-papers/:id/duplicate` | Faculty/Admin | Clone paper, questions, answer key, answers, and create v1 |
| `DELETE` | `/question-papers/:id` | Faculty/Admin | Delete paper and associated records |
| `GET` | `/question-papers/:id/versions` | Auth | List immutable revision history |
| `GET` | `/question-papers/:id/versions/compare?from=&to=` | Auth | Deterministic diff between two revisions |
| `GET` | `/question-papers/:id/versions/:versionId` | Auth | View full snapshot of a specific revision |
| `POST` | `/question-papers/:id/versions/:versionId/restore` | Faculty/Admin | Non-destructive restore creating a new revision requiring re-approval |
| `POST` | `/question-papers/:id/approve` | Faculty/Admin | Approve valid paper, snapshot revision, record audit log |
| `POST` | `/question-papers/:id/request-review` | Faculty/Admin | Flag paper for review and record audit entry |
| `GET` | `/question-papers/:id/approvals` | Faculty/Admin | Retrieve approval/revocation audit trail |

### Questions & Answers Editing (`/api/v1/questions`, `/api/v1/answers`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/questions` | Faculty/Admin | Add question, recalculate marks, revalidate, create revision |
| `PATCH` | `/questions/:id` | Faculty/Admin | Edit question (text, instructions, marks, order, section, choice group), flag linked answer outdated, revoke approval if approved |
| `DELETE` | `/questions/:id` | Faculty/Admin | Delete question + linked answer, recalculate marks, create revision |
| `POST` | `/questions/:id/regenerate` | Faculty/Admin | Regenerate single question preserving slot contract |
| `POST` | `/questions/bulk-regenerate` | Faculty/Admin | Regenerate selected `questionIds[]` or `sectionId` (preserves `facultyEdited` unless forced) |
| `PATCH` | `/answers/:id` | Faculty/Admin | Edit answer & marking scheme (validated `<= allocatedMarks`) |
| `POST` | `/answers/:id/regenerate` | Faculty/Admin | Regenerate single answer |
| `POST` | `/answers/paper/:paperId/regenerate-all` | Faculty/Admin | Regenerate entire answer key (preserves `facultyEdited` unless forced) |
