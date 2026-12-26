import { describe, it, expect } from 'vitest';
import {
  allocateByPercentage,
  calculatePatternMarks,
  calculateSectionMarks,
} from '../src/services/validation/marksCalculator.service.js';
import { validateExaminationPattern } from '../src/services/validation/patternValidator.service.js';

function makeBase75Pattern(overrides = {}) {
  return {
    patternName: 'Model Exam 75 Marks',
    examinationTitle: 'MODEL EXAMINATION',
    subjectId: '65f000000000000000000001',
    durationMinutes: 180,
    maximumMarks: 75,
    isTemplate: false,
    sections: [
      {
        sectionId: 'part_a',
        sectionName: 'PART A',
        questionTypes: ['short_answer'],
        questionSlots: 10,
        requiredAnswers: 10,
        selectionRule: 'answer_all',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 2, perQuestionMarks: [] },
        choiceGroups: [],
      },
      {
        sectionId: 'part_b',
        sectionName: 'PART B',
        questionTypes: ['descriptive'],
        questionSlots: 10,
        requiredAnswers: 5,
        selectionRule: 'either_or',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 5, perQuestionMarks: [] },
        choiceGroups: Array.from({ length: 5 }, (_, i) => ({
          groupId: `b_${i + 1}`,
          label: `Q${11 + i}`,
          alternativeCount: 2,
          requiredInGroup: 1,
          marksPerAnswer: 5,
        })),
      },
      {
        sectionId: 'part_c',
        sectionName: 'PART C',
        questionTypes: ['essay'],
        questionSlots: 6,
        requiredAnswers: 3,
        selectionRule: 'either_or',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 10, perQuestionMarks: [] },
        choiceGroups: Array.from({ length: 3 }, (_, i) => ({
          groupId: `c_${i + 1}`,
          label: `Q${16 + i}`,
          alternativeCount: 2,
          requiredInGroup: 1,
          marksPerAnswer: 10,
        })),
      },
    ],
    ...overrides,
  };
}

describe('Marks Calculator Service', () => {
  it('calculates 75-mark paper with Answer All + Either/Or without double counting', () => {
    const summary = calculatePatternMarks(makeBase75Pattern());
    expect(summary.totalSections).toBe(3);
    expect(summary.totalDisplayedQuestions).toBe(26); // 10 + 10 + 6
    expect(summary.totalRequiredAnswers).toBe(18); // 10 + 5 + 3
    expect(summary.sectionBreakdowns[0].totalMarks).toBe(20);
    expect(summary.sectionBreakdowns[1].totalMarks).toBe(25);
    expect(summary.sectionBreakdowns[2].totalMarks).toBe(30);
    expect(summary.totalMarks).toBe(75);
  });

  it('calculates Answer Any N and Grouped Choice rules accurately', () => {
    const anyN = calculateSectionMarks({
      sectionId: 's1',
      sectionName: 'ANY 5',
      selectionRule: 'answer_any_n',
      questionSlots: 10,
      requiredAnswers: 5,
      marksConfiguration: { mode: 'uniform', marksPerQuestion: 4 },
    });
    expect(anyN.displayedQuestions).toBe(10);
    expect(anyN.requiredAnswers).toBe(5);
    expect(anyN.totalMarks).toBe(20);

    const grouped = calculateSectionMarks({
      sectionId: 's2',
      sectionName: 'GROUPED',
      selectionRule: 'grouped_choice',
      choiceGroups: [
        { groupId: 'g1', alternativeCount: 3, requiredInGroup: 2, marksPerAnswer: 5 },
        { groupId: 'g2', alternativeCount: 4, requiredInGroup: 2, marksPerAnswer: 10 },
      ],
    });
    expect(grouped.displayedQuestions).toBe(7);
    expect(grouped.requiredAnswers).toBe(4);
    expect(grouped.totalMarks).toBe(30);
  });

  it('handles custom per-question marks and percentage rounding deterministically', () => {
    const custom = calculateSectionMarks({
      sectionId: 'c1',
      selectionRule: 'answer_all',
      questionSlots: 3,
      marksConfiguration: { mode: 'custom', perQuestionMarks: [2, 3, 5] },
    });
    expect(custom.totalMarks).toBe(10);

    const rounded = allocateByPercentage(75, [
      { key: 'easy', label: 'Easy', percentage: 30 },
      { key: 'medium', label: 'Medium', percentage: 50 },
      { key: 'hard', label: 'Hard', percentage: 20 },
    ]);
    const sum = rounded.reduce((s, r) => s + r.targetValue, 0);
    expect(sum).toBe(75);
  });
});

