import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFParse } from 'pdf-parse';
import { BUILTIN_TEMPLATES, normalizeTextForPdf } from '../src/services/exporters/templateDefaults.js';
import {
  generateAnswerKeyPdf,
  generateQuestionPaperPdf,
} from '../src/services/exporters/pdfExporter.service.js';
import {
  generateAnswerKeyDocx,
  generateQuestionPaperDocx,
} from '../src/services/exporters/docxExporter.service.js';

const SAMPLE_PAPER = {
  title: 'CS301 — Model Examination',
  totalMarks: 22,
  answerableMarks: 14,
  header: {
    institutionName: 'DYC Institute of Technology',
    department: 'Department of Computer Science',
    examinationTitle: 'MODEL EXAMINATION 2026',
    subjectName: 'Database Management Systems',
    subjectCode: 'CS301',
    semester: 'Semester V',
    academicYear: '2026-27',
    examinationDate: '2026-12-20T00:00:00.000Z',
    durationMinutes: 180,
    maximumMarks: 14,
    generalInstructions: [
      'Answer all questions in Part A.',
      'For Part B, answer either (a) or (b).',
    ],
  },
  patternSnapshot: {
    sections: [
      { sectionId: 'part_a', sectionName: 'PART A', displayOrder: 0, selectionRule: 'answer_all', instructions: 'Answer all questions.' },
      { sectionId: 'part_b', sectionName: 'PART B', displayOrder: 1, selectionRule: 'either_or', instructions: 'Answer either (a) or (b).' },
    ],
  },
};

const SAMPLE_QUESTIONS = [
  {
    id: 'q1',
    sectionId: 'part_a',
    sectionName: 'PART A',
    questionNumber: 1,
    displayLabel: '1',
    orderIndex: 0,
    selectionRule: 'answer_all',
    questionType: 'mcq',
    text: 'Which complexity satisfies T(n) ≤ O(n log n) for balanced binary search trees?',
    options: ['Θ(1)', 'O(log n)', 'Ω(n²)', 'O(n log n)'],
    marks: 2,
    unit: 'Unit I',
    difficulty: 'easy',
    bloomLevel: 'remember',
  },
  {
    id: 'q2',
    sectionId: 'part_a',
    sectionName: 'PART A',
    questionNumber: 2,
    displayLabel: '2',
    orderIndex: 1,
    selectionRule: 'answer_all',
    questionType: 'short_answer',
    text: 'Define normalization α → β in relational schema design. ' + 'Explain functional dependency preservation carefully. '.repeat(8),
    marks: 2,
    unit: 'Unit II',
    difficulty: 'medium',
    bloomLevel: 'understand',
  },
  {
    id: 'q3a',
    sectionId: 'part_b',
    sectionName: 'PART B',
    questionNumber: 3,
    displayLabel: '3(a)',
    orderIndex: 2,
    choiceGroupId: 'g1',
    alternativeTag: 'a',
    selectionRule: 'either_or',
    questionType: 'descriptive',
    text: 'Explain B+ Tree indexing architecture with insertion and deletion steps.',
    marks: 10,
    unit: 'Unit III',
    difficulty: 'hard',
    bloomLevel: 'analyze',
  },
  {
    id: 'q3b',
    sectionId: 'part_b',
    sectionName: 'PART B',
    questionNumber: 3,
    displayLabel: '3(b)',
    orderIndex: 3,
    choiceGroupId: 'g1',
    alternativeTag: 'b',
    selectionRule: 'either_or',
    questionType: 'programming',
    text: 'Write an SQL query using JOIN and GROUP BY to list top departments.',
    marks: 10,
    unit: 'Unit IV',
    difficulty: 'medium',
    bloomLevel: 'apply',
  },
];

const SECRET_SENTINEL = 'SECRET_ANSWER_SENTINEL_99481';

