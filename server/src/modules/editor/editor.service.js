import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  GENERATION_MODES,
  PAPER_STATUS,
  REVIEW_STATUS,
} from '../../constants/generation.js';
import { ERROR_CODES } from '../../constants/roles.js';
import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { Question } from '../../models/Question.model.js';
import { Answer } from '../../models/Answer.model.js';
import { AnswerKey } from '../../models/AnswerKey.model.js';
import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { GeneratedDocument } from '../../models/GeneratedDocument.model.js';
import { ApprovalRecord } from '../../models/ApprovalRecord.model.js';
import { QuestionPaperVersion } from '../../models/QuestionPaperVersion.model.js';
import { retrieveContentForBlueprint } from '../../services/retrieval/contentRetriever.service.js';
import {
  buildAnswerGenerationPrompt,
  buildQuestionGenerationPrompt,
} from '../../services/ai/prompts.js';
import {
  generateAnswersBatch,
  generateQuestionsBatch,
} from '../../services/ai/gemini.service.js';
import {
  runPaperQualityValidation,
  syncSubjectPaperStats,
} from '../../services/generation/generationPipeline.service.js';
import {
  calculatePaperMarksFromQuestions,
  createRevision,
  ensureInitialRevision,
  invalidateApprovalIfApproved,
} from '../../services/versioning/versionManager.service.js';
import { roundMarks } from '../../services/validation/marksCalculator.service.js';
import { ApiError } from '../../utils/ApiError.js';

async function syncPaperTotalsAndRevalidate(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) return null;

  const questions = await Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 });
  const totals = calculatePaperMarksFromQuestions(questions, paper.patternSnapshot);
  paper.totalMarks = totals.totalMarks;
  paper.answerableMarks = totals.answerableMarks;
  paper.totalDisplayedQuestions = totals.totalDisplayedQuestions;
  paper.totalRequiredAnswers = totals.totalRequiredAnswers;
  await paper.save();

  const report = await runPaperQualityValidation(paper._id, ownerId);
  const freshPaper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  return { paper: freshPaper.toJSON(), validationReport: report };
}

export async function listQuestionPapersAdvanced(ownerId, query) {
  const filter = { ownerId };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.mode) filter.mode = query.mode;
  if (query.status) {
    filter.generationStatus = query.status;
  } else if (query.includeArchived !== 'true') {
    filter.isArchived = { $ne: true };
  }

  if (query.q) {
    const regex = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { title: regex },
      { 'header.examinationTitle': regex },
      { 'header.subjectCode': regex },
      { 'header.subjectName': regex },
    ];
  }

  if (query.dateFrom || query.dateTo) {
    filter.createdAt = {};
    if (query.dateFrom) filter.createdAt.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const sortField = query.sortBy || 'createdAt';
  const sortVal = query.sortDir === 'asc' ? 1 : -1;
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    QuestionPaper.find(filter)
      .sort({ [sortField]: sortVal })
      .skip(skip)
      .limit(query.limit)
      .populate('subjectId', 'name code department semester'),
    QuestionPaper.countDocuments(filter),
  ]);

  const ownerObjectId =
    ownerId instanceof mongoose.Types.ObjectId ? ownerId : new mongoose.Types.ObjectId(ownerId);
  const paperIds = items.map((p) => p._id);
  const exportAgg = paperIds.length
    ? await GeneratedDocument.aggregate([
        {
          $match: {
            ownerId: ownerObjectId,
            questionPaperId: { $in: paperIds },
            generationStatus: 'completed',
          },
        },
        {
          $group: {
            _id: '$questionPaperId',
            formats: { $addToSet: { $concat: ['$documentType', ':', '$format'] } },
            exportCount: { $sum: 1 },
          },
        },
      ])
    : [];

  const exportMap = new Map(exportAgg.map((e) => [String(e._id), e]));

  const papers = items.map((p) => {
    const json = p.toJSON();
    if (p.subjectId && typeof p.subjectId === 'object' && p.subjectId.code) {
      json.subject = {
        id: String(p.subjectId._id),
        name: p.subjectId.name,
        code: p.subjectId.code,
        department: p.subjectId.department,
        semester: p.subjectId.semester,
      };
      json.subjectId = String(p.subjectId._id);
    }
    const exp = exportMap.get(json.id);
    json.availableExports = exp?.formats || [];
    json.exportCount = exp?.exportCount || 0;
    return json;
  });

  return {
    papers,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function updateQuestionPaperMeta(ownerId, paperId, body) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const contentChanged =
    body.title !== undefined ||
    body.header !== undefined ||
    body.sectionDescriptions !== undefined;

  if (body.title !== undefined) paper.title = body.title;
  if (body.header) {
    const existingHeader = paper.header?.toObject ? paper.header.toObject() : paper.header || {};
    paper.header = {
      ...existingHeader,
      ...body.header,
      examinationDate:
        body.header.examinationDate !== undefined
          ? body.header.examinationDate
            ? new Date(body.header.examinationDate)
            : null
          : existingHeader.examinationDate,
    };
  }
  if (body.sectionDescriptions !== undefined) {
    paper.sectionDescriptions = {
      ...(paper.sectionDescriptions || {}),
      ...body.sectionDescriptions,
    };
  }

  if (body.isArchived !== undefined) {
    paper.isArchived = body.isArchived;
    paper.archivedAt = body.isArchived ? new Date() : null;
    if (body.isArchived) {
      paper.generationStatus = PAPER_STATUS.ARCHIVED;
    } else if (paper.generationStatus === PAPER_STATUS.ARCHIVED) {
      paper.generationStatus = paper.approvedAt
        ? PAPER_STATUS.FACULTY_APPROVED
        : PAPER_STATUS.NEEDS_REVIEW;
    }
  }

  await paper.save();

  let approvalRevoked = false;
  if (contentChanged && body.isArchived !== true) {
    approvalRevoked = await invalidateApprovalIfApproved({
      ownerId,
      paperId: paper._id,
      modifiedBy: ownerId,
      reason: body.changeDescription || 'Paper header or instructions updated after approval.',
    });
  }

  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription:
      body.changeDescription ||
      (body.isArchived === true
        ? 'Archived question paper'
        : body.isArchived === false
          ? 'Restored question paper from archive'
          : 'Updated examination details / instructions'),
  });

  const fresh = await QuestionPaper.findOne({ _id: paper._id, ownerId });
  return { paper: fresh.toJSON(), version, approvalRevoked };
}

