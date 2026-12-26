import {
  ACTIVE_JOB_STATUSES,
  EVIDENCE_MODES,
  GENERATION_MODES,
  JOB_STATUS,
  PAPER_STATUS,
  REVIEW_STATUS,
} from '../../constants/generation.js';
import { ERROR_CODES, SYLLABUS_STATUS } from '../../constants/roles.js';
import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ExaminationPattern } from '../../models/ExaminationPattern.model.js';
import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { Question } from '../../models/Question.model.js';
import { AnswerKey } from '../../models/AnswerKey.model.js';
import { Answer } from '../../models/Answer.model.js';
import { GenerationJob } from '../../models/GenerationJob.model.js';
import { ApprovalRecord } from '../../models/ApprovalRecord.model.js';
import { createRevision } from '../../services/versioning/versionManager.service.js';
import { buildGenerationBlueprint } from '../../services/generation/blueprintEngine.service.js';
import { retrieveContentForBlueprint } from '../../services/retrieval/contentRetriever.service.js';
import {
  generateAnswersBatch,
  generateQuestionsBatch,
  isGeminiConfigured,
} from '../../services/ai/gemini.service.js';
import {
  buildAnswerGenerationPrompt,
  buildQuestionGenerationPrompt,
} from '../../services/ai/prompts.js';
import {
  runPaperQualityValidation,
  syncSubjectPaperStats,
} from '../../services/generation/generationPipeline.service.js';
import {
  enqueueGenerationJob,
  isGenerationJobScheduled,
} from '../../services/generation/generationQueue.service.js';
import { roundMarks } from '../../services/validation/marksCalculator.service.js';
import { ApiError } from '../../utils/ApiError.js';

function mapEvidenceMode(mode) {
  if (mode === GENERATION_MODES.SYLLABUS) return EVIDENCE_MODES.SYLLABUS_SCOPED;
  if (mode === GENERATION_MODES.STUDY_MATERIAL) return EVIDENCE_MODES.SOURCE_GROUNDED;
  return EVIDENCE_MODES.MIXED;
}