describe('Pattern Validator Service — Rules & Edge Cases', () => {
  it('validates a complete 75-mark pattern with distributions and syllabus units', () => {
    const pattern = makeBase75Pattern({
      unitDistribution: {
        mode: 'marks',
        entries: [
          { unitLabel: 'Unit I', value: 25 },
          { unitLabel: 'Unit II', value: 25 },
          { unitLabel: 'Unit III', value: 25 },
        ],
      },
      difficultyDistribution: {
        mode: 'percentage',
        entries: [
          { level: 'easy', value: 30 },
          { level: 'medium', value: 50 },
          { level: 'hard', value: 20 },
        ],
      },
      bloomDistribution: {
        mode: 'percentage',
        entries: [
          { level: 'remember', value: 20 },
          { level: 'understand', value: 30 },
          { level: 'apply', value: 30 },
          { level: 'analyze', value: 20 },
        ],
      },
    });

    const res = validateExaminationPattern(pattern, {
      syllabusUnits: [{ unitLabel: 'Unit I' }, { unitLabel: 'Unit II' }, { unitLabel: 'Unit III' }],
    });
    expect(res.isValid).toBe(true);
    expect(res.errors).toHaveLength(0);
    expect(res.calculatedSummary.totalMarks).toBe(75);
  });

  it('blocks zero questions, zero marks, negative marks, and total marks mismatch', () => {
    const bad = makeBase75Pattern({
      maximumMarks: 100,
      sections: [
        {
          sectionId: 's1',
          sectionName: 'PART A',
          questionTypes: ['mcq'],
          questionSlots: 0,
          requiredAnswers: 0,
          selectionRule: 'answer_all',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: 0 },
        },
        {
          sectionId: 's2',
          sectionName: 'PART B',
          questionTypes: ['short_answer'],
          questionSlots: 5,
          requiredAnswers: 5,
          selectionRule: 'answer_all',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: -2 },
        },
      ],
    });

    const res = validateExaminationPattern(bad);
    expect(res.isValid).toBe(false);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('INVALID_QUESTION_COUNT');
    expect(codes).toContain('INVALID_MARKS');
    expect(codes).toContain('TOTAL_MARKS_MISMATCH');
  });

  it('blocks required answers exceeding slots and inconsistent choice groups', () => {
    const bad = makeBase75Pattern({
      maximumMarks: 20,
      sections: [
        {
          sectionId: 'anyn',
          sectionName: 'PART A',
          questionTypes: ['short_answer'],
          questionSlots: 4,
          requiredAnswers: 6,
          selectionRule: 'answer_any_n',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: 2 },
        },
        {
          sectionId: 'odd_eo',
          sectionName: 'PART B',
          questionTypes: ['descriptive'],
          questionSlots: 5,
          requiredAnswers: 2,
          selectionRule: 'either_or',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: 5 },
          choiceGroups: [],
        },
        {
          sectionId: 'bad_grp',
          sectionName: 'PART C',
          questionTypes: ['essay'],
          selectionRule: 'grouped_choice',
          choiceGroups: [
            { groupId: 'dup', alternativeCount: 2, requiredInGroup: 3, marksPerAnswer: 5 },
            { groupId: 'dup', alternativeCount: 1, requiredInGroup: 1, marksPerAnswer: 5 },
          ],
        },
      ],
    });

    const res = validateExaminationPattern(bad);
    expect(res.isValid).toBe(false);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('REQUIRED_EXCEEDS_SLOTS');
    expect(codes).toContain('ODD_EITHER_OR_SLOTS');
    expect(codes).toContain('DUPLICATE_GROUP_ID');
    expect(codes).toContain('GROUP_REQUIRED_EXCEEDS_ALTERNATIVES');
    expect(codes).toContain('INVALID_GROUP_ALTERNATIVES');
  });

  it('blocks distributions exceeding 100% or section marks, and warns on missing syllabus units', () => {
    const bad = makeBase75Pattern({
      unitDistribution: {
        mode: 'marks',
        entries: [
          { unitLabel: 'Unit I', value: 40 },
          { unitLabel: 'Unit II', value: 50 }, // 90 > 75
        ],
      },
      difficultyDistribution: {
        mode: 'percentage',
        entries: [
          { level: 'easy', value: 60 },
          { level: 'medium', value: 40 },
          { level: 'hard', value: 20 }, // 120% > 100%
        ],
      },
    });

    const res = validateExaminationPattern(bad, { syllabusUnits: [] });
    expect(res.isValid).toBe(false);
    expect(res.errors.map((e) => e.code)).toContain('DISTRIBUTION_MARKS_MISMATCH');
    expect(res.errors.map((e) => e.code)).toContain('DISTRIBUTION_EXCEEDS_100');
    expect(res.warnings.map((w) => w.code)).toContain('SYLLABUS_UNITS_MISSING');
  });
});
