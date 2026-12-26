import { PAPER_STATUS, REVIEW_STATUS } from '../../constants/generation.js';
import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { Question } from '../../models/Question.model.js';
import { Answer } from '../../models/Answer.model.js';
import { AnswerKey } from '../../models/AnswerKey.model.js';
import { QuestionPaperVersion } from '../../models/QuestionPaperVersion.model.js';
import { ApprovalRecord } from '../../models/ApprovalRecord.model.js';
import { runPaperQualityValidation } from '../generation/generationPipeline.service.js';
import { roundMarks } from '../validation/marksCalculator.service.js';
import { ApiError } from '../../utils/ApiError.js';

export function mapPaperStatusToVersionStatus(status) {
  switch (status) {
    case PAPER_STATUS.FACULTY_APPROVED:
      return 'APPROVED';
    case PAPER_STATUS.ARCHIVED:
      return 'ARCHIVED';
    case PAPER_STATUS.VALIDATION_FAILED:
      return 'VALIDATION_FAILED';
    case PAPER_STATUS.NEEDS_REVIEW:
      return 'NEEDS_REVIEW';
    case PAPER_STATUS.GENERATED:
      return 'GENERATED';
    default:
      return 'DRAFT';
  }
}

function serializeQuestionForSnapshot(q) {
  const json = typeof q.toJSON === 'function' ? q.toJSON() : { ...q };
  return {
    id: json.id || (q._id ? String(q._id) : undefined),
    slotId: json.slotId,
    sectionId: json.sectionId,
    sectionName: json.sectionName,
    questionNumber: json.questionNumber,
    displayLabel: json.displayLabel,
    orderIndex: json.orderIndex,
    choiceGroupId: json.choiceGroupId ?? null,
    alternativeTag: json.alternativeTag ?? null,
    selectionRule: json.selectionRule,
    questionType: json.questionType,
    text: json.text,
    instructions: json.instructions || '',
    options: json.options || [],
    unit: json.unit,
    unitNumber: json.unitNumber ?? null,
    topic: json.topic || '',
    marks: json.marks,
    difficulty: json.difficulty,
    bloomLevel: json.bloomLevel,
    sourceReferences: json.sourceReferences || [],
    reviewStatus: json.reviewStatus,
    validationNotes: json.validationNotes || [],
    facultyEdited: Boolean(json.facultyEdited),
    lastEditedAt: json.lastEditedAt || null,
  };
}

function serializeAnswerForSnapshot(a) {
  const json = typeof a.toJSON === 'function' ? a.toJSON() : { ...a };
  return {
    id: json.id || (a._id ? String(a._id) : undefined),
    questionId: json.questionId ? String(json.questionId) : undefined,
    questionNumber: json.questionNumber,
    displayLabel: json.displayLabel,
    allocatedMarks: json.allocatedMarks,
    correctAnswer: json.correctAnswer,
    explanation: json.explanation || '',
    expectedAnswerPoints: json.expectedAnswerPoints || [],
    markingScheme: json.markingScheme || [],
    stepByStepSolution: json.stepByStepSolution || '',
    codeSolution: json.codeSolution || { language: '', code: '', expectedOutput: '' },
    alternativeAcceptableAnswers: json.alternativeAcceptableAnswers || [],
    sourceReferences: json.sourceReferences || [],
    evidenceNote: json.evidenceNote || '',
    reviewStatus: json.reviewStatus,
    validationNotes: json.validationNotes || [],
    needsRegeneration: Boolean(json.needsRegeneration),
    facultyEdited: Boolean(json.facultyEdited),
    lastEditedAt: json.lastEditedAt || null,
  };
}

/**
 * Recalculates paper totalMarks, answerableMarks, displayed/required counts deterministically
 * from the live Question collection, accounting for Either/Or choice groups.
 */