async function resolveAndValidateInputs({
  ownerId,
  subjectId,
  patternId,
  mode,
  syllabusDocumentId,
  sourceDocumentIds = [],
}) {
  const subject = await Subject.findOne({ _id: subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }

  const pattern = await ExaminationPattern.findOne({ _id: patternId, ownerId });
  if (!pattern) {
    throw ApiError.notFound('Examination pattern not found.');
  }

  let syllabusDoc = null;
  let syllabusUnits = [];

  if (mode === GENERATION_MODES.SYLLABUS || mode === GENERATION_MODES.COMBINED) {
    syllabusDoc = syllabusDocumentId
      ? await DocumentModel.findOne({
          _id: syllabusDocumentId,
          ownerId,
          subjectId: subject._id,
          documentType: 'syllabus',
        })
      : await DocumentModel.findOne({
          ownerId,
          subjectId: subject._id,
          documentType: 'syllabus',
          isActive: true,
        });

    if (!syllabusDoc) {
      throw ApiError.badRequest(
        'No syllabus document found for this subject. Upload, paste, or create and approve a syllabus first.'
      );
    }

    if (syllabusDoc.syllabusStatus !== SYLLABUS_STATUS.APPROVED) {
      throw new ApiError(
        400,
        `Syllabus "${syllabusDoc.title}" is currently ${syllabusDoc.syllabusStatus}. Review and approve the syllabus before generating questions.`,
        ERROR_CODES.SYLLABUS_NOT_APPROVED,
        { syllabusDocumentId: String(syllabusDoc._id), syllabusStatus: syllabusDoc.syllabusStatus }
      );
    }

    syllabusUnits =
      syllabusDoc.approvedUnits?.length > 0
        ? syllabusDoc.approvedUnits
        : syllabusDoc.extractedUnits || [];

    if (syllabusUnits.length === 0) {
      throw ApiError.badRequest('Approved syllabus contains no units.');
    }
  }

  let completedSourceDocs = [];
  if (mode === GENERATION_MODES.STUDY_MATERIAL || mode === GENERATION_MODES.COMBINED) {
    if (!Array.isArray(sourceDocumentIds) || sourceDocumentIds.length === 0) {
      throw ApiError.badRequest(
        'Select at least one processed study material document for this generation mode.'
      );
    }

    const foundDocs = await DocumentModel.find({
      _id: { $in: sourceDocumentIds },
      ownerId,
      subjectId: subject._id,
    }).select('title documentType processingStatus extractionMeta');

    if (foundDocs.length !== sourceDocumentIds.length) {
      throw ApiError.notFound('One or more selected source documents were not found.');
    }

    const unprocessed = foundDocs.filter((d) => d.processingStatus !== 'COMPLETED');
    if (unprocessed.length > 0) {
      throw ApiError.badRequest(
        `Selected document(s) are not fully processed yet: ${unprocessed.map((d) => `${d.title} (${d.processingStatus})`).join(', ')}.`
      );
    }

    completedSourceDocs = foundDocs;
  }

  const bp = buildGenerationBlueprint({
    pattern: pattern.toObject(),
    syllabusUnits,
    mode,
  });

  if (!bp.isValid) {
    throw new ApiError(
      400,
      'Examination pattern failed validation and cannot be used for generation.',
      ERROR_CODES.PATTERN_INVALID,
      bp.errors
    );
  }

  return {
    subject,
    pattern,
    syllabusDoc,
    syllabusUnits,
    sourceDocs: completedSourceDocs,
    blueprintResult: bp,
  };
}

export async function previewBlueprint(ownerId, body) {
  const { subject, pattern, syllabusDoc, syllabusUnits, sourceDocs, blueprintResult } =
    await resolveAndValidateInputs({
      ownerId,
      ...body,
    });

  const { coverage } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: body.mode,
    sourceDocumentIds: sourceDocs.map((d) => d._id),
    syllabusUnits,
    blueprint: blueprintResult.blueprint,
  });

  return {
    mode: body.mode,
    evidenceMode: mapEvidenceMode(body.mode),
    subject: { id: String(subject._id), name: subject.name, code: subject.code },
    pattern: { id: String(pattern._id), name: pattern.patternName, maximumMarks: pattern.maximumMarks },
    syllabus: syllabusDoc
      ? {
          id: String(syllabusDoc._id),
          title: syllabusDoc.title,
          syllabusStatus: syllabusDoc.syllabusStatus,
          approvedAt: syllabusDoc.approvedAt,
          unitCount: syllabusUnits.length,
        }
      : null,
    sourceDocuments: sourceDocs.map((d) => ({
      id: String(d._id),
      title: d.title,
      chunkCount: d.extractionMeta?.chunkCount || 0,
    })),
    blueprint: blueprintResult.blueprint,
    summary: blueprintResult.summary,
    warnings: blueprintResult.warnings,
    coverage,
    aiConfigured: isGeminiConfigured(),
  };
}

