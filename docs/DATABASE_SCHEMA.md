# QP Generator — MongoDB Database Design

All collections live in MongoDB Atlas via Mongoose ODM. Binary files (uploaded syllabi, study materials, exported PDFs/DOCX) are **never** stored in MongoDB — they are stored privately in Cloudinary and referenced by metadata + `publicId`.

Every domain collection uses `timestamps: true` (`createdAt`, `updatedAt`).

---

## 1. `users` (`User`)

| Field | Type | Notes |
|---|---|---|
| `name` | String (required, trim) | Full name |
| `email` | String (required, unique, lowercase, trim) | Login identifier |
| `passwordHash` | String (required, `select: false`) | bcrypt hash (never returned in API responses) |
| `role` | Enum `['admin', 'faculty']` (default `'faculty'`) | RBAC role |
| `institutionName` | String | Default institution used in exports |
| `department` | String | Default department |
| `designation` | String | Optional faculty designation |
| `isActive` | Boolean (default `true`) | Soft disable |
| `lastLoginAt` | Date | Audit timestamp |

**Indexes:** `{ email: 1 }` (unique), `{ role: 1, isActive: 1 }`

---

## 2. `subjects` (`Subject`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owning faculty user |
| `name` | String (required, trim) | Subject name |
| `code` | String (required, uppercase, trim) | Subject code (e.g., `CS301`) |
| `department` | String (required, trim) | Academic department |
| `semester` | String (required, trim) | Semester / term |
| `description` | String | Optional notes |
| `credits` | Number | Optional |
| `defaultInstitution` | String | Optional export header override |
| `stats` | Subdocument `{ documentCount, syllabusCount, materialCount, paperCount }` | Cached summary counters |

**Indexes:** `{ ownerId: 1, code: 1, semester: 1 }` (unique), `{ ownerId: 1, updatedAt: -1 }`

---

## 3. `documents` (`Document`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Access control owner |
| `subjectId` | ObjectId → `Subject` (required) | Parent subject |
| `title` | String (required) | Display title |
| `category` | Enum `['syllabus', 'study_material']` (required) | Document purpose |
| `originalFileName` | String (required) | Original sanitized filename |
| `extension` | Enum `['pdf', 'docx', 'pptx']` (required) | Validated extension |
| `mimeType` | String (required) | Server-verified MIME (magic bytes) |
| `fileSizeBytes` | Number (required) | Byte size |
| `checksumSha256` | String | Deduplication / integrity check |
| `cloudinary` | Subdocument `{ publicId, resourceType, deliveryType, folder, format, bytes, version }` | Private/authenticated asset ref |
| `processingStatus` | Enum `['pending', 'processing', 'ocr_in_progress', 'completed', 'failed']` | Pipeline state |
| `processingStage` | String | Human-readable current stage |
| `processingProgress` | Number (0–100) | Frontend polling indicator |
| `processingError` | Subdocument `{ code, message, at }` | Safe error info |
| `extractionMeta` | Subdocument `{ pageCount, slideCount, charCount, wordCount, chunkCount, isScannedPdf, ocrApplied, extractorVersion, processedAt }` | Extraction diagnostics |
| `extractedUnits` | Array of `{ unitNumber, unitLabel, title, description, topics: [{ topicId, title, subtopics: [String], pageRefs: [Number], facultyEdited: Boolean }] }` | Structured syllabus / outline tree (editable by faculty) |
| `warnings` | Array of String | E.g., partial OCR, low text density |

**Indexes:** `{ ownerId: 1, subjectId: 1, category: 1 }`, `{ ownerId: 1, processingStatus: 1 }`, `{ checksumSha256: 1, subjectId: 1 }`

---

## 4. `content_chunks` (`ContentChunk`)

Consistent internal representation across PDF, DOCX, PPTX, and OCR outputs.

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Ownership filter for retrieval |
| `subjectId` | ObjectId → `Subject` (required) | Scope filter |
| `documentId` | ObjectId → `Document` (required) | Source document |
| `category` | Enum `['syllabus', 'study_material']` (required) | Mode filter |
| `unit` | String | Unit label (e.g., `Unit I`) |
| `topic` | String | Detected or mapped topic |
| `heading` | String | Nearest section heading |
| `text` | String (required) | Cleaned extracted content |
| `tokenEstimate` | Number | Approximate token count |
| `sourceRef` | Subdocument `{ pageStart, pageEnd, slideNumber, sectionIndex, extractionMethod }` | `'native' \| 'ocr'` |
| `chunkIndex` | Number (required) | Deterministic order within document |
| `embedding` | `[Number]` (`select: false`) | Gemini embedding vector for Atlas Vector Search |
| `embeddingModel` | String | Model used to compute vector |

**Indexes:**
- `{ documentId: 1, chunkIndex: 1 }` (unique)
- `{ ownerId: 1, subjectId: 1, category: 1, unit: 1 }`
- Text index on `{ text: 'text', topic: 'text', heading: 'text' }` (fallback when Vector Search index is absent)
- Optional MongoDB Atlas Vector Search index on `embedding` (documented in Phase 2/4)

