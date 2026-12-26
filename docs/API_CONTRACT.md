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
| `GET` | `/documents` | Protected | 2 | List user's documents (filter by `subjectId`, `category`, `status`) |
| `GET` | `/documents/:id` | Protected | 2 | Document metadata, warnings, and signed preview URL (short TTL) |
| `GET` | `/documents/:id/status` | Protected | 2 | Processing status, stage, progress % |
| `GET` | `/documents/:id/topics` | Protected | 2 | Extracted units, topics, and subtopics |
| `PATCH` | `/documents/:id/topics` | Protected | 2 | Faculty edits/refines extracted syllabus structure |
| `GET` | `/documents/:id/chunks` | Protected | 2 | Paginated extracted content chunks with page/slide references |
| `POST` | `/documents/:id/reprocess` | Protected | 2 | Re-run extraction/OCR/chunking pipeline |
| `DELETE` | `/documents/:id` | Protected | 2 | Delete document record, chunks, and Cloudinary asset |

## 5. Examination Patterns (`/api/v1/patterns`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/patterns/validate` | Protected | 3 | Dry-run validation + marks calculation without saving |
| `POST` | `/patterns` | Protected | 3 | Create validated examination pattern |
| `GET` | `/patterns` | Protected | 3 | List saved patterns (filter by `subjectId`, `isTemplate`) |
| `GET` | `/patterns/:id` | Protected | 3 | Get pattern by ID |
| `PATCH` | `/patterns/:id` | Protected | 3 | Update and re-validate pattern |
| `DELETE` | `/patterns/:id` | Protected | 3 | Delete pattern |

## 6. AI Generation (`/api/v1/generation`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `POST` | `/generation/blueprint` | Protected | 4 | Generate a validated Question Blueprint matching the strict pattern contract |
| `PATCH` | `/generation/papers/:paperId/blueprint` | Protected | 4 | Faculty reviews/edits blueprint before question generation |
| `POST` | `/generation/generate` | Protected | 4 | Start asynchronous batched question + answer + validation job |
| `GET` | `/generation/:id/status` | Protected | 4 | Job status, progress, batch count, metrics, errors |
| `POST` | `/generation/:id/retry` | Protected | 4/5 | Bounded retry for failed slots only (preserves valid questions & faculty edits) |

## 7. Question Papers (`/api/v1/papers`)
| Method | Endpoint | Auth | Phase | Description |
|---|---|---|---|---|
| `GET` | `/papers` | Protected | 4/7 | List saved papers (filter by `subjectId`, `mode`, `status`, search) |
| `GET` | `/papers/:id` | Protected | 4/6 | Get paper metadata, header, blueprint, validation report, and questions (**no answers embedded**) |
| `PATCH` | `/papers/:id` | Protected | 6 | Update paper metadata, header, order, or review status |
| `POST` | `/papers/:id/validate` | Protected | 5 | Re-run full QA & validation engine |
| `POST` | `/papers/:id/duplicate` | Protected | 7 | Duplicate paper as a new version/draft |
| `DELETE` | `/papers/:id` | Protected | 6 | Delete paper, questions, answers, and exported files |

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