export async function startGenerationJob(ownerId, body) {
  if (!isGeminiConfigured()) {
    throw new ApiError(
      503,
      'Google Gemini API is not configured. Set GEMINI_API_KEY in server/.env before starting generation.',
      ERROR_CODES.AI_NOT_CONFIGURED
    );
  }

  // Prevent accidental duplicate submissions using idempotency key
  if (body.idempotencyKey) {
    const existing = await GenerationJob.findOne({
      ownerId,
      idempotencyKey: body.idempotencyKey,
    });
    if (existing) {
      return { duplicate: true, job: existing.toJSON() };
    }
  }

  const { subject, pattern, syllabusDoc, syllabusUnits, sourceDocs, blueprintResult } =
    await resolveAndValidateInputs({
      ownerId,
      ...body,
    });

  // Never silently switch modes — verify coverage explicitly before creating a job
  const { coverage } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: body.mode,
    sourceDocumentIds: sourceDocs.map((d) => d._id),
    syllabusUnits,
    blueprint: blueprintResult.blueprint,
  });

  if (
    body.mode !== GENERATION_MODES.SYLLABUS &&
    !coverage.sufficient &&
    !body.allowPartialCoverage
  ) {
    throw new ApiError(
      400,
      coverage.note || 'Insufficient study material coverage for the selected blueprint.',
      ERROR_CODES.INSUFFICIENT_SOURCE_COVERAGE,
      coverage
    );
  }

  const paperTitle =
    body.title ||
    `${subject.code} — ${pattern.examinationTitle || pattern.patternName}`;

  const paper = await QuestionPaper.create({
    ownerId,
    subjectId: subject._id,
    syllabusDocumentId: syllabusDoc?._id || null,
    syllabusSnapshotMeta: syllabusDoc
      ? {
          title: syllabusDoc.title,
          status: syllabusDoc.syllabusStatus,
          sourceOfTruth: syllabusDoc.approvedUnits?.length ? 'approved' : 'extracted',
          approvedAt: syllabusDoc.approvedAt,
        }
      : { title: '', status: '', sourceOfTruth: 'none', approvedAt: null },
    patternId: pattern._id,
    sourceDocumentIds: sourceDocs.map((d) => d._id),
    mode: body.mode,
    evidenceMode: mapEvidenceMode(body.mode),
    title: paperTitle,
    header: {
      examinationTitle: pattern.examinationTitle,
      institutionName: pattern.institutionName || subject.defaultInstitution || '',
      department: pattern.department || subject.department || '',
      subjectName: pattern.subjectName || subject.name,
      subjectCode: pattern.subjectCode || subject.code,
      semester: pattern.semester || subject.semester,
      academicYear: pattern.academicYear || '',
      examinationType: pattern.examinationType || '',
      examinationDate: pattern.examinationDate || null,
      durationMinutes: pattern.durationMinutes,
      maximumMarks: pattern.maximumMarks,
      generalInstructions: pattern.generalInstructions || [],
    },
    patternSnapshot: pattern.toJSON(),
    blueprint: blueprintResult.blueprint,
    totalMarks: blueprintResult.summary.totalMarks,
    answerableMarks: blueprintResult.summary.answerableMarks,
    totalDisplayedQuestions: blueprintResult.summary.totalDisplayedQuestions,
    totalRequiredAnswers: blueprintResult.summary.totalRequiredAnswers,
    generationStatus: PAPER_STATUS.BLUEPRINT_READY,
    validationReport: {
      isValid: false,
      coverageSummary: coverage,
      checkedAt: new Date(),
    },
  });

  const job = await GenerationJob.create({
    ownerId,
    subjectId: subject._id,
    paperId: paper._id,
    patternId: pattern._id,
    syllabusDocumentId: syllabusDoc?._id || null,
    sourceDocumentIds: sourceDocs.map((d) => d._id),
    mode: body.mode,
    title: paperTitle,
    idempotencyKey: body.idempotencyKey || '',
    inputConfiguration: {
      mode: body.mode,
      allowPartialCoverage: Boolean(body.allowPartialCoverage),
      totalSlots: blueprintResult.blueprint.length,
      totalMarks: blueprintResult.summary.totalMarks,
    },
    status: JOB_STATUS.QUEUED,
    currentStage: 'Queued for generation',
    stageHistory: [{ stage: JOB_STATUS.QUEUED, message: 'Job accepted and queued', at: new Date() }],
  });

  paper.generationJobId = job._id;
  await paper.save();

  pattern.lastUsedAt = new Date();
  await pattern.save();

  await syncSubjectPaperStats(subject._id, ownerId);

  enqueueGenerationJob(job._id);

  return { duplicate: false, job: job.toJSON(), paper: paper.toJSON() };
}

export async function getJobStatus(ownerId, jobId) {
  const job = await GenerationJob.findOne({ _id: jobId, ownerId });
  if (!job) {
    throw ApiError.notFound('Generation job not found.');
  }
  return job.toJSON();
}

export async function retryJob(ownerId, jobId) {
  const job = await GenerationJob.findOne({ _id: jobId, ownerId });
  if (!job) {
    throw ApiError.notFound('Generation job not found.');
  }
  if (ACTIVE_JOB_STATUSES.includes(job.status) || isGenerationJobScheduled(job._id)) {
    throw new ApiError(409, 'Generation job is already running.', ERROR_CODES.DUPLICATE_JOB);
  }
  if (job.retryCount >= job.maxRetries) {
    throw ApiError.badRequest(
      `Maximum retry limit (${job.maxRetries}) reached for this generation job.`
    );
  }

  job.retryCount += 1;
  job.status = JOB_STATUS.QUEUED;
  job.currentStage = `Queued for retry #${job.retryCount}`;
  job.errorDetails = { code: '', message: '', stage: '', at: null };
  job.stageHistory.push({
    stage: JOB_STATUS.QUEUED,
    message: `Retry #${job.retryCount} requested by faculty`,
    at: new Date(),
  });
  await job.save();

  enqueueGenerationJob(job._id);
  return job.toJSON();
}