const SAMPLE_ANSWERS = [
  {
    questionId: 'q1',
    questionNumber: 1,
    displayLabel: '1',
    allocatedMarks: 2,
    correctAnswer: `Option D — ${SECRET_SENTINEL}`,
    explanation: 'Balanced BST operations run in logarithmic height; sorting n items takes O(n log n).',
    expectedAnswerPoints: ['Identify O(n log n)', 'Mention height balance'],
    markingScheme: [{ criterion: 'Correct MCQ choice', marks: 2 }],
    alternativeAcceptableAnswers: [],
  },
  {
    questionId: 'q2',
    questionNumber: 2,
    displayLabel: '2',
    allocatedMarks: 2,
    correctAnswer: `BCNF eliminates non-trivial anomalies — ${SECRET_SENTINEL}.`,
    explanation: 'Every determinant must be a candidate key.',
    expectedAnswerPoints: ['Definition', 'Anomaly reduction'],
    markingScheme: [
      { criterion: 'Definition', marks: 1 },
      { criterion: 'Example', marks: 1 },
    ],
    stepByStepSolution: 'Step 1: Compute closure. Step 2: Check candidate keys.',
  },
  {
    questionId: 'q3b',
    questionNumber: 3,
    displayLabel: '3(b)',
    allocatedMarks: 10,
    correctAnswer: 'Use INNER JOIN with aggregate COUNT(*) and ORDER BY DESC.',
    explanation: 'Filters matching tuples before aggregating by department.',
    codeSolution: {
      language: 'sql',
      code: 'SELECT dept_name, COUNT(*) AS emp_count FROM employees JOIN dept USING (dept_id) GROUP BY dept_name;',
      expectedOutput: 'CSE | 42',
    },
    markingScheme: [
      { criterion: 'JOIN syntax', marks: 4 },
      { criterion: 'GROUP BY clause', marks: 6 },
    ],
    alternativeAcceptableAnswers: ['WHERE-clause equi-join variant'],
  },
];

async function extractPdfText(buffer) {
  const parser = new PDFParse({ data: buffer });
  const res = await parser.getText();
  await parser.destroy();
  return res.text || '';
}