export async function duplicateQuestionPaper(ownerId, paperId) {
  const sourcePaper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!sourcePaper) throw ApiError.notFound('Question paper not found.');

  const [sourceQs, sourceAns] = await Promise.all([
    Question.find({ paperId: sourcePaper._id, ownerId }).sort({ orderIndex: 1 }),
    Answer.find({ paperId: sourcePaper._id, ownerId }),
  ]);

  const clonedPaper = await QuestionPaper.create({
    ownerId,
    subjectId: sourcePaper.subjectId,
    syllabusDocumentId: sourcePaper.syllabusDocumentId,
    syllabusSnapshotMeta: sourcePaper.syllabusSnapshotMeta,
    patternId: sourcePaper.patternId,
    sourceDocumentIds: sourcePaper.sourceDocumentIds,
    mode: sourcePaper.mode,
    evidenceMode: sourcePaper.evidenceMode,
    title: `${sourcePaper.title} (Copy)`.slice(0, 200),
    version: 1,
    header: sourcePaper.header?.toObject ? sourcePaper.header.toObject() : sourcePaper.header,
    patternSnapshot: sourcePaper.patternSnapshot,
    blueprint: sourcePaper.blueprint,
    totalMarks: sourcePaper.totalMarks,
    answerableMarks: sourcePaper.answerableMarks,
    totalDisplayedQuestions: sourcePaper.totalDisplayedQuestions,
    totalRequiredAnswers: sourcePaper.totalRequiredAnswers,
    generationStatus: PAPER_STATUS.NEEDS_REVIEW,
    sectionDescriptions: sourcePaper.sectionDescriptions || {},
  });

  const newAnswerKey = await AnswerKey.create({
    ownerId,
    paperId: clonedPaper._id,
    subjectId: clonedPaper.subjectId,
    overallStatus: REVIEW_STATUS.NEEDS_REVIEW,
  });

  const qIdMap = new Map();
  for (const sq of sourceQs) {
    const newQ = await Question.create({
      ownerId,
      paperId: clonedPaper._id,
      subjectId: clonedPaper.subjectId,
      slotId: sq.slotId,
      sectionId: sq.sectionId,
      sectionName: sq.sectionName,
      questionNumber: sq.questionNumber,
      displayLabel: sq.displayLabel,
      orderIndex: sq.orderIndex,
      choiceGroupId: sq.choiceGroupId,
      alternativeTag: sq.alternativeTag,
      selectionRule: sq.selectionRule,
      questionType: sq.questionType,
      text: sq.text,
      instructions: sq.instructions || '',
      options: sq.options || [],
      unit: sq.unit,
      unitNumber: sq.unitNumber,
      topic: sq.topic,
      marks: sq.marks,
      difficulty: sq.difficulty,
      bloomLevel: sq.bloomLevel,
      sourceReferences: sq.sourceReferences || [],
      reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
      validationNotes: sq.validationNotes || [],
      facultyEdited: sq.facultyEdited,
    });
    qIdMap.set(String(sq._id), newQ._id);
  }

  for (const sa of sourceAns) {
    const newQId = qIdMap.get(String(sa.questionId));
    if (!newQId) continue;
    await Answer.create({
      ownerId,
      answerKeyId: newAnswerKey._id,
      paperId: clonedPaper._id,
      questionId: newQId,
      questionNumber: sa.questionNumber,
      displayLabel: sa.displayLabel,
      allocatedMarks: sa.allocatedMarks,
      correctAnswer: sa.correctAnswer,
      explanation: sa.explanation,
      expectedAnswerPoints: sa.expectedAnswerPoints || [],
      markingScheme: sa.markingScheme || [],
      stepByStepSolution: sa.stepByStepSolution || '',
      codeSolution: sa.codeSolution || { language: '', code: '', expectedOutput: '' },
      alternativeAcceptableAnswers: sa.alternativeAcceptableAnswers || [],
      sourceReferences: sa.sourceReferences || [],
      evidenceNote: sa.evidenceNote || '',
      reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
      needsRegeneration: sa.needsRegeneration,
      facultyEdited: sa.facultyEdited,
    });
  }

  await runPaperQualityValidation(clonedPaper._id, ownerId);
  await createRevision({
    ownerId,
    paperId: clonedPaper._id,
    modifiedBy: ownerId,
    changeDescription: `Duplicated from "${sourcePaper.title}"`,
    approvalStatus: 'NEEDS_REVIEW',
  });
  await syncSubjectPaperStats(clonedPaper.subjectId, ownerId);

  const fresh = await QuestionPaper.findOne({ _id: clonedPaper._id, ownerId });
  return fresh.toJSON();
}