export async function listGenerationHistory(ownerId, query) {
  const filter = { ownerId };
  if (query.subjectId) filter.subjectId = query.subjectId;
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    GenerationJob.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .populate('subjectId', 'name code'),
    GenerationJob.countDocuments(filter),
  ]);

  const jobs = items.map((j) => {
    const json = j.toJSON();
    if (j.subjectId && typeof j.subjectId === 'object' && j.subjectId.code) {
      json.subject = { id: String(j.subjectId._id), name: j.subjectId.name, code: j.subjectId.code };
      json.subjectId = String(j.subjectId._id);
    }
    return json;
  });

  return {
    jobs,
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function listPapers(ownerId, query) {
  const filter = { ownerId };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.mode) filter.mode = query.mode;
  if (query.status) filter.generationStatus = query.status;

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    QuestionPaper.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .populate('subjectId', 'name code department semester'),
    QuestionPaper.countDocuments(filter),
  ]);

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
    return json;
  });

  return {
    papers,
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

/**
 * Returns ONLY the student-facing Question Paper and Questions.
 * NEVER queries or attaches AnswerKey / Answer data!
 */
export async function getPaperById(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId }).populate(
    'subjectId',
    'name code department semester'
  );
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }

  const questions = await Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 });
  const json = paper.toJSON();
  if (paper.subjectId && typeof paper.subjectId === 'object' && paper.subjectId.code) {
    json.subject = {
      id: String(paper.subjectId._id),
      name: paper.subjectId.name,
      code: paper.subjectId.code,
      department: paper.subjectId.department,
      semester: paper.subjectId.semester,
    };
    json.subjectId = String(paper.subjectId._id);
  }

  return {
    paper: json,
    questions: questions.map((q) => q.toJSON()),
  };
}

/**
 * Separate faculty-protected Answer Key retrieval.
 */
export async function getPaperAnswerKey(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId }).select(
    'title mode evidenceMode totalMarks answerableMarks header'
  );
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }

  const [answerKey, answers, questions] = await Promise.all([
    AnswerKey.findOne({ paperId: paper._id, ownerId }),
    Answer.find({ paperId: paper._id, ownerId }).sort({ questionNumber: 1, displayLabel: 1 }),
    Question.find({ paperId: paper._id, ownerId }).select('displayLabel questionType text marks unit topic'),
  ]);

  const qMap = new Map(questions.map((q) => [String(q._id), q.toJSON()]));

  return {
    paperId: String(paper._id),
    title: paper.title,
    mode: paper.mode,
    evidenceMode: paper.evidenceMode,
    answerKey: answerKey ? answerKey.toJSON() : null,
    answers: answers.map((a) => {
      const aj = a.toJSON();
      aj.question = qMap.get(aj.questionId) || null;
      return aj;
    }),
  };
}

export async function getPaperValidationReport(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }
  const report = await runPaperQualityValidation(paper._id, ownerId);
  return { paperId: String(paper._id), validationReport: report };
}

export async function updateQuestionManually(ownerId, paperId, questionId, updates) {
  const question = await Question.findOne({ _id: questionId, paperId, ownerId });
  if (!question) {
    throw ApiError.notFound('Question not found.');
  }

  const textChanged = updates.text !== undefined && updates.text !== question.text;
  if (updates.text !== undefined) question.text = updates.text;
  if (updates.options !== undefined) question.options = updates.options;
  if (updates.topic !== undefined) question.topic = updates.topic;
  if (updates.unit !== undefined) question.unit = updates.unit;
  if (updates.reviewStatus !== undefined) question.reviewStatus = updates.reviewStatus;
  question.facultyEdited = true;
  question.lastEditedAt = new Date();
  await question.save();

  // Flag linked answer for regeneration whenever question prompt changes
  if (textChanged || updates.options !== undefined) {
    await Answer.findOneAndUpdate(
      { questionId: question._id, ownerId },
      {
        $set: {
          needsRegeneration: true,
          reviewStatus: REVIEW_STATUS.NEEDS_REVIEW,
        },
      }
    );
  }

  const report = await runPaperQualityValidation(paperId, ownerId);
  return { question: question.toJSON(), validationReport: report };
}

