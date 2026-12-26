import { GENERATION_MODES, REVIEW_STATUS } from '../../constants/generation.js';
import { roundMarks } from './marksCalculator.service.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'explain',
  'define', 'write', 'describe', 'discuss', 'compare', 'differentiate',
  'between', 'about', 'short', 'note', 'briefly', 'give', 'list', 'are',
]);

function normalizeForSimilarity(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

export function computeQuestionSimilarity(textA, textB) {
  const setA = new Set(normalizeForSimilarity(textA));
  const setB = new Set(normalizeForSimilarity(textB));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? Math.round((intersection / union) * 100) / 100 : 0;
}

function normalizeUnit(label = '') {
  return String(label)
    .toLowerCase()
    .replace(/[-–—:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic Quality Assurance Engine.
 * Validates structure, marks, unit/difficulty/Bloom distributions, duplicates,
 * syllabus scope, source references, and answer-key consistency.
 */
export function runQualityAssurance({
  paper,
  questions = [],
  answers = [],
  syllabusUnits = [],
}) {
  const structuralErrors = [];
  const unitIssues = [];
  const difficultyIssues = [];
  const bloomIssues = [];
  const contentWarnings = [];
  const answerIssues = [];
  const duplicatePairs = [];

  const blueprint = Array.isArray(paper.blueprint) ? paper.blueprint : [];
  const mode = paper.mode || GENERATION_MODES.SYLLABUS;
  const requiresSourceRefs =
    mode === GENERATION_MODES.STUDY_MATERIAL || mode === GENERATION_MODES.COMBINED;

  const questionBySlot = new Map(questions.map((q) => [q.slotId, q]));
  const answerByQuestionId = new Map(answers.map((a) => [String(a.questionId), a]));
  const allowedUnitSet = new Set(syllabusUnits.map((u) => normalizeUnit(u.unitLabel)));

  // 1. Structural validation against blueprint
  if (questions.length !== blueprint.length) {
    structuralErrors.push({
      code: 'QUESTION_COUNT_MISMATCH',
      message: `Expected ${blueprint.length} generated questions from blueprint, found ${questions.length}.`,
    });
  }

  let answerableMarksActual = 0;
  for (const slot of blueprint) {
    const q = questionBySlot.get(slot.slotId);
    if (!q) {
      structuralErrors.push({
        code: 'MISSING_SLOT_QUESTION',
        slotId: slot.slotId,
        message: `Missing generated question for ${slot.sectionName} Q${slot.displayLabel}.`,
      });
      continue;
    }

    if (slot.countsTowardTotal) {
      answerableMarksActual = roundMarks(answerableMarksActual + Number(q.marks || 0));
    }

    if (roundMarks(q.marks) !== roundMarks(slot.marks)) {
      structuralErrors.push({
        code: 'SLOT_MARKS_MISMATCH',
        slotId: slot.slotId,
        message: `Q${slot.displayLabel}: marks (${q.marks}) do not match blueprint (${slot.marks}).`,
      });
    }

    if (q.questionType !== slot.questionType) {
      structuralErrors.push({
        code: 'SLOT_TYPE_MISMATCH',
        slotId: slot.slotId,
        message: `Q${slot.displayLabel}: question type "${q.questionType}" does not match blueprint "${slot.questionType}".`,
      });
    }

    if (!q.text || q.text.trim().length < 8) {
      contentWarnings.push({
        code: 'INCOMPLETE_QUESTION',
        questionId: String(q._id || q.id),
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} text looks incomplete or too short.`,
      });
    }

    if (q.questionType === 'mcq' && (!Array.isArray(q.options) || q.options.length < 4)) {
      structuralErrors.push({
        code: 'MCQ_OPTIONS_MISSING',
        slotId: slot.slotId,
        message: `Q${slot.displayLabel}: MCQ must include 4 options (found ${q.options?.length || 0}).`,
      });
    }

    if (!q.unit || !q.unit.trim()) {
      unitIssues.push({
        code: 'MISSING_UNIT_ASSIGNMENT',
        questionId: String(q._id || q.id),
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} has no unit assignment.`,
      });
    } else if (
      (mode === GENERATION_MODES.SYLLABUS || mode === GENERATION_MODES.COMBINED) &&
      allowedUnitSet.size > 0 &&
      !allowedUnitSet.has(normalizeUnit(q.unit))
    ) {
      unitIssues.push({
        code: 'OUT_OF_SCOPE_UNIT',
        questionId: String(q._id || q.id),
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} references unit "${q.unit}", which is outside the approved syllabus.`,
      });
    }

    if (requiresSourceRefs && (!Array.isArray(q.sourceReferences) || q.sourceReferences.length === 0)) {
      contentWarnings.push({
        code: 'MISSING_SOURCE_EVIDENCE',
        questionId: String(q._id || q.id),
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} has no retrieved study material citation.`,
      });
    }
  }

  if (Math.abs(answerableMarksActual - roundMarks(paper.answerableMarks)) > 0.01) {
    structuralErrors.push({
      code: 'TOTAL_MARKS_MISMATCH',
      message: `Generated answerable marks (${answerableMarksActual}) do not match blueprint (${paper.answerableMarks}).`,
    });
  }

  // 2. Unit-wise, Difficulty, and Bloom's comparison (on answerable slots)
  const expectedUnits = new Map();
  const actualUnits = new Map();
  const expectedDiff = new Map();
  const actualDiff = new Map();
  const expectedBloom = new Map();
  const actualBloom = new Map();

  for (const slot of blueprint) {
    if (!slot.countsTowardTotal) continue;
    const uk = normalizeUnit(slot.unit);
    expectedUnits.set(uk, (expectedUnits.get(uk) || 0) + slot.marks);
    expectedDiff.set(slot.difficulty, (expectedDiff.get(slot.difficulty) || 0) + 1);
    expectedBloom.set(slot.bloomLevel, (expectedBloom.get(slot.bloomLevel) || 0) + 1);

    const q = questionBySlot.get(slot.slotId);
    if (!q) continue;
    const quk = normalizeUnit(q.unit);
    actualUnits.set(quk, (actualUnits.get(quk) || 0) + Number(q.marks || 0));
    actualDiff.set(q.difficulty, (actualDiff.get(q.difficulty) || 0) + 1);
    actualBloom.set(q.bloomLevel, (actualBloom.get(q.bloomLevel) || 0) + 1);
  }

  for (const [uk, expMarks] of expectedUnits.entries()) {
    const actMarks = roundMarks(actualUnits.get(uk) || 0);
    if (Math.abs(actMarks - roundMarks(expMarks)) > 0.01) {
      unitIssues.push({
        code: 'UNIT_MARKS_MISMATCH',
        unit: uk,
        message: `Unit "${uk}": generated ${actMarks} marks vs blueprint ${expMarks} marks.`,
      });
    }
  }

  for (const [diff, expCount] of expectedDiff.entries()) {
    const actCount = actualDiff.get(diff) || 0;
    if (actCount !== expCount) {
      difficultyIssues.push({
        code: 'DIFFICULTY_MISMATCH',
        level: diff,
        message: `Difficulty "${diff}": ${actCount} generated vs ${expCount} expected.`,
      });
    }
  }

  for (const [bloom, expCount] of expectedBloom.entries()) {
    const actCount = actualBloom.get(bloom) || 0;
    if (actCount !== expCount) {
      bloomIssues.push({
        code: 'BLOOM_MISMATCH',
        level: bloom,
        message: `Bloom's "${bloom}": ${actCount} generated vs ${expCount} expected.`,
      });
    }
  }

  // 3. Duplicate & near-duplicate question detection
  for (let i = 0; i < questions.length; i += 1) {
    for (let j = i + 1; j < questions.length; j += 1) {
      const qa = questions[i];
      const qb = questions[j];
      const sim = computeQuestionSimilarity(qa.text, qb.text);
      if (sim >= 0.72) {
        const pair = {
          questionA: qa.displayLabel,
          questionB: qb.displayLabel,
          similarity: sim,
          message: `Q${qa.displayLabel} and Q${qb.displayLabel} appear highly similar (${Math.round(sim * 100)}% token overlap).`,
        };
        duplicatePairs.push(pair);
        contentWarnings.push({
          code: sim >= 0.9 ? 'DUPLICATE_QUESTION' : 'SIMILAR_QUESTION',
          ...pair,
        });
      }
    }
  }

  // 4. Answer key & marking scheme consistency
  for (const q of questions) {
    const qid = String(q._id || q.id);
    const ans = answerByQuestionId.get(qid);
    if (!ans) {
      answerIssues.push({
        code: 'MISSING_ANSWER',
        questionId: qid,
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} is missing a generated answer record.`,
      });
      continue;
    }

    if (!ans.correctAnswer || !ans.correctAnswer.trim()) {
      answerIssues.push({
        code: 'EMPTY_ANSWER',
        questionId: qid,
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} has an empty answer.`,
      });
    }

    const schemeSum = roundMarks(
      (ans.markingScheme || []).reduce((sum, item) => sum + (Number(item.marks) || 0), 0)
    );
    if (schemeSum > roundMarks(q.marks) + 0.01) {
      answerIssues.push({
        code: 'MARKING_SCHEME_EXCEEDS_MARKS',
        questionId: qid,
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel}: marking scheme total (${schemeSum}) exceeds allocated marks (${q.marks}).`,
      });
    }

    if (ans.needsRegeneration) {
      answerIssues.push({
        code: 'ANSWER_NEEDS_REGENERATION',
        questionId: qid,
        displayLabel: q.displayLabel,
        message: `Q${q.displayLabel} was edited; its answer should be regenerated or reviewed.`,
      });
    }
  }

  const isValid =
    structuralErrors.length === 0 &&
    !answerIssues.some((i) => i.code === 'MISSING_ANSWER' || i.code === 'MARKING_SCHEME_EXCEEDS_MARKS');

  return {
    isValid,
    structuralErrors,
    unitIssues,
    difficultyIssues,
    bloomIssues,
    contentWarnings,
    answerIssues,
    duplicatePairs,
    coverageSummary: paper.validationReport?.coverageSummary || null,
    checkedAt: new Date(),
  };
}

export function deriveReviewStatusForQuestion({ hasSourceRefs, mode, hasError, hasWarning, facultyEdited }) {
  if (facultyEdited) return REVIEW_STATUS.FACULTY_APPROVED;
  if (hasError) return REVIEW_STATUS.VALIDATION_FAILED;
  if (hasWarning) return REVIEW_STATUS.NEEDS_REVIEW;
  if (mode !== GENERATION_MODES.SYLLABUS && hasSourceRefs) {
    return REVIEW_STATUS.SOURCE_SUPPORTED;
  }
  return REVIEW_STATUS.GENERATED;
}