---

## 5. `examination_patterns` (`ExaminationPattern`)

Strict contract for question generation — AI never decides the pattern.

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `subjectId` | ObjectId → `Subject` (optional) | Reusable across subjects when null |
| `name` | String (required) | Pattern template name |
| `isTemplate` | Boolean (default `false`) | Reusable blueprint flag |
| `generalDetails` | Subdocument `{ examTitle, institutionName, department, subjectName, subjectCode, semester, examDate, durationMinutes, maxMarks, instructions: [String] }` | Header contract |
| `sections` | Array of Section subdocuments (see below) | Strict section rules |
| `computedTotalMarks` | Number (required) | Server-computed from student-answered count |
| `validationStatus` | Enum `['valid', 'invalid']` | Persisted validation result |
| `lastUsedAt` | Date | For dashboard "recently used" |

**Section Subdocument:**
- `sectionId` (String), `name` (e.g., `PART A`), `instructions` (String)
- `questionType` (Enum: `'mcq'`, `'fill_blank'`, `'true_false'`, `'one_word'`, `'short_answer'`, `'descriptive'`, `'essay'`, `'case_based'`, `'programming'`, `'numerical'`)
- `totalQuestions` (Number) — displayed question slots
- `questionsToAnswer` (Number) — how many students must answer (must be `<= totalQuestions`)
- `marksPerQuestion` (Number)
- `choiceMode` (Enum: `'none'`, `'answer_n_of_m'`, `'either_or'`)
- `unitDistribution` (Array `{ unit, count }`) — optional unit constraints
- `difficultyDistribution` (`{ easy, medium, hard }`) — counts summing to slot count
- `bloomDistribution` (`{ remember, understand, apply, analyze, evaluate, create }`) — optional counts
- `computedSectionMarks` = `questionsToAnswer * marksPerQuestion` (for `either_or`, `totalQuestions` represents the number of either/or pairs, and alternatives count as `2` per pair internally while marks count once per pair!)

**Indexes:** `{ ownerId: 1, lastUsedAt: -1 }`, `{ ownerId: 1, subjectId: 1 }`

---

## 6. `question_papers` (`QuestionPaper`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `subjectId` | ObjectId → `Subject` (required) | Subject |
| `patternId` | ObjectId → `ExaminationPattern` | Source pattern ref |
| `generationJobId` | ObjectId → `GenerationJob` | Originating job |
| `mode` | Enum `['syllabus', 'study_material', 'combined']` (required) | Generation mode (`combined` reserved for future extension) |
| `sourceDocumentIds` | `[ObjectId → Document]` | Documents used |
| `title` | String (required) | Paper title |
| `version` | Number (default `1`) | Version counter |
| `parentPaperId` | ObjectId → `QuestionPaper` | Set when duplicated/versioned |
| `header` | Snapshot of pattern `generalDetails` | Frozen at generation time so edits to pattern do not mutate historic papers |
| `patternSnapshot` | Mixed/Subdocument | Immutable copy of validated section rules |
| `blueprint` | Array of BlueprintItem `{ slotId, sectionId, questionNumber, label, choiceGroupId, alternativeTag, unit, topic, questionType, marks, difficulty, bloomLevel, facultyApproved }` | Approved blueprint |
| `totalMarks` | Number (required) | Computed marks |
| `status` | Enum `['draft', 'blueprint_ready', 'generating', 'generated', 'in_review', 'approved', 'exported', 'failed']` | Lifecycle |
| `reviewStatus` | Enum `['pending', 'needs_attention', 'approved']` | Faculty review state |
| `validationReport` | Subdocument `{ isValid, structuralErrors, contentWarnings, answerWarnings, coverageSummary, duplicatePairs, checkedAt }` | QA engine result |
| `evidenceMode` | Enum `['syllabus_scoped', 'source_grounded', 'mixed']` | Clear distinction between syllabus-scoped and source-verified |

**Indexes:** `{ ownerId: 1, createdAt: -1 }`, `{ ownerId: 1, subjectId: 1, status: 1 }`, `{ parentPaperId: 1 }`

---