export function calculatePaperMarksFromQuestions(questions = [], patternSnapshot = null) {
  const totalDisplayedQuestions = questions.length;
  const totalMarks = roundMarks(questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0));

  const sections = patternSnapshot?.sections || [];
  const sectionRuleMap = new Map(sections.map((s) => [s.sectionId, s]));

  const bySection = new Map();
  for (const q of questions) {
    if (!bySection.has(q.sectionId)) bySection.set(q.sectionId, []);
    bySection.get(q.sectionId).push(q);
  }

  let answerableMarks = 0;
  let totalRequiredAnswers = 0;

  for (const [secId, qs] of bySection.entries()) {
    const secMeta = sectionRuleMap.get(secId);
    const rule = secMeta?.selectionRule || qs[0]?.selectionRule || 'answer_all';

    if (rule === 'either_or' || rule === 'grouped_choice') {
      const grouped = new Map();
      const ungrouped = [];
      for (const q of qs) {
        if (q.choiceGroupId) {
          if (!grouped.has(q.choiceGroupId)) grouped.set(q.choiceGroupId, []);
          grouped.get(q.choiceGroupId).push(q);
        } else {
          ungrouped.push(q);
        }
      }
      for (const groupQs of grouped.values()) {
        // Count ONE alternative (max marks in the choice group), never double-count
        const maxAlt = Math.max(...groupQs.map((x) => Number(x.marks) || 0));
        answerableMarks += maxAlt;
        totalRequiredAnswers += 1;
      }
      for (const uq of ungrouped) {
        answerableMarks += Number(uq.marks) || 0;
        totalRequiredAnswers += 1;
      }
    } else if (rule === 'answer_any_n' && secMeta?.requiredAnswers > 0) {
      const requiredN = Math.min(qs.length, Number(secMeta.requiredAnswers));
      const sortedMarks = qs.map((x) => Number(x.marks) || 0).sort((a, b) => b - a);
      answerableMarks += sortedMarks.slice(0, requiredN).reduce((a, b) => a + b, 0);
      totalRequiredAnswers += requiredN;
    } else {
      answerableMarks += qs.reduce((s, x) => s + (Number(x.marks) || 0), 0);
      totalRequiredAnswers += qs.length;
    }
  }

  return {
    totalMarks,
    answerableMarks: roundMarks(answerableMarks),
    totalDisplayedQuestions,
    totalRequiredAnswers,
  };
}

/**
 * Creates a new immutable QuestionPaperVersion snapshot without overwriting any previous version.
 */
export async function createRevision({
  ownerId,
  paperId,
  modifiedBy = ownerId,
  changeDescription = 'Updated question paper',
  approvalStatus = null,
}) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const [questions, answers, latestVersion] = await Promise.all([
    Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 }),
    Answer.find({ paperId: paper._id, ownerId }).sort({ questionNumber: 1, displayLabel: 1 }),
    QuestionPaperVersion.findOne({ questionPaperId: paper._id, ownerId })
      .sort({ versionNumber: -1 })
      .select('_id versionNumber'),
  ]);

  const nextVersionNumber = latestVersion ? latestVersion.versionNumber + 1 : 1;
  const resolvedApproval = approvalStatus || mapPaperStatusToVersionStatus(paper.generationStatus);

  const versionDoc = await QuestionPaperVersion.create({
    ownerId,
    questionPaperId: paper._id,
    versionNumber: nextVersionNumber,
    previousVersionId: latestVersion?._id || null,
    titleSnapshot: paper.title,
    headerSnapshot: paper.header?.toObject ? paper.header.toObject() : paper.header || {},
    totalMarksSnapshot: paper.totalMarks,
    answerableMarksSnapshot: paper.answerableMarks,
    questionDataSnapshot: questions.map(serializeQuestionForSnapshot),
    answerDataSnapshot: answers.map(serializeAnswerForSnapshot),
    patternSnapshot: paper.patternSnapshot || {},
    validationSnapshot: paper.validationReport?.toObject
      ? paper.validationReport.toObject()
      : paper.validationReport || {},
    changeDescription: String(changeDescription || 'Revision saved').slice(0, 500),
    modifiedBy,
    approvalStatus: resolvedApproval,
  });

  paper.version = nextVersionNumber;
  paper.currentVersionId = versionDoc._id;
  await paper.save();

  return versionDoc.toJSON();
}