export async function regenerateSingleQuestion(ownerId, paperId, questionId) {
  const [paper, question, subject] = await Promise.all([
    QuestionPaper.findOne({ _id: paperId, ownerId }),
    Question.findOne({ _id: questionId, paperId, ownerId }),
    QuestionPaper.findOne({ _id: paperId, ownerId }).then((p) =>
      p ? Subject.findOne({ _id: p.subjectId, ownerId }) : null
    ),
  ]);

  if (!paper || !question || !subject) {
    throw ApiError.notFound('Question or paper not found.');
  }

  const slot = (paper.blueprint || []).find((b) => b.slotId === question.slotId);
  if (!slot) {
    throw ApiError.badRequest('Blueprint slot for this question could not be found.');
  }

  const otherQuestions = await Question.find({
    paperId: paper._id,
    ownerId,
    _id: { $ne: question._id },
  }).select('text');

  const syllabusDoc = paper.syllabusDocumentId
    ? await DocumentModel.findOne({ _id: paper.syllabusDocumentId, ownerId }).select(
        'approvedUnits extractedUnits'
      )
    : null;
  const syllabusUnits =
    syllabusDoc?.approvedUnits?.length > 0
      ? syllabusDoc.approvedUnits
      : syllabusDoc?.extractedUnits || [];

  const { slotContexts } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: paper.mode,
    sourceDocumentIds: paper.sourceDocumentIds,
    syllabusUnits,
    blueprint: [slot],
  });

  const prompt = buildQuestionGenerationPrompt({
    subject,
    mode: paper.mode,
    slots: [slot],
    slotContexts,
    existingQuestionTexts: [question.text, ...otherQuestions.map((q) => q.text)],
    syllabusUnits,
  });

  const aiQuestions = await generateQuestionsBatch({ prompt });
  const generated = aiQuestions.find((q) => q.slotId === slot.slotId) || aiQuestions[0];
  if (!generated) {
    throw new ApiError(502, 'Gemini did not return a replacement question.', ERROR_CODES.AI_GENERATION_FAILED);
  }

  const ctx = slotContexts.get(slot.slotId);
  question.text = generated.text.trim();
  question.options = slot.questionType === 'mcq' ? (generated.options || []).slice(0, 4) : [];
  question.topic = slot.topic || generated.topic || question.topic;
  question.sourceReferences = ctx?.references || [];
  question.facultyEdited = false;
  question.reviewStatus =
    paper.mode !== GENERATION_MODES.SYLLABUS && question.sourceReferences.length > 0
      ? REVIEW_STATUS.SOURCE_SUPPORTED
      : REVIEW_STATUS.GENERATED;
  await question.save();

  // Flag linked answer for regeneration after question replacement
  await Answer.findOneAndUpdate(
    { questionId: question._id, ownerId },
    { $set: { needsRegeneration: true, reviewStatus: REVIEW_STATUS.NEEDS_REVIEW } }
  );

  const report = await runPaperQualityValidation(paper._id, ownerId);
  return { question: question.toJSON(), validationReport: report };
}

export async function updateAnswerManually(ownerId, paperId, answerId, updates) {
  const answer = await Answer.findOne({ _id: answerId, paperId, ownerId });
  if (!answer) {
    throw ApiError.notFound('Answer not found.');
  }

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

  const report = await runPaperQualityValidation(paperId, ownerId);
  return { answer: answer.toJSON(), validationReport: report };
}

export async function regenerateSingleAnswer(ownerId, paperId, answerId) {
  const answer = await Answer.findOne({ _id: answerId, paperId, ownerId });
  if (!answer) {
    throw ApiError.notFound('Answer not found.');
  }

  const [paper, question] = await Promise.all([
    QuestionPaper.findOne({ _id: paperId, ownerId }),
    Question.findOne({ _id: answer.questionId, paperId, ownerId }),
  ]);
  const subject = paper ? await Subject.findOne({ _id: paper.subjectId, ownerId }) : null;
  if (!paper || !question || !subject) {
    throw ApiError.notFound('Associated paper or question not found.');
  }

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
      {
        question: question.toJSON(),
        textBlock: slot ? slotContexts.get(slot.slotId)?.textBlock || '' : '',
      },
    ],
  });

  const aiAnswers = await generateAnswersBatch({ prompt });
  const generated = aiAnswers.find((a) => String(a.questionId) === String(question._id)) || aiAnswers[0];
  if (!generated) {
    throw new ApiError(502, 'Gemini did not return a replacement answer.', ERROR_CODES.AI_GENERATION_FAILED);
  }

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

  const report = await runPaperQualityValidation(paper._id, ownerId);
  return { answer: answer.toJSON(), validationReport: report };
}

