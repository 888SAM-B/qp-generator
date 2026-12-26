export const QUESTION_TYPES = Object.freeze([
  { id: 'mcq', label: 'Multiple Choice Questions (MCQ)' },
  { id: 'fill_blank', label: 'Fill in the Blanks' },
  { id: 'true_false', label: 'True or False' },
  { id: 'one_word', label: 'One-word Answers' },
  { id: 'short_answer', label: 'Short Answer' },
  { id: 'descriptive', label: 'Descriptive Questions' },
  { id: 'essay', label: 'Essay Questions' },
  { id: 'case_based', label: 'Case-based Questions' },
  { id: 'programming', label: 'Programming Questions' },
  { id: 'numerical', label: 'Numerical Questions' },
]);

export const QUESTION_TYPE_VALUES = Object.freeze(QUESTION_TYPES.map((t) => t.id));

export const SELECTION_RULES = Object.freeze({
  ANSWER_ALL: 'answer_all',
  ANSWER_ANY_N: 'answer_any_n',
  EITHER_OR: 'either_or',
  GROUPED_CHOICE: 'grouped_choice',
});

export const SELECTION_RULE_VALUES = Object.values(SELECTION_RULES);

export const DIFFICULTY_LEVELS = Object.freeze(['easy', 'medium', 'hard']);

export const BLOOM_LEVELS = Object.freeze([
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
]);

export const DISTRIBUTION_MODES = Object.freeze(['percentage', 'marks', 'count']);

export const EXAM_TYPES = Object.freeze([
  'Internal Assessment',
  'Mid-Semester',
  'Model Examination',
  'End-Semester',
  'Quiz',
  'Practical',
  'Custom',
]);

export const PATTERN_VALIDATION_STATUS = Object.freeze({
  VALID: 'valid',
  INVALID: 'invalid',
  DRAFT: 'draft',
});
