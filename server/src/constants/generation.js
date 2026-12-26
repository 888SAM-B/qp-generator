export const GENERATION_MODES = Object.freeze({
  SYLLABUS: 'syllabus',
  STUDY_MATERIAL: 'study_material',
  COMBINED: 'combined',
});

export const GENERATION_MODE_VALUES = Object.values(GENERATION_MODES);

export const EVIDENCE_MODES = Object.freeze({
  SYLLABUS_SCOPED: 'syllabus_scoped',
  SOURCE_GROUNDED: 'source_grounded',
  MIXED: 'mixed',
});

export const REVIEW_STATUS = Object.freeze({
  GENERATED: 'GENERATED',
  SOURCE_SUPPORTED: 'SOURCE_SUPPORTED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  FACULTY_APPROVED: 'FACULTY_APPROVED',
});

export const REVIEW_STATUS_VALUES = Object.values(REVIEW_STATUS);

export const PAPER_STATUS = Object.freeze({
  DRAFT: 'draft',
  BLUEPRINT_READY: 'blueprint_ready',
  GENERATING: 'generating',
  GENERATED: 'generated',
  NEEDS_REVIEW: 'needs_review',
  VALIDATION_FAILED: 'validation_failed',
  FACULTY_APPROVED: 'faculty_approved',
  ARCHIVED: 'archived',
});

export const PAPER_STATUS_VALUES = Object.values(PAPER_STATUS);

export const JOB_STATUS = Object.freeze({
  QUEUED: 'queued',
  PREPARING_BLUEPRINT: 'preparing_blueprint',
  RETRIEVING_CONTENT: 'retrieving_content',
  GENERATING_QUESTIONS: 'generating_questions',
  GENERATING_ANSWERS: 'generating_answers',
  VALIDATING: 'validating',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
});

export const JOB_STATUS_VALUES = Object.values(JOB_STATUS);

export const ACTIVE_JOB_STATUSES = Object.freeze([
  JOB_STATUS.PREPARING_BLUEPRINT,
  JOB_STATUS.RETRIEVING_CONTENT,
  JOB_STATUS.GENERATING_QUESTIONS,
  JOB_STATUS.GENERATING_ANSWERS,
  JOB_STATUS.VALIDATING,
]);