export async function ensureInitialRevision({ ownerId, paperId, modifiedBy = ownerId }) {
  const existing = await QuestionPaperVersion.findOne({ questionPaperId: paperId, ownerId })
    .sort({ versionNumber: -1 });
  if (existing) return existing.toJSON();
  return createRevision({
    ownerId,
    paperId,
    modifiedBy,
    changeDescription: 'Initial version snapshot',
  });
}

/**
 * If a paper was previously APPROVED and faculty makes an edit, revoke approval,
 * create an ApprovalRecord with status 'REVOKED', and require re-approval.
 */
export async function invalidateApprovalIfApproved({
  ownerId,
  paperId,
  modifiedBy = ownerId,
  reason = 'Paper edited after approval; re-approval required.',
}) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) return false;

  if (paper.generationStatus !== PAPER_STATUS.FACULTY_APPROVED) {
    return false;
  }

  paper.generationStatus = PAPER_STATUS.NEEDS_REVIEW;
  paper.approvedAt = null;
  paper.approvedBy = null;
  await paper.save();

  await AnswerKey.findOneAndUpdate(
    { paperId: paper._id, ownerId },
    {
      $set: {
        overallStatus: REVIEW_STATUS.NEEDS_REVIEW,
        approvedAt: null,
        approvedBy: null,
      },
    }
  );

  await ApprovalRecord.create({
    ownerId,
    questionPaperId: paper._id,
    versionId: paper.currentVersionId || null,
    versionNumber: paper.version || 1,
    approvedBy: modifiedBy,
    approvalStatus: 'REVOKED',
    comments: String(reason).slice(0, 1000),
    validationSnapshot: paper.validationReport?.toObject
      ? paper.validationReport.toObject()
      : paper.validationReport || {},
    approvedAt: new Date(),
  });

  return true;
}

export async function listVersions(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId }).select('_id currentVersionId version');
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const versions = await QuestionPaperVersion.find({ questionPaperId: paper._id, ownerId })
    .sort({ versionNumber: -1 })
    .populate('modifiedBy', 'name email')
    .select(
      'ownerId questionPaperId versionNumber previousVersionId titleSnapshot totalMarksSnapshot answerableMarksSnapshot changeDescription modifiedBy approvalStatus createdAt questionDataSnapshot answerDataSnapshot'
    );

  return versions.map((v) => {
    const json = v.toJSON();
    if (v.modifiedBy && typeof v.modifiedBy === 'object' && v.modifiedBy.email) {
      json.modifiedByUser = {
        id: String(v.modifiedBy._id),
        name: v.modifiedBy.name,
        email: v.modifiedBy.email,
      };
      json.modifiedBy = String(v.modifiedBy._id);
    }
    json.questionCount = (v.questionDataSnapshot || []).length;
    json.answerCount = (v.answerDataSnapshot || []).length;
    json.isCurrent = String(paper.currentVersionId || '') === json.id;
    delete json.questionDataSnapshot;
    delete json.answerDataSnapshot;
    return json;
  });
}

export async function getVersionDetail(ownerId, paperId, versionId) {
  const ver = await QuestionPaperVersion.findOne({
    _id: versionId,
    questionPaperId: paperId,
    ownerId,
  }).populate('modifiedBy', 'name email');

  if (!ver) throw ApiError.notFound('Version not found.');
  const json = ver.toJSON();
  if (ver.modifiedBy && typeof ver.modifiedBy === 'object' && ver.modifiedBy.email) {
    json.modifiedByUser = {
      id: String(ver.modifiedBy._id),
      name: ver.modifiedBy.name,
      email: ver.modifiedBy.email,
    };
    json.modifiedBy = String(ver.modifiedBy._id);
  }
  return json;
}