async function extractDocxText(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml').async('string');
  return xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

describe('Phase 5 Document Exporters (PDF & DOCX)', () => {
  it('normalizes Unicode math symbols safely for PDF standard fonts', () => {
    const out = normalizeTextForPdf('T(n) ≤ O(n²) where α → β ≠ γ × δ');
    expect(out).toContain('<=');
    expect(out).toContain('alpha -> beta != gamma x delta');
  });

  it('generates valid Question Paper PDF across all 4 built-in templates with ZERO answer leakage', async () => {
    for (const template of BUILTIN_TEMPLATES) {
      const pdf = await generateQuestionPaperPdf({
        paper: SAMPLE_PAPER,
        questions: SAMPLE_QUESTIONS,
        template,
      });
      expect(Buffer.isBuffer(pdf)).toBe(true);
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

      const text = await extractPdfText(pdf);
      expect(text).toContain('DYC INSTITUTE OF TECHNOLOGY');
      expect(text).not.toContain('DEPARTMENT OF DEPARTMENT OF');
      expect(text).toContain('Theta(1)');
      expect(text).toContain('PART A');
      expect(text).toContain('PART B');
      expect(text).toContain('OR');
      expect(text).not.toContain(SECRET_SENTINEL);
      expect(text).not.toContain('BCNF eliminates non-trivial anomalies');
    }
  });

  it('generates valid Answer Key PDF containing answers, marking scheme, SQL code, and steps', async () => {
    const pdf = await generateAnswerKeyPdf({
      paper: SAMPLE_PAPER,
      questions: SAMPLE_QUESTIONS,
      answers: SAMPLE_ANSWERS,
      template: BUILTIN_TEMPLATES[0],
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const parser = new PDFParse({ data: pdf });
    const parsed = await parser.getText();
    await parser.destroy();
    // 3 compact answers must fit on a single page — no extra blank/trailing pages!
    expect(parsed.total).toBe(1);
    const text = (parsed.text || '').replace(/\s+/g, ' ');
    expect(text).toContain('CONFIDENTIAL');
    expect(text).toContain(SECRET_SENTINEL);
    expect(text).toContain('GROUP BY dept_name');
    expect(text).toContain('Step 1: Compute closure');
    expect(text).toContain('Mark Allocation');
  });

  it('does not overlap MCQ options and produces zero extra blank pages in PDF', async () => {
    const mcqs = Array.from({ length: 10 }, (_, idx) => ({
      id: `mcq${idx}`,
      sectionId: 'part_a',
      sectionName: 'PART A',
      questionNumber: idx + 1,
      displayLabel: String(idx + 1),
      orderIndex: idx,
      selectionRule: 'answer_all',
      questionType: 'mcq',
      text: `Question ${idx + 1}: When designing a client-server Java application using Socket and ServerSocket, which option best explains the lifecycle and behavior?`,
      options: [
        'ServerSocket listens continuously on a specified port and accepts incoming client connections.',
        'Socket is exclusively used on the server side to bind a port without accepting clients.',
        'Both classes must be instantiated on UDP datagram streams simultaneously.',
        'Neither class supports bidirectional TCP stream communication in Java.',
      ],
      marks: 1,
      unit: `Unit ${(idx % 5) + 1}`,
      difficulty: 'medium',
      bloomLevel: 'understand',
    }));

    const pdf = await generateQuestionPaperPdf({
      paper: { ...SAMPLE_PAPER, answerableMarks: 10, patternSnapshot: { sections: [{ sectionId: 'part_a', sectionName: 'PART A', displayOrder: 0, selectionRule: 'answer_all', instructions: 'Answer all questions.' }] } },
      questions: mcqs,
      template: BUILTIN_TEMPLATES[0],
    });
    const parser = new PDFParse({ data: pdf });
    const parsed = await parser.getText();
    await parser.destroy();
    // 10 multi-line MCQs fit cleanly on 2 pages (no orphan 3rd/4th blank pages)
    expect(parsed.total).toBeLessThanOrEqual(2);
    expect(parsed.text).toContain('Page 1 of');
    expect(parsed.text).toContain('TOTAL: 10 MARKS');
  });

  it('handles multi-page Question Paper PDF with many long questions', async () => {
    const manyQuestions = Array.from({ length: 28 }, (_, idx) => ({
      id: `mq${idx}`,
      sectionId: idx < 14 ? 'part_a' : 'part_b',
      sectionName: idx < 14 ? 'PART A' : 'PART B',
      questionNumber: idx + 1,
      displayLabel: String(idx + 1),
      orderIndex: idx,
      selectionRule: 'answer_all',
      questionType: 'descriptive',
      text: `Long academic examination question ${idx + 1}: ` + 'Explain architecture, trade-offs, and invariants. '.repeat(6),
      marks: 5,
      unit: `Unit ${(idx % 5) + 1}`,
      difficulty: 'medium',
      bloomLevel: 'analyze',
    }));

    const pdf = await generateQuestionPaperPdf({
      paper: { ...SAMPLE_PAPER, answerableMarks: 140 },
      questions: manyQuestions,
      template: BUILTIN_TEMPLATES[1],
    });
    const parser = new PDFParse({ data: pdf });
    const res = await parser.getText();
    await parser.destroy();
    expect(res.total).toBeGreaterThanOrEqual(2);
    expect(res.text).toContain('Page 1 of');
  });

  it('generates editable Question Paper DOCX with ZERO answer leakage', async () => {
    const docx = await generateQuestionPaperDocx({
      paper: SAMPLE_PAPER,
      questions: SAMPLE_QUESTIONS,
      template: BUILTIN_TEMPLATES[0],
    });
    expect(Buffer.isBuffer(docx)).toBe(true);
    const text = await extractDocxText(docx);
    expect(text).toContain('DYC INSTITUTE OF TECHNOLOGY');
    expect(text).not.toContain('DEPARTMENT OF DEPARTMENT OF');
    expect(text).toContain('PART A');
    expect(text).toContain('OR');
    expect(text).toContain('T(n) ≤ O(n log n)');
    expect(text).not.toContain(SECRET_SENTINEL);
  });

  it('generates editable Answer Key DOCX with answers, code, and marking schemes', async () => {
    const docx = await generateAnswerKeyDocx({
      paper: SAMPLE_PAPER,
      questions: SAMPLE_QUESTIONS,
      answers: SAMPLE_ANSWERS,
      template: BUILTIN_TEMPLATES[1],
    });
    const text = await extractDocxText(docx);
    expect(text).toContain('FACULTY ANSWER KEY');
    expect(text).toContain(SECRET_SENTINEL);
    expect(text).toContain('SELECT dept_name');
    expect(text).toContain('JOIN syntax');
  });
});