## 7. `questions` (`Question`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `paperId` | ObjectId → `QuestionPaper` (required) | Parent paper |
| `subjectId` | ObjectId → `Subject` (required) | Enables cross-paper Question Bank search |
| `sectionId` | String (required) | Matches pattern section |
| `sectionName` | String (required) | Display label |
| `questionNumber` | Number (required) | Logical number |
| `displayLabel` | String (required) | e.g., `1`, `11(a)`, `11(b)` |
| `orderIndex` | Number (required) | Ordering within section |
| `choiceGroupId` | String | Non-null for Either/Or pairs |
| `alternativeTag` | Enum `['a', 'b', null]` | For Either/Or |
| `questionType` | String (required) | Matches section type |
| `text` | String (required) | Prompt text |
| `options` | `[String]` | For MCQ |
| `unit` | String (required) | Mapped unit |
| `topic` | String (required) | Mapped topic |
| `marks` | Number (required) | Allocated marks |
| `difficulty` | Enum `['easy', 'medium', 'hard']` | Difficulty |
| `bloomLevel` | Enum `['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']` | Cognitive level |
| `sourceReferences` | Array `{ chunkId, documentId, documentTitle, pageStart, pageEnd, slideNumber, excerpt }` | Traceability |
| `validationStatus` | Enum `['valid', 'warning', 'invalid', 'faculty_edited']` | QA status |
| `validationNotes` | `[String]` | Specific warnings |
| `facultyEdited` | Boolean (default `false`) | Prevents silent overwrite |
| `lastEditedAt` | Date | Edit audit |
| `isInQuestionBank` | Boolean (default `true`) | Reusable flag |

**Indexes:** `{ paperId: 1, sectionId: 1, orderIndex: 1 }`, `{ ownerId: 1, subjectId: 1, unit: 1, questionType: 1, difficulty: 1 }`, Text index on `{ text: 'text', topic: 'text' }`

---

## 8. `answers` (`Answer`)

Strictly separate collection from student-facing question data so answers can never leak into Question Paper exports.

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `paperId` | ObjectId → `QuestionPaper` (required) | Parent paper |
| `questionId` | ObjectId → `Question` (required, unique) | 1:1 link to question |
| `questionNumber` | Number (required) | Display sync |
| `displayLabel` | String (required) | Display sync |
| `correctAnswer` | String (required) | Concise correct answer / MCQ option |
| `detailedExplanation` | String (required) | Full explanation scaled to marks |
| `expectedKeyPoints` | `[String]` | Rubric bullets |
| `markingScheme` | Array `{ criterion, marks }` | Sum must be `<= allocatedMarks` |
| `allocatedMarks` | Number (required) | Matches question marks |
| `codeSolution` | Subdocument `{ language, code, expectedOutput }` | Optional for programming questions |
| `sourceReferences` | Array `{ chunkId, documentId, documentTitle, pageStart, pageEnd, slideNumber, excerpt }` | Same source grounding |
| `verificationStatus` | Enum `['generated', 'source_supported', 'needs_review', 'faculty_approved']` | Never auto-marked verified just because Gemini responded |
| `needsRegeneration` | Boolean (default `false`) | Set automatically when parent question is edited |
| `facultyEdited` | Boolean (default `false`) | Protects faculty edits |
| `evidenceNote` | String | E.g., `"Syllabus-scoped generation; not verified against study materials."` |

**Indexes:** `{ paperId: 1, questionNumber: 1 }`, `{ questionId: 1 }` (unique), `{ ownerId: 1, verificationStatus: 1 }`

---

## 9. `generation_jobs` (`GenerationJob`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `paperId` | ObjectId → `QuestionPaper` (required) | Target paper |
| `subjectId` | ObjectId → `Subject` (required) | Subject |
| `mode` | Enum `['syllabus', 'study_material', 'combined']` | Mode |
| `status` | Enum `['queued', 'generating_questions', 'generating_answers', 'validating', 'completed', 'partial', 'failed']` | Job state |
| `progress` | Number (0–100) | Polling progress |
| `currentBatch` / `totalBatches` | Number | Batch tracking |
| `retryCount` | Number (default `0`) | Bounded retry count |
| `maxRetries` | Number (default `3`) | Hard limit |
| `errors` | Array `{ stage, message, at }` | Diagnostics |
| `metrics` | Subdocument `{ startedAt, completedAt, durationMs, geminiCalls, estimatedTokens, validQuestions, failedQuestions }` | Observability |

**Indexes:** `{ ownerId: 1, createdAt: -1 }`, `{ paperId: 1, status: 1 }`

---

## 10. `generated_files` (`GeneratedFile`)

| Field | Type | Notes |
|---|---|---|
| `ownerId` | ObjectId → `User` (required) | Owner |
| `paperId` | ObjectId → `QuestionPaper` (required) | Parent paper |
| `paperVersion` | Number (required) | Exported version snapshot |
| `kind` | Enum `['question_paper', 'answer_key']` (required) | Separate pipelines enforced |
| `format` | Enum `['pdf', 'docx']` (required) | Output format |
| `fileName` | String (required) | Safe download filename |
| `mimeType` | String (required) | Content type |
| `fileSizeBytes` | Number (required) | Size |
| `cloudinary` | Subdocument `{ publicId, resourceType, deliveryType, folder, format, bytes, version }` | Private/authenticated asset |
| `generatedAt` | Date (required) | Timestamp |

**Indexes:** `{ paperId: 1, paperVersion: -1, kind: 1, format: 1 }`, `{ ownerId: 1, generatedAt: -1 }`