/**
 * Deterministic side-by-side comparison between two immutable paper versions.
 */
export async function compareVersions(ownerId, paperId, fromVersionId, toVersionId) {
  const [fromVer, toVer] = await Promise.all([
    QuestionPaperVersion.findOne({ _id: fromVersionId, questionPaperId: paperId, ownerId }),
    QuestionPaperVersion.findOne({ _id: toVersionId, questionPaperId: paperId, ownerId }),
  ]);

  if (!fromVer || !toVer) {
    throw ApiError.notFound('One or both versions to compare were not found.');
  }

  const fromQs = new Map((fromVer.questionDataSnapshot || []).map((q) => [q.slotId || q.id, q]));
  const toQs = new Map((toVer.questionDataSnapshot || []).map((q) => [q.slotId || q.id, q]));

  const addedQuestions = [];
  const removedQuestions = [];
  const modifiedQuestions = [];

  for (const [key, tq] of toQs.entries()) {
    const fq = fromQs.get(key);
    if (!fq) {
      addedQuestions.push({ key, displayLabel: tq.displayLabel, text: tq.text, marks: tq.marks, sectionName: tq.sectionName });
    } else {
      const changes = [];
      if (fq.text !== tq.text) changes.push('text');
      if (Number(fq.marks) !== Number(tq.marks)) changes.push('marks');
      if (fq.sectionId !== tq.sectionId) changes.push('section');
      if ((fq.instructions || '') !== (tq.instructions || '')) changes.push('instructions');
      if (fq.unit !== tq.unit) changes.push('unit');
      if (fq.topic !== tq.topic) changes.push('topic');
      if (JSON.stringify(fq.options || []) !== JSON.stringify(tq.options || [])) changes.push('options');
      if (changes.length > 0) {
        modifiedQuestions.push({
          key,
          displayLabel: tq.displayLabel || fq.displayLabel,
          changes,
          before: { text: fq.text, marks: fq.marks, sectionName: fq.sectionName, unit: fq.unit, topic: fq.topic },
          after: { text: tq.text, marks: tq.marks, sectionName: tq.sectionName, unit: tq.unit, topic: tq.topic },
        });
      }
    }
  }

  for (const [key, fq] of fromQs.entries()) {
    if (!toQs.has(key)) {
      removedQuestions.push({ key, displayLabel: fq.displayLabel, text: fq.text, marks: fq.marks, sectionName: fq.sectionName });
    }
  }

  const fromAns = new Map((fromVer.answerDataSnapshot || []).map((a) => [a.displayLabel || a.questionId, a]));
  const toAns = new Map((toVer.answerDataSnapshot || []).map((a) => [a.displayLabel || a.questionId, a]));
  const modifiedAnswers = [];
  for (const [key, ta] of toAns.entries()) {
    const fa = fromAns.get(key);
    if (fa && (fa.correctAnswer !== ta.correctAnswer || JSON.stringify(fa.markingScheme || []) !== JSON.stringify(ta.markingScheme || []))) {
      modifiedAnswers.push({
        key,
        displayLabel: ta.displayLabel || fa.displayLabel,
        beforeAnswerPreview: String(fa.correctAnswer || '').slice(0, 180),
        afterAnswerPreview: String(ta.correctAnswer || '').slice(0, 180),
      });
    }
  }

  const headerChanges = [];
  if (fromVer.titleSnapshot !== toVer.titleSnapshot) headerChanges.push('title');
  if (Number(fromVer.answerableMarksSnapshot) !== Number(toVer.answerableMarksSnapshot)) {
    headerChanges.push('answerableMarks');
  }
  if (JSON.stringify(fromVer.headerSnapshot || {}) !== JSON.stringify(toVer.headerSnapshot || {})) {
    headerChanges.push('header');
  }

  return {
    from: {
      id: String(fromVer._id),
      versionNumber: fromVer.versionNumber,
      approvalStatus: fromVer.approvalStatus,
      totalMarks: fromVer.totalMarksSnapshot,
      answerableMarks: fromVer.answerableMarksSnapshot,
      changeDescription: fromVer.changeDescription,
      createdAt: fromVer.createdAt,
    },
    to: {
      id: String(toVer._id),
      versionNumber: toVer.versionNumber,
      approvalStatus: toVer.approvalStatus,
      totalMarks: toVer.totalMarksSnapshot,
      answerableMarks: toVer.answerableMarksSnapshot,
      changeDescription: toVer.changeDescription,
      createdAt: toVer.createdAt,
    },
    summary: {
      addedQuestions: addedQuestions.length,
      removedQuestions: removedQuestions.length,
      modifiedQuestions: modifiedQuestions.length,
      modifiedAnswers: modifiedAnswers.length,
      marksDelta: roundMarks((toVer.answerableMarksSnapshot || 0) - (fromVer.answerableMarksSnapshot || 0)),
      headerChanges,
    },
    details: {
      addedQuestions,
      removedQuestions,
      modifiedQuestions,
      modifiedAnswers,
    },
  };
}

