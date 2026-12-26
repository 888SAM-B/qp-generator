export const QUESTION_TYPES = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'fill_blank', label: 'Fill in the Blanks' },
  { id: 'true_false', label: 'True / False' },
  { id: 'one_word', label: 'One-word Answer' },
  { id: 'short_answer', label: 'Short Answer' },
  { id: 'descriptive', label: 'Descriptive' },
  { id: 'essay', label: 'Essay' },
  { id: 'case_based', label: 'Case-based' },
  { id: 'programming', label: 'Programming' },
  { id: 'numerical', label: 'Numerical' },
];

export const SELECTION_RULES = [
  { id: 'answer_all', label: 'Answer All Questions' },
  { id: 'answer_any_n', label: 'Answer Any N' },
  { id: 'either_or', label: 'Either / Or Pairs' },
  { id: 'grouped_choice', label: 'Grouped Choices' },
];

export const EXAM_TYPES = [
  'Internal Assessment',
  'Mid-Semester',
  'Model Examination',
  'End-Semester',
  'Quiz',
  'Practical',
  'Custom',
];

export const DIFFICULTY_LEVELS = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

export const BLOOM_LEVELS = [
  { id: 'remember', label: 'Remember' },
  { id: 'understand', label: 'Understand' },
  { id: 'apply', label: 'Apply' },
  { id: 'analyze', label: 'Analyze' },
  { id: 'evaluate', label: 'Evaluate' },
  { id: 'create', label: 'Create' },
];

export function getQuestionTypeLabel(id) {
  return QUESTION_TYPES.find((t) => t.id === id)?.label || id;
}

export function makeSectionId() {
  return `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function makeGroupId(idx = 1) {
  return `grp_${idx}_${Math.random().toString(36).slice(2, 5)}`;
}

export function createEmptySection(index = 0) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const letter = letters[index] || String(index + 1);
  return {
    sectionId: makeSectionId(),
    sectionName: `PART ${letter}`,
    instructions: 'Answer all questions.',
    displayOrder: index,
    questionTypes: ['short_answer'],
    questionFormatHint: '',
    answerStyleHint: '',
    questionSlots: 5,
    requiredAnswers: 5,
    selectionRule: 'answer_all',
    marksConfiguration: {
      mode: 'uniform',
      marksPerQuestion: 2,
      perQuestionMarks: [],
    },
    choiceGroups: [],
    unitDistribution: { mode: 'marks', entries: [] },
    difficultyDistribution: { mode: 'percentage', entries: [] },
    bloomDistribution: { mode: 'percentage', entries: [] },
  };
}

export function createStandard75MarkSections() {
  return [
    {
      sectionId: makeSectionId(),
      sectionName: 'PART A',
      instructions: 'Answer all questions.',
      displayOrder: 0,
      questionTypes: ['short_answer'],
      questionFormatHint: 'Concise conceptual or definition questions',
      answerStyleHint: '2-3 sentences or key bullet points',
      questionSlots: 10,
      requiredAnswers: 10,
      selectionRule: 'answer_all',
      marksConfiguration: { mode: 'uniform', marksPerQuestion: 2, perQuestionMarks: [] },
      choiceGroups: [],
      unitDistribution: { mode: 'marks', entries: [] },
      difficultyDistribution: { mode: 'percentage', entries: [] },
      bloomDistribution: { mode: 'percentage', entries: [] },
    },
    {
      sectionId: makeSectionId(),
      sectionName: 'PART B',
      instructions: 'Answer either (a) or (b) from each question.',
      displayOrder: 1,
      questionTypes: ['descriptive'],
      questionFormatHint: 'Analytical or problem-solving questions',
      answerStyleHint: 'Structured explanation with examples',
      questionSlots: 10,
      requiredAnswers: 5,
      selectionRule: 'either_or',
      marksConfiguration: { mode: 'uniform', marksPerQuestion: 5, perQuestionMarks: [] },
      choiceGroups: Array.from({ length: 5 }, (_, i) => ({
        groupId: makeGroupId(i + 1),
        label: `Q${11 + i} (a or b)`,
        alternativeCount: 2,
        requiredInGroup: 1,
        marksPerAnswer: 5,
        unitLabels: [],
      })),
      unitDistribution: { mode: 'marks', entries: [] },
      difficultyDistribution: { mode: 'percentage', entries: [] },
      bloomDistribution: { mode: 'percentage', entries: [] },
    },
    {
      sectionId: makeSectionId(),
      sectionName: 'PART C',
      instructions: 'Answer either (a) or (b) from each question.',
      displayOrder: 2,
      questionTypes: ['essay'],
      questionFormatHint: 'In-depth long-form or design questions',
      answerStyleHint: 'Introduction, headings, diagrams/examples, conclusion',
      questionSlots: 6,
      requiredAnswers: 3,
      selectionRule: 'either_or',
      marksConfiguration: { mode: 'uniform', marksPerQuestion: 10, perQuestionMarks: [] },
      choiceGroups: Array.from({ length: 3 }, (_, i) => ({
        groupId: makeGroupId(i + 1),
        label: `Q${16 + i} (a or b)`,
        alternativeCount: 2,
        requiredInGroup: 1,
        marksPerAnswer: 10,
        unitLabels: [],
      })),
      unitDistribution: { mode: 'marks', entries: [] },
      difficultyDistribution: { mode: 'percentage', entries: [] },
      bloomDistribution: { mode: 'percentage', entries: [] },
    },
  ];
}

export function formatDuration(minutes) {
  const num = Number(minutes) || 0;
  if (num <= 0) return '—';
  const h = Math.floor(num / 60);
  const m = num % 60;
  if (h && m) return `${h} hr ${m} min`;
  if (h) return `${h} Hour${h === 1 ? '' : 's'}`;
  return `${m} min`;
}