export async function addQuestionToPaper(ownerId, body) {
  const paper = await QuestionPaper.findOne({ _id: body.paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const existingQs = await Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 });
  const insertAt =
    body.insertAfterOrderIndex !== undefined
      ? Math.max(0, Math.min(existingQs.length, body.insertAfterOrderIndex + 1))
      : existingQs.length;

  // Shift subsequent questions down
  if (insertAt < existingQs.length) {
    await Question.updateMany(
      { paperId: paper._id, ownerId, orderIndex: { $gte: insertAt } },
      { $inc: { orderIndex: 1 } }
    );
  }

  const maxQNum = existingQs.reduce((m, q) => Math.max(m, q.questionNumber || 0), 0);
  const qNum = maxQNum + 1;
  const tag = body.alternativeTag ? `(${body.alternativeTag})` : '';
  const slotId = `manual_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const created = await Question.create({
    ownerId,
    paperId: paper._id,
    subjectId: paper.subjectId,
    slotId,
    sectionId: body.sectionId,
    sectionName: body.sectionName,
    questionNumber: qNum,
    displayLabel: `Q${qNum}${tag}`,
    orderIndex: insertAt,
    choiceGroupId: body.choiceGroupId || null,
    alternativeTag: body.alternativeTag || null,
    selectionRule: body.selectionRule || 'answer_all',
    questionType: body.questionType || 'short_answer',
    text: body.text,
    instructions: body.instructions || '',
    options: body.options || [],
    unit: body.unit || 'Unit I',
    unitNumber: body.unitNumber ?? null,
    topic: body.topic || '',
    marks: body.marks,
    difficulty: body.difficulty || 'medium',
    bloomLevel: body.bloomLevel || 'understand',
    sourceReferences: [],
    reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
    facultyEdited: true,
    lastEditedAt: new Date(),
  });

  // Create placeholder Answer linked to the new question so faculty sees it clearly in Answer Key Editor
  let answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId });
  if (!answerKey) {
    answerKey = await AnswerKey.create({
      ownerId,
      paperId: paper._id,
      subjectId: paper.subjectId,
      overallStatus: REVIEW_STATUS.NEEDS_REVIEW,
    });
  }
  await Answer.create({
    ownerId,
    answerKeyId: answerKey._id,
    paperId: paper._id,
    questionId: created._id,
    questionNumber: created.questionNumber,
    displayLabel: created.displayLabel,
    allocatedMarks: created.marks,
    correctAnswer: 'Answer pending — edit manually or click Regenerate Answer.',
    explanation: '',
    reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
    needsRegeneration: true,
    facultyEdited: false,
  });

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    reason: `Added question ${created.displayLabel} after approval.`,
  });

  const synced = await syncPaperTotalsAndRevalidate(ownerId, paper._id);
  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription: `Added question ${created.displayLabel} (${created.marks}m)`,
  });

  return {
    question: created.toJSON(),
    paper: synced.paper,
    validationReport: synced.validationReport,
    version,
    approvalRevoked,
  };
}

export async function updateQuestionById(ownerId, questionId, updates) {
  const question = await Question.findOne({ _id: questionId, ownerId });
  if (!question) throw ApiError.notFound('Question not found.');

  await ensureInitialRevision({ ownerId, paperId: question.paperId, modifiedBy: ownerId });

  const majorPromptChange =
    (updates.text !== undefined && updates.text !== question.text) ||
    updates.options !== undefined ||
    (updates.marks !== undefined && Number(updates.marks) !== Number(question.marks));

  if (updates.text !== undefined) question.text = updates.text;
  if (updates.instructions !== undefined) question.instructions = updates.instructions;
  if (updates.options !== undefined) question.options = updates.options;
  if (updates.marks !== undefined) question.marks = updates.marks;
  if (updates.sectionId !== undefined) question.sectionId = updates.sectionId;
  if (updates.sectionName !== undefined) question.sectionName = updates.sectionName;
  if (updates.choiceGroupId !== undefined) question.choiceGroupId = updates.choiceGroupId;
  if (updates.alternativeTag !== undefined) question.alternativeTag = updates.alternativeTag;
  if (updates.unit !== undefined) question.unit = updates.unit;
  if (updates.topic !== undefined) question.topic = updates.topic;
  if (updates.difficulty !== undefined) question.difficulty = updates.difficulty;
  if (updates.bloomLevel !== undefined) question.bloomLevel = updates.bloomLevel;
  if (updates.reviewStatus !== undefined) question.reviewStatus = updates.reviewStatus;

  if (updates.orderIndex !== undefined && updates.orderIndex !== question.orderIndex) {
    const allQs = await Question.find({ paperId: question.paperId, ownerId }).sort({ orderIndex: 1 });
    const filtered = allQs.filter((q) => String(q._id) !== String(question._id));
    const targetIdx = Math.max(0, Math.min(filtered.length, updates.orderIndex));
    filtered.splice(targetIdx, 0, question);
    for (let i = 0; i < filtered.length; i += 1) {
      if (String(filtered[i]._id) === String(question._id)) {
        question.orderIndex = i;
      } else if (filtered[i].orderIndex !== i) {
        filtered[i].orderIndex = i;
        await filtered[i].save();
      }
    }
  }

  question.facultyEdited = true;
  question.lastEditedAt = new Date();
  await question.save();

  // Keep linked answer synchronized & flag as outdated after major edits
  if (majorPromptChange) {
    await Answer.findOneAndUpdate(
      { questionId: question._id, ownerId },
      {
        $set: {
          allocatedMarks: question.marks,
          needsRegeneration: true,
          reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
        },
      }
    );
  }

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId: question.paperId,
    modifiedBy: ownerId,
    reason: `Edited question ${question.displayLabel} after approval.`,
  });

  const synced = await syncPaperTotalsAndRevalidate(ownerId, question.paperId);
  const version = await createRevision({
    ownerId,
    paperId: question.paperId,
    modifiedBy: ownerId,
    changeDescription: `Edited question ${question.displayLabel}${updates.marks !== undefined ? ` (${updates.marks}m)` : ''}`,
  });

  return {
    question: question.toJSON(),
    paper: synced.paper,
    validationReport: synced.validationReport,
    version,
    approvalRevoked,
    answerFlaggedForReview: majorPromptChange,
  };
}

export async function deleteQuestionById(ownerId, questionId) {
  const question = await Question.findOne({ _id: questionId, ownerId });
  if (!question) throw ApiError.notFound('Question not found.');

  const paperId = question.paperId;
  const label = question.displayLabel;
  await ensureInitialRevision({ ownerId, paperId, modifiedBy: ownerId });

  await Promise.all([
    Answer.deleteOne({ questionId: question._id, ownerId }),
    Question.deleteOne({ _id: question._id, ownerId }),
  ]);

  // Re-index remaining questions cleanly
  const remaining = await Question.find({ paperId, ownerId }).sort({ orderIndex: 1 });
  for (let i = 0; i < remaining.length; i += 1) {
    if (remaining[i].orderIndex !== i) {
      remaining[i].orderIndex = i;
      await remaining[i].save();
    }
  }

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId,
    modifiedBy: ownerId,
    reason: `Deleted question ${label} after approval.`,
  });

  const synced = await syncPaperTotalsAndRevalidate(ownerId, paperId);
  const version = await createRevision({
    ownerId,
    paperId,
    modifiedBy: ownerId,
    changeDescription: `Deleted question ${label}`,
  });

  return {
    deletedQuestionId: String(questionId),
    paper: synced.paper,
    validationReport: synced.validationReport,
    version,
    approvalRevoked,
  };
}

function buildSlotFromQuestion(q) {
  return {
    slotId: q.slotId,
    sectionId: q.sectionId,
    sectionName: q.sectionName,
    questionNumber: q.questionNumber,
    displayLabel: q.displayLabel,
    choiceGroupId: q.choiceGroupId,
    alternativeTag: q.alternativeTag,
    selectionRule: q.selectionRule,
    questionType: q.questionType,
    marks: q.marks,
    unit: q.unit,
    unitNumber: q.unitNumber,
    topic: q.topic,
    subtopics: [],
    difficulty: q.difficulty,
    bloomLevel: q.bloomLevel,
    questionFormatHint: '',
    answerStyleHint: '',
    countsTowardTotal: true,
  };
}

async function regenerateQuestionSet({
  ownerId,
  paper,
  targetQuestions,
  forceReplaceFacultyEdits = false,
  changeLabel = 'Selective AI regeneration',
}) {
  const skippedFacultyEdited = [];
  const eligible = [];
  for (const q of targetQuestions) {
    if (q.facultyEdited && !forceReplaceFacultyEdits) {
      skippedFacultyEdited.push({ id: String(q._id), displayLabel: q.displayLabel });
    } else {
      eligible.push(q);
    }
  }

  if (eligible.length === 0) {
    return {
      regeneratedCount: 0,
      skippedFacultyEdited,
      questions: [],
      message: 'All selected questions have faculty edits. Enable "Replace faculty edits" to overwrite them.',
    };
  }

  const subject = await Subject.findOne({ _id: paper.subjectId, ownerId });
  if (!subject) throw ApiError.notFound('Subject not found.');

  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const syllabusDoc = paper.syllabusDocumentId
    ? await DocumentModel.findOne({ _id: paper.syllabusDocumentId, ownerId }).select(
        'approvedUnits extractedUnits'
      )
    : null;
  const syllabusUnits =
    syllabusDoc?.approvedUnits?.length > 0
      ? syllabusDoc.approvedUnits
      : syllabusDoc?.extractedUnits || [];

  const slots = eligible.map((q) => {
    const bpSlot = (paper.blueprint || []).find((b) => b.slotId === q.slotId);
    return bpSlot ? { ...bpSlot, marks: q.marks, unit: q.unit, topic: q.topic, difficulty: q.difficulty, bloomLevel: q.bloomLevel } : buildSlotFromQuestion(q);
  });

  const { slotContexts } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: paper.mode,
    sourceDocumentIds: paper.sourceDocumentIds,
    syllabusUnits,
    blueprint: slots,
  });

  const otherQs = await Question.find({
    paperId: paper._id,
    ownerId,
    _id: { $nin: eligible.map((q) => q._id) },
  }).select('text');

  const prompt = buildQuestionGenerationPrompt({
    subject,
    mode: paper.mode,
    slots,
    slotContexts,
    existingQuestionTexts: [
      ...otherQs.map((q) => q.text),
      ...eligible.map((q) => q.text),
    ],
    syllabusUnits,
  });

  const aiQuestions = await generateQuestionsBatch({ prompt });
  const aiBySlot = new Map(aiQuestions.map((aq) => [aq.slotId, aq]));

  const updatedQuestions = [];
  for (let i = 0; i < eligible.length; i += 1) {
    const q = eligible[i];
    const slot = slots[i];
    const generated = aiBySlot.get(slot.slotId) || (eligible.length === 1 ? aiQuestions[0] : null);
    if (!generated) continue;

    const ctx = slotContexts.get(slot.slotId);
    q.text = generated.text.trim();
    q.options = slot.questionType === 'mcq' ? (generated.options || []).slice(0, 4) : [];
    q.topic = slot.topic || generated.topic || q.topic;
    q.sourceReferences = ctx?.references || [];
    q.facultyEdited = false;
    q.reviewStatus =
      paper.mode !== GENERATION_MODES.SYLLABUS && q.sourceReferences.length > 0
        ? REVIEW_STATUS.SOURCE_SUPPORTED
        : REVIEW_STATUS.GENERATED;
    await q.save();

    await Answer.findOneAndUpdate(
      { questionId: q._id, ownerId },
      {
        $set: {
          allocatedMarks: q.marks,
          needsRegeneration: true,
          reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
        },
      }
    );

    updatedQuestions.push(q.toJSON());
  }

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    reason: `${changeLabel} invalidated previous approval.`,
  });

  const synced = await syncPaperTotalsAndRevalidate(ownerId, paper._id);
  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription: `${changeLabel} (${updatedQuestions.length} question(s))`,
  });

  return {
    regeneratedCount: updatedQuestions.length,
    skippedFacultyEdited,
    questions: updatedQuestions,
    paper: synced.paper,
    validationReport: synced.validationReport,
    version,
    approvalRevoked,
  };
}

export async function regenerateQuestionById(ownerId, questionId, { forceReplaceFacultyEdits = false } = {}) {
  const question = await Question.findOne({ _id: questionId, ownerId });
  if (!question) throw ApiError.notFound('Question not found.');
  const paper = await QuestionPaper.findOne({ _id: question.paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  return regenerateQuestionSet({
    ownerId,
    paper,
    targetQuestions: [question],
    forceReplaceFacultyEdits,
    changeLabel: `Regenerated ${question.displayLabel}`,
  });
}

export async function bulkRegenerateQuestions(
  ownerId,
  { paperId, questionIds = [], sectionId = '', forceReplaceFacultyEdits = false }
) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const filter = { paperId: paper._id, ownerId };
  if (questionIds.length > 0) {
    filter._id = { $in: questionIds };
  } else if (sectionId) {
    filter.sectionId = sectionId;
  }

  const targets = await Question.find(filter).sort({ orderIndex: 1 });
  if (targets.length === 0) {
    throw ApiError.notFound('No matching questions found for regeneration.');
  }

  const label = sectionId
    ? `Regenerated section ${targets[0].sectionName}`
    : `Bulk regenerated ${targets.length} selected question(s)`;

  return regenerateQuestionSet({
    ownerId,
    paper,
    targetQuestions: targets,
    forceReplaceFacultyEdits,
    changeLabel: label,
  });
}

export async function updateAnswerById(ownerId, answerId, updates) {
  const answer = await Answer.findOne({ _id: answerId, ownerId });
  if (!answer) throw ApiError.notFound('Answer not found.');

  await ensureInitialRevision({ ownerId, paperId: answer.paperId, modifiedBy: ownerId });

  if (updates.markingScheme !== undefined) {
    const schemeSum = roundMarks(
      updates.markingScheme.reduce((sum, item) => sum + (Number(item.marks) || 0), 0)
    );
    if (schemeSum > roundMarks(answer.allocatedMarks) + 0.01) {
      throw ApiError.badRequest(
        `Marking scheme total (${schemeSum}) cannot exceed allocated question marks (${answer.allocatedMarks}).`
      );
    }
    answer.markingScheme = updates.markingScheme;
  }

  if (updates.correctAnswer !== undefined) answer.correctAnswer = updates.correctAnswer;
  if (updates.explanation !== undefined) answer.explanation = updates.explanation;
  if (updates.expectedAnswerPoints !== undefined) answer.expectedAnswerPoints = updates.expectedAnswerPoints;
  if (updates.stepByStepSolution !== undefined) answer.stepByStepSolution = updates.stepByStepSolution;
  if (updates.codeSolution !== undefined) answer.codeSolution = updates.codeSolution;
  if (updates.alternativeAcceptableAnswers !== undefined) {
    answer.alternativeAcceptableAnswers = updates.alternativeAcceptableAnswers;
  }
  if (updates.reviewStatus !== undefined) answer.reviewStatus = updates.reviewStatus;

  answer.needsRegeneration = false;
  answer.facultyEdited = true;
  answer.lastEditedAt = new Date();
  await answer.save();

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId: answer.paperId,
    modifiedBy: ownerId,
    reason: `Edited answer for ${answer.displayLabel} after approval.`,
  });

  const report = await runPaperQualityValidation(answer.paperId, ownerId);
  const version = await createRevision({
    ownerId,
    paperId: answer.paperId,
    modifiedBy: ownerId,
    changeDescription: `Edited answer for ${answer.displayLabel}`,
  });

  return { answer: answer.toJSON(), validationReport: report, version, approvalRevoked };
}

export async function regenerateAnswerById(ownerId, answerId) {
  const answer = await Answer.findOne({ _id: answerId, ownerId });
  if (!answer) throw ApiError.notFound('Answer not found.');

  const [paper, question] = await Promise.all([
    QuestionPaper.findOne({ _id: answer.paperId, ownerId }),
    Question.findOne({ _id: answer.questionId, ownerId }),
  ]);
  const subject = paper ? await Subject.findOne({ _id: paper.subjectId, ownerId }) : null;
  if (!paper || !question || !subject) throw ApiError.notFound('Associated paper or question not found.');

  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const slot = (paper.blueprint || []).find((b) => b.slotId === question.slotId);
  const { slotContexts } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: paper.mode,
    sourceDocumentIds: paper.sourceDocumentIds,
    syllabusUnits: [],
    blueprint: slot ? [slot] : [],
  });

  const prompt = buildAnswerGenerationPrompt({
    subject,
    mode: paper.mode,
    questionsWithContext: [
      { question: question.toJSON(), textBlock: slot ? slotContexts.get(slot.slotId)?.textBlock || '' : '' },
    ],
  });

  const aiAnswers = await generateAnswersBatch({ prompt });
  const generated = aiAnswers.find((a) => String(a.questionId) === String(question._id)) || aiAnswers[0];
  if (!generated) {
    throw new ApiError(502, 'Gemini did not return a replacement answer.', ERROR_CODES.AI_GENERATION_FAILED);
  }

  answer.allocatedMarks = question.marks;
  answer.correctAnswer = generated.correctAnswer.trim();
  answer.explanation = generated.explanation || '';
  answer.expectedAnswerPoints = generated.expectedAnswerPoints || [];
  answer.markingScheme = generated.markingScheme || [];
  answer.stepByStepSolution = generated.stepByStepSolution || '';
  answer.codeSolution = generated.codeSolution || { language: '', code: '', expectedOutput: '' };
  answer.alternativeAcceptableAnswers = generated.alternativeAcceptableAnswers || [];
  answer.needsRegeneration = false;
  answer.facultyEdited = false;
  answer.reviewStatus =
    paper.mode !== GENERATION_MODES.SYLLABUS && question.sourceReferences?.length > 0
      ? REVIEW_STATUS.SOURCE_SUPPORTED
      : REVIEW_STATUS.GENERATED;
  await answer.save();

  const approvalRevoked = await invalidateApprovalIfApproved({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    reason: `Regenerated answer for ${answer.displayLabel} after approval.`,
  });

  const report = await runPaperQualityValidation(paper._id, ownerId);
  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription: `Regenerated answer for ${answer.displayLabel}`,
  });

  return { answer: answer.toJSON(), validationReport: report, version, approvalRevoked };
}

export async function regenerateAllAnswersForPaper(ownerId, paperId, { forceReplaceFacultyEdits = false } = {}) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');
  const subject = await Subject.findOne({ _id: paper.subjectId, ownerId });
  if (!subject) throw ApiError.notFound('Subject not found.');

  await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const [questions, existingAnswers] = await Promise.all([
    Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 }),
    Answer.find({ paperId: paper._id, ownerId }),
  ]);

  let answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId });
  if (!answerKey) {
    answerKey = await AnswerKey.create({
      ownerId,
      paperId: paper._id,
      subjectId: paper.subjectId,
      overallStatus: REVIEW_STATUS.GENERATED,
    });
  }

  const ansMap = new Map(existingAnswers.map((a) => [String(a.questionId), a]));
  const skippedFacultyEdited = [];
  const targetQs = [];

  for (const q of questions) {
    const existing = ansMap.get(String(q._id));
    if (existing?.facultyEdited && !forceReplaceFacultyEdits) {
      skippedFacultyEdited.push({ questionId: String(q._id), displayLabel: q.displayLabel });
    } else {
      targetQs.push(q);
    }
  }

  const slots = targetQs
    .map((q) => (paper.blueprint || []).find((b) => b.slotId === q.slotId) || buildSlotFromQuestion(q));
  const { slotContexts } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: paper.mode,
    sourceDocumentIds: paper.sourceDocumentIds,
    syllabusUnits: [],
    blueprint: slots,
  });

  let regeneratedCount = 0;
  for (let i = 0; i < targetQs.length; i += 5) {
    const chunk = targetQs.slice(i, i + 5);
    const prompt = buildAnswerGenerationPrompt({
      subject,
      mode: paper.mode,
      questionsWithContext: chunk.map((q) => ({
        question: q.toJSON(),
        textBlock: slotContexts.get(q.slotId)?.textBlock || '',
      })),
    });
    const aiAnswers = await generateAnswersBatch({ prompt });
    const aiByQId = new Map(aiAnswers.map((a) => [String(a.questionId), a]));

    for (const q of chunk) {
      const aiAns = aiByQId.get(String(q._id));
      if (!aiAns) continue;
      const hasRefs = (q.sourceReferences || []).length > 0;
      await Answer.findOneAndUpdate(
        { questionId: q._id, ownerId },
        {
          $set: {
            answerKeyId: answerKey._id,
            paperId: paper._id,
            questionNumber: q.questionNumber,
            displayLabel: q.displayLabel,
            allocatedMarks: q.marks,
            correctAnswer: aiAns.correctAnswer.trim(),
            explanation: aiAns.explanation || '',
            expectedAnswerPoints: aiAns.expectedAnswerPoints || [],
            markingScheme: aiAns.markingScheme || [],
            stepByStepSolution: aiAns.stepByStepSolution || '',
            codeSolution: aiAns.codeSolution || { language: '', code: '', expectedOutput: '' },
            alternativeAcceptableAnswers: aiAns.alternativeAcceptableAnswers || [],
            sourceReferences: q.sourceReferences || [],
            reviewStatus:
              paper.mode !== GENERATION_MODES.SYLLABUS && hasRefs
                ? REVIEW_STATUS.SOURCE_SUPPORTED
                : REVIEW_STATUS.GENERATED,
            needsRegeneration: false,
            facultyEdited: false,
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      regeneratedCount += 1;
    }
  }

  await invalidateApprovalIfApproved({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    reason: 'Full answer key regenerated after approval.',
  });

  const report = await runPaperQualityValidation(paper._id, ownerId);
  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription: `Regenerated answer key (${regeneratedCount} answer(s))`,
  });

  return { regeneratedCount, skippedFacultyEdited, validationReport: report, version };
}

export async function approveQuestionPaperWithAudit(
  ownerId,
  paperId,
  { acknowledgeWarnings = false, comments = '' } = {}
) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const report = await runPaperQualityValidation(paper._id, ownerId);
  if (!report.isValid) {
    throw new ApiError(
      400,
      'Cannot approve a question paper with blocking validation errors. Resolve them first.',
      ERROR_CODES.VALIDATION_ERROR,
      report
    );
  }

  const hasWarnings =
    report.contentWarnings.length > 0 ||
    report.unitIssues.length > 0 ||
    report.difficultyIssues.length > 0 ||
    report.bloomIssues.length > 0 ||
    report.answerIssues.length > 0;

  if (hasWarnings && !acknowledgeWarnings) {
    throw new ApiError(
      409,
      'This question paper has validation warnings. Acknowledge warnings before approving.',
      ERROR_CODES.VALIDATION_ERROR,
      report
    );
  }

  const now = new Date();
  paper.generationStatus = PAPER_STATUS.FACULTY_APPROVED;
  paper.approvedAt = now;
  paper.approvedBy = ownerId;
  await paper.save();

  await Question.updateMany(
    { paperId: paper._id, ownerId },
    { $set: { reviewStatus: REVIEW_STATUS.FACULTY_APPROVED } }
  );
  await Answer.updateMany(
    { paperId: paper._id, ownerId },
    { $set: { reviewStatus: REVIEW_STATUS.FACULTY_APPROVED, needsRegeneration: false } }
  );
  await AnswerKey.findOneAndUpdate(
    { paperId: paper._id, ownerId },
    {
      $set: {
        overallStatus: REVIEW_STATUS.FACULTY_APPROVED,
        approvedAt: now,
        approvedBy: ownerId,
      },
    }
  );

  const version = await createRevision({
    ownerId,
    paperId: paper._id,
    modifiedBy: ownerId,
    changeDescription: comments ? `Approved: ${comments}` : 'Faculty approved final paper',
    approvalStatus: 'APPROVED',
  });

  const approvalRecord = await ApprovalRecord.create({
    ownerId,
    questionPaperId: paper._id,
    versionId: version.id,
    versionNumber: version.versionNumber,
    approvedBy: ownerId,
    approvalStatus: 'APPROVED',
    comments: comments || 'Approved for examination export.',
    validationSnapshot: report,
    approvedAt: now,
  });

  const fresh = await QuestionPaper.findOne({ _id: paper._id, ownerId });
  return {
    paper: fresh.toJSON(),
    version,
    approvalRecord: approvalRecord.toJSON(),
    validationReport: report,
  };
}

export async function requestReviewForPaper(ownerId, paperId, { comments = '' } = {}) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  paper.generationStatus = PAPER_STATUS.NEEDS_REVIEW;
  paper.approvedAt = null;
  paper.approvedBy = null;
  await paper.save();

  const version = await ensureInitialRevision({ ownerId, paperId: paper._id, modifiedBy: ownerId });

  const record = await ApprovalRecord.create({
    ownerId,
    questionPaperId: paper._id,
    versionId: version.id,
    versionNumber: version.versionNumber,
    approvedBy: ownerId,
    approvalStatus: 'NEEDS_REVIEW',
    comments: comments || 'Flagged for faculty review.',
    validationSnapshot: paper.validationReport?.toObject
      ? paper.validationReport.toObject()
      : paper.validationReport || {},
    approvedAt: new Date(),
  });

  return { paper: paper.toJSON(), approvalRecord: record.toJSON() };
}

export async function deleteQuestionPaperAndHistory(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) throw ApiError.notFound('Question paper not found.');

  await Promise.all([
    Answer.deleteMany({ paperId: paper._id, ownerId }),
    AnswerKey.deleteMany({ paperId: paper._id, ownerId }),
    Question.deleteMany({ paperId: paper._id, ownerId }),
    QuestionPaperVersion.deleteMany({ questionPaperId: paper._id, ownerId }),
    ApprovalRecord.deleteMany({ questionPaperId: paper._id, ownerId }),
    GeneratedDocument.deleteMany({ questionPaperId: paper._id, ownerId }),
    QuestionPaper.deleteOne({ _id: paper._id, ownerId }),
  ]);

  await syncSubjectPaperStats(paper.subjectId, ownerId);
  return { deletedId: String(paper._id) };
}