/**
 * Non-destructive restore: restores live Question & Answer documents from the target
 * version snapshot and ALWAYS creates a brand-new version revision requiring re-approval.
 */
export async function restoreVersion({ ownerId, paperId, versionId, modifiedBy = ownerId, reason = '' }) {
  const [paper, targetVer] = await Promise.all([
    QuestionPaper.findOne({ _id: paperId, ownerId }),
    QuestionPaperVersion.findOne({ _id: versionId, questionPaperId: paperId, ownerId }),
  ]);

  if (!paper) throw ApiError.notFound('Question paper not found.');
  if (!targetVer) throw ApiError.notFound('Target version not found.');

  // Save current state first if no version exists yet
  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy });

  const oldToNewQuestionId = new Map();

  // Replace live questions from snapshot
  await Question.deleteMany({ paperId: paper._id, ownerId });
  const qSnapshots = targetVer.questionDataSnapshot || [];
  for (let i = 0; i < qSnapshots.length; i += 1) {
    const qs = qSnapshots[i];
    const created = await Question.create({
      ownerId,
      paperId: paper._id,
      subjectId: paper.subjectId,
      slotId: qs.slotId || `restored_slot_${Date.now()}_${i}`,
      sectionId: qs.sectionId || 'sec_a',
      sectionName: qs.sectionName || 'PART A',
      questionNumber: qs.questionNumber ?? i + 1,
      displayLabel: qs.displayLabel || `Q${i + 1}`,
      orderIndex: qs.orderIndex ?? i,
      choiceGroupId: qs.choiceGroupId ?? null,
      alternativeTag: qs.alternativeTag ?? null,
      selectionRule: qs.selectionRule || 'answer_all',
      questionType: qs.questionType || 'short_answer',
      text: qs.text,
      instructions: qs.instructions || '',
      options: qs.options || [],
      unit: qs.unit || 'General',
      unitNumber: qs.unitNumber ?? null,
      topic: qs.topic || '',
      marks: qs.marks ?? 2,
      difficulty: qs.difficulty || 'medium',
      bloomLevel: qs.bloomLevel || 'understand',
      sourceReferences: qs.sourceReferences || [],
      reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
      validationNotes: qs.validationNotes || [],
      facultyEdited: Boolean(qs.facultyEdited),
      lastEditedAt: qs.lastEditedAt || null,
    });
    if (qs.id) oldToNewQuestionId.set(String(qs.id), created._id);
    if (qs.displayLabel) oldToNewQuestionId.set(`label:${qs.displayLabel}`, created._id);
  }

  // Replace live answers from snapshot and re-link cleanly to restored Question IDs
  let answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId });
  if (!answerKey) {
    answerKey = await AnswerKey.create({
      ownerId,
      paperId: paper._id,
      subjectId: paper.subjectId,
      overallStatus: REVIEW_STATUS.NEEDS_REVIEW,
    });
  }

  await Answer.deleteMany({ paperId: paper._id, ownerId });
  const aSnapshots = targetVer.answerDataSnapshot || [];
  for (const ans of aSnapshots) {
    const linkedQId =
      (ans.questionId && oldToNewQuestionId.get(String(ans.questionId))) ||
      (ans.displayLabel && oldToNewQuestionId.get(`label:${ans.displayLabel}`));
    if (!linkedQId) continue;

    await Answer.create({
      ownerId,
      answerKeyId: answerKey._id,
      paperId: paper._id,
      questionId: linkedQId,
      questionNumber: ans.questionNumber ?? 1,
      displayLabel: ans.displayLabel || 'Q1',
      allocatedMarks: ans.allocatedMarks ?? 0,
      correctAnswer: ans.correctAnswer || 'Review required',
      explanation: ans.explanation || '',
      expectedAnswerPoints: ans.expectedAnswerPoints || [],
      markingScheme: ans.markingScheme || [],
      stepByStepSolution: ans.stepByStepSolution || '',
      codeSolution: ans.codeSolution || { language: '', code: '', expectedOutput: '' },
      alternativeAcceptableAnswers: ans.alternativeAcceptableAnswers || [],
      sourceReferences: ans.sourceReferences || [],
      evidenceNote: ans.evidenceNote || '',
      reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
      validationNotes: ans.validationNotes || [],
      needsRegeneration: Boolean(ans.needsRegeneration),
      facultyEdited: Boolean(ans.facultyEdited),
      lastEditedAt: ans.lastEditedAt || null,
    });
  }

  paper.title = targetVer.titleSnapshot || paper.title;
  paper.header = targetVer.headerSnapshot || paper.header;
  const restoredQs = await Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 });
  const recalculated = calculatePaperMarksFromQuestions(restoredQs, paper.patternSnapshot);
  paper.totalMarks = recalculated.totalMarks;
  paper.answerableMarks = recalculated.answerableMarks;
  paper.totalDisplayedQuestions = recalculated.totalDisplayedQuestions;
  paper.totalRequiredAnswers = recalculated.totalRequiredAnswers;
  paper.generationStatus = PAPER_STATUS.NEEDS_REVIEW;
  paper.approvedAt = null;
  paper.approvedBy = null;
  await paper.save();

  const report = await runPaperQualityValidation(paper._id, ownerId);
  const newVersion = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy,
    changeDescription: reason || `Restored from Version ${targetVer.versionNumber}`,
    approvalStatus: 'NEEDS_REVIEW',
  });

  await ApprovalRecord.create({
    ownerId,
    questionPaperId: paper._id,
    versionId: newVersion.id,
    versionNumber: newVersion.versionNumber,
    approvedBy: modifiedBy,
    approvalStatus: 'NEEDS_REVIEW',
    comments: `Restored from Version ${targetVer.versionNumber}. Re-approval required.`,
    validationSnapshot: report || {},
    approvedAt: new Date(),
  });

  return {
    paper: (await QuestionPaper.findOne({ _id: paper._id, ownerId })).toJSON(),
    restoredVersion: newVersion,
    validationReport: report,
  };
}

export async function listApprovalRecords(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId }).select('_id');
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const records = await ApprovalRecord.find({ questionPaperId: paper._id, ownerId })
    .sort({ approvedAt: -1 })
    .populate('approvedBy', 'name email');

  return records.map((r) => {
    const json = r.toJSON();
    if (r.approvedBy && typeof r.approvedBy === 'object' && r.approvedBy.email) {
      json.approvedByUser = {
        id: String(r.approvedBy._id),
        name: r.approvedBy.name,
        email: r.approvedBy.email,
      };
      json.approvedBy = String(r.approvedBy._id);
    }
    return json;
  });
}