export async function generateMissingAnswers(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }

  const subject = await Subject.findOne({ _id: paper.subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }

  let answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId });
  if (!answerKey) {
    answerKey = await AnswerKey.create({
      ownerId,
      paperId: paper._id,
      subjectId: paper.subjectId,
      overallStatus: REVIEW_STATUS.GENERATED,
    });
  }

  const [questions, existingAnswers] = await Promise.all([
    Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 }),
    Answer.find({ paperId: paper._id, ownerId }).select('questionId'),
  ]);

  const answeredSet = new Set(existingAnswers.map((a) => String(a.questionId)));
  const missingQuestions = questions.filter((q) => !answeredSet.has(String(q._id)));

  if (missingQuestions.length === 0) {
    const report = await runPaperQualityValidation(paper._id, ownerId);
    return { generatedCount: 0, validationReport: report };
  }

  const slots = missingQuestions
    .map((q) => (paper.blueprint || []).find((b) => b.slotId === q.slotId))
    .filter(Boolean);

  const { slotContexts } = await retrieveContentForBlueprint({
    ownerId,
    subjectId: subject._id,
    mode: paper.mode,
    sourceDocumentIds: paper.sourceDocumentIds,
    syllabusUnits: [],
    blueprint: slots,
  });

  let generatedCount = 0;
  for (const q of missingQuestions) {
    const prompt = buildAnswerGenerationPrompt({
      subject,
      mode: paper.mode,
      questionsWithContext: [
        { question: q.toJSON(), textBlock: slotContexts.get(q.slotId)?.textBlock || '' },
      ],
    });
    const aiAnswers = await generateAnswersBatch({ prompt, maxRetries: 2 });
    const aiAns = aiAnswers.find((a) => String(a.questionId) === String(q._id)) || aiAnswers[0];
    if (!aiAns) continue;

    const hasSourceRefs = (q.sourceReferences || []).length > 0;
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
          evidenceNote:
            paper.mode === GENERATION_MODES.SYLLABUS
              ? 'Syllabus-scoped answer generated from general academic knowledge (not verified against uploaded study materials).'
              : hasSourceRefs
                ? 'Generated using retrieved study material references. Review before approval.'
                : 'Insufficient study material support found; faculty review required.',
          reviewStatus:
            paper.mode !== GENERATION_MODES.SYLLABUS && hasSourceRefs
              ? REVIEW_STATUS.SOURCE_SUPPORTED
              : REVIEW_STATUS.GENERATED,
          validationNotes: [],
          needsRegeneration: false,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    generatedCount += 1;
  }

  const report = await runPaperQualityValidation(paper._id, ownerId);
  return { generatedCount, validationReport: report };
}

export async function approvePaper(ownerId, paperId, { acknowledgeWarnings = false } = {}) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }

  const report = await runPaperQualityValidation(paper._id, ownerId);
  if (!report.isValid) {
    throw new ApiError(
      400,
      'Cannot approve a question paper with failing structural or answer validation errors. Resolve them first.',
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
      'This question paper has validation warnings. Review and explicitly acknowledge warnings before approving.',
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
    changeDescription: 'Faculty approved final paper',
    approvalStatus: 'APPROVED',
  });

  await ApprovalRecord.create({
    ownerId,
    questionPaperId: paper._id,
    versionId: version.id,
    versionNumber: version.versionNumber,
    approvedBy: ownerId,
    approvalStatus: 'APPROVED',
    comments: 'Approved for examination export.',
    validationSnapshot: report,
    approvedAt: now,
  });

  return { paper: (await QuestionPaper.findOne({ _id: paper._id, ownerId })).toJSON(), version, validationReport: report };
}

export async function deletePaper(ownerId, paperId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) {
    throw ApiError.notFound('Question paper not found.');
  }

  await Promise.all([
    Answer.deleteMany({ paperId: paper._id, ownerId }),
    AnswerKey.deleteMany({ paperId: paper._id, ownerId }),
    Question.deleteMany({ paperId: paper._id, ownerId }),
    QuestionPaper.deleteOne({ _id: paper._id, ownerId }),
  ]);

  await syncSubjectPaperStats(paper.subjectId, ownerId);
  return { deletedId: String(paper._id) };
}
