import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  ACTIVE_JOB_STATUSES,
  GENERATION_MODES,
  JOB_STATUS,
  PAPER_STATUS,
  REVIEW_STATUS,
} from '../../constants/generation.js';
import { GenerationJob } from '../../models/GenerationJob.model.js';
import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { Question } from '../../models/Question.model.js';
import { AnswerKey } from '../../models/AnswerKey.model.js';
import { Answer } from '../../models/Answer.model.js';
import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { retrieveContentForBlueprint } from '../retrieval/contentRetriever.service.js';
import {
  buildAnswerGenerationPrompt,
  buildQuestionGenerationPrompt,
} from '../ai/prompts.js';
import {
  generateAnswersBatch,
  generateQuestionsBatch,
} from '../ai/gemini.service.js';
import {
  deriveReviewStatusForQuestion,
  runQualityAssurance,
} from '../validation/qaEngine.service.js';
import { createRevision } from '../versioning/versionManager.service.js';

function chunkArray(arr, size) {
  const safeSize = Math.max(1, Number(size) || 5);
  const out = [];
  for (let i = 0; i < arr.length; i += safeSize) {
    out.push(arr.slice(i, i + safeSize));
  }
  return out;
}

async function setJobStage(jobId, status, message, extraSet = {}) {
  return GenerationJob.findByIdAndUpdate(
    jobId,
    {
      $set: { status, currentStage: message, ...extraSet },
      $push: { stageHistory: { stage: status, message, at: new Date() } },
    },
    { returnDocument: 'after' }
  );
}

export async function syncSubjectPaperStats(subjectId, ownerId) {
  if (!subjectId) return;
  const count = await QuestionPaper.countDocuments({ subjectId, ownerId });
  await Subject.findOneAndUpdate(
    { _id: subjectId, ownerId },
    { $set: { 'stats.paperCount': count } }
  );
}

export async function runPaperQualityValidation(paperId, ownerId) {
  const paper = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paper) return null;

  const [questions, answers, syllabusDoc] = await Promise.all([
    Question.find({ paperId: paper._id, ownerId }).sort({ orderIndex: 1 }),
    Answer.find({ paperId: paper._id, ownerId }),
    paper.syllabusDocumentId
      ? DocumentModel.findOne({ _id: paper.syllabusDocumentId, ownerId }).select(
          'approvedUnits extractedUnits'
        )
      : Promise.resolve(null),
  ]);

  const syllabusUnits =
    syllabusDoc?.approvedUnits?.length > 0
      ? syllabusDoc.approvedUnits
      : syllabusDoc?.extractedUnits || [];

  const report = runQualityAssurance({
    paper,
    questions,
    answers,
    syllabusUnits,
  });

  paper.validationReport = report;
  if (paper.generationStatus !== PAPER_STATUS.FACULTY_APPROVED) {
    paper.generationStatus = report.isValid
      ? PAPER_STATUS.NEEDS_REVIEW
      : PAPER_STATUS.VALIDATION_FAILED;
  }
  await paper.save();

  // Keep AnswerKey summary counts synced
  const answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId });
  if (answerKey) {
    const approvedCount = answers.filter(
      (a) => a.reviewStatus === REVIEW_STATUS.FACULTY_APPROVED
    ).length;
    answerKey.answerCount = answers.length;
    answerKey.approvedCount = approvedCount;
    if (approvedCount === answers.length && answers.length > 0) {
      answerKey.overallStatus = REVIEW_STATUS.FACULTY_APPROVED;
    } else if (!report.isValid && report.answerIssues.length > 0) {
      answerKey.overallStatus = REVIEW_STATUS.VALIDATION_FAILED;
    } else if (answers.some((a) => a.needsRegeneration)) {
      answerKey.overallStatus = REVIEW_STATUS.NEEDS_REVIEW;
    } else if (
      paper.mode !== GENERATION_MODES.SYLLABUS &&
      answers.every((a) => a.sourceReferences?.length > 0)
    ) {
      answerKey.overallStatus = REVIEW_STATUS.SOURCE_SUPPORTED;
    } else {
      answerKey.overallStatus = REVIEW_STATUS.GENERATED;
    }
    await answerKey.save();
  }

  return report;
}

/**
 * Orchestrates the complete asynchronous Phase 4 generation job:
 * Preparing Blueprint -> Retrieving Content -> Batched Questions -> Separate Batched Answers -> QA Validation.
 * Never overwrites facultyEdited questions or answers on retry.
 */
export async function executeGenerationJob(jobId) {
  const startedAt = Date.now();

  // Atomic claim prevents duplicate execution of the same job
  const job = await GenerationJob.findOneAndUpdate(
    {
      _id: jobId,
      status: { $nin: ACTIVE_JOB_STATUSES },
    },
    {
      $set: {
        status: JOB_STATUS.PREPARING_BLUEPRINT,
        currentStage: 'Preparing validated blueprint',
        'metrics.startedAt': new Date(),
        errorDetails: { code: '', message: '', stage: '', at: null },
      },
      $push: {
        stageHistory: {
          stage: JOB_STATUS.PREPARING_BLUEPRINT,
          message: 'Preparing validated blueprint',
          at: new Date(),
        },
      },
    },
    { returnDocument: 'after' }
  );

  if (!job) {
    logger.info({ jobId }, 'Skipping generation job — missing or already active');
    return { skipped: true };
  }

  let geminiCalls = 0;

  try {
    const [subject, paper, syllabusDoc] = await Promise.all([
      Subject.findOne({ _id: job.subjectId, ownerId: job.ownerId }),
      QuestionPaper.findOne({ _id: job.paperId, ownerId: job.ownerId }),
      job.syllabusDocumentId
        ? DocumentModel.findOne({ _id: job.syllabusDocumentId, ownerId: job.ownerId }).select(
            'title approvedUnits extractedUnits syllabusStatus'
          )
        : Promise.resolve(null),
    ]);

    if (!subject || !paper) {
      throw new Error('Associated subject or question paper record no longer exists.');
    }

    paper.generationStatus = PAPER_STATUS.GENERATING;
    await paper.save();

    const syllabusUnits =
      syllabusDoc?.approvedUnits?.length > 0
        ? syllabusDoc.approvedUnits
        : syllabusDoc?.extractedUnits || [];

    const blueprint = paper.blueprint || [];
    if (blueprint.length === 0) {
      throw new Error('Question paper blueprint is empty.');
    }

    // STAGE 2: Retrieve relevant source chunks (never sends whole large documents)
    await setJobStage(
      job._id,
      JOB_STATUS.RETRIEVING_CONTENT,
      job.mode === GENERATION_MODES.SYLLABUS
        ? 'Preparing approved syllabus scope'
        : 'Retrieving relevant study material chunks'
    );

    const { slotContexts, coverage } = await retrieveContentForBlueprint({
      ownerId: job.ownerId,
      subjectId: job.subjectId,
      mode: job.mode,
      sourceDocumentIds: job.sourceDocumentIds,
      syllabusUnits,
      blueprint,
    });

    paper.validationReport = {
      ...(paper.validationReport?.toObject?.() || paper.validationReport || {}),
      coverageSummary: coverage,
    };
    await paper.save();

    // STAGE 3: Generate Questions in controlled batches (preserving existing/faculty-edited items on retry)
    await setJobStage(
      job._id,
      JOB_STATUS.GENERATING_QUESTIONS,
      'Generating questions according to the approved blueprint'
    );

    const existingQuestions = await Question.find({
      paperId: paper._id,
      ownerId: job.ownerId,
    });
    const existingBySlot = new Map(existingQuestions.map((q) => [q.slotId, q]));
    const slotsToGenerate = blueprint.filter((slot) => !existingBySlot.has(slot.slotId));

    const batchSize = Math.max(1, Math.min(10, Number(env.GENERATION_BATCH_SIZE) || 5));
    const questionBatches = chunkArray(slotsToGenerate, batchSize);
    const existingTexts = existingQuestions.map((q) => q.text);
    const failedSlots = [];

    for (let bIdx = 0; bIdx < questionBatches.length; bIdx += 1) {
      const batchSlots = questionBatches[bIdx];
      await setJobStage(
        job._id,
        JOB_STATUS.GENERATING_QUESTIONS,
        `Generating questions (batch ${bIdx + 1} of ${questionBatches.length})`
      );

      const prompt = buildQuestionGenerationPrompt({
        subject,
        mode: job.mode,
        slots: batchSlots,
        slotContexts,
        existingQuestionTexts: existingTexts,
        syllabusUnits,
      });

      geminiCalls += 1;
      const aiQuestions = await generateQuestionsBatch({ prompt });
      const aiBySlot = new Map(aiQuestions.map((q) => [q.slotId, q]));

      for (const slot of batchSlots) {
        const aiItem = aiBySlot.get(slot.slotId);
        if (!aiItem) {
          failedSlots.push(slot.slotId);
          continue;
        }

        const ctx = slotContexts.get(slot.slotId);
        const refs = ctx?.references || [];
        const hasSourceRefs = refs.length > 0;
        const orderIndex = blueprint.findIndex((b) => b.slotId === slot.slotId);

        const createdQ = await Question.create({
          ownerId: job.ownerId,
          paperId: paper._id,
          subjectId: job.subjectId,
          slotId: slot.slotId,
          sectionId: slot.sectionId,
          sectionName: slot.sectionName,
          questionNumber: slot.questionNumber,
          displayLabel: slot.displayLabel,
          orderIndex: orderIndex >= 0 ? orderIndex : 0,
          choiceGroupId: slot.choiceGroupId,
          alternativeTag: slot.alternativeTag,
          selectionRule: slot.selectionRule,
          // Blueprint controls type, unit, marks, difficulty, and Bloom — AI CANNOT override!
          questionType: slot.questionType,
          text: aiItem.text.trim(),
          options: slot.questionType === 'mcq' ? (aiItem.options || []).slice(0, 4) : [],
          unit: slot.unit,
          unitNumber: slot.unitNumber,
          topic: slot.topic || aiItem.topic || '',
          marks: slot.marks,
          difficulty: slot.difficulty,
          bloomLevel: slot.bloomLevel,
          sourceReferences: refs,
          reviewStatus: deriveReviewStatusForQuestion({
            hasSourceRefs,
            mode: job.mode,
            hasError: false,
            hasWarning: job.mode !== GENERATION_MODES.SYLLABUS && !hasSourceRefs,
            facultyEdited: false,
          }),
          validationNotes:
            job.mode !== GENERATION_MODES.SYLLABUS && !hasSourceRefs
              ? ['Insufficient study material excerpt found for this slot.']
              : [],
          facultyEdited: false,
        });

        existingBySlot.set(slot.slotId, createdQ);
        existingTexts.push(createdQ.text);
      }
    }

    const allQuestions = await Question.find({
      paperId: paper._id,
      ownerId: job.ownerId,
    }).sort({ orderIndex: 1 });

    if (allQuestions.length === 0) {
      throw new Error('Question generation produced zero valid questions.');
    }

    // STAGE 4: Separate Answer Key Generation (ONLY after question generation succeeds!)
    await setJobStage(
      job._id,
      JOB_STATUS.GENERATING_ANSWERS,
      'Generating separate answer key and marking schemes'
    );

    let answerKey = await AnswerKey.findOne({ paperId: paper._id, ownerId: job.ownerId });
    if (!answerKey) {
      answerKey = await AnswerKey.create({
        ownerId: job.ownerId,
        paperId: paper._id,
        subjectId: job.subjectId,
        overallStatus: REVIEW_STATUS.GENERATED,
      });
    }

    const existingAnswers = await Answer.find({
      paperId: paper._id,
      ownerId: job.ownerId,
    });
    const existingAnswerByQId = new Map(existingAnswers.map((a) => [String(a.questionId), a]));
    const questionsNeedingAnswers = allQuestions.filter((q) => {
      const existing = existingAnswerByQId.get(String(q._id));
      if (!existing) return true;
      if (existing.facultyEdited) return false;
      return existing.needsRegeneration;
    });

    const answerBatches = chunkArray(questionsNeedingAnswers, batchSize);
    for (let bIdx = 0; bIdx < answerBatches.length; bIdx += 1) {
      const batchQs = answerBatches[bIdx];
      await setJobStage(
        job._id,
        JOB_STATUS.GENERATING_ANSWERS,
        `Generating answers (batch ${bIdx + 1} of ${answerBatches.length})`
      );

      const questionsWithContext = batchQs.map((q) => ({
        question: q.toJSON(),
        textBlock: slotContexts.get(q.slotId)?.textBlock || '',
      }));

      const prompt = buildAnswerGenerationPrompt({
        subject,
        mode: job.mode,
        questionsWithContext,
      });

      geminiCalls += 1;
      const aiAnswers = await generateAnswersBatch({ prompt });
      const aiByQId = new Map(aiAnswers.map((a) => [String(a.questionId), a]));

      for (const q of batchQs) {
        const aiAns = aiByQId.get(String(q._id));
        if (!aiAns) continue;

        const hasSourceRefs = (q.sourceReferences || []).length > 0;
        const evidenceNote =
          job.mode === GENERATION_MODES.SYLLABUS
            ? 'Syllabus-scoped answer generated from general academic knowledge (not verified against uploaded study materials).'
            : hasSourceRefs
              ? 'Generated using retrieved study material references. Review before approval.'
              : 'Insufficient study material support found; faculty review required.';

        const schemeSum = (aiAns.markingScheme || []).reduce(
          (sum, item) => sum + (Number(item.marks) || 0),
          0
        );
        const notes = [];
        if (schemeSum > q.marks + 0.01) {
          notes.push(`Marking scheme sum (${schemeSum}) exceeds question marks (${q.marks}).`);
        }

        const reviewStatus =
          notes.length > 0
            ? REVIEW_STATUS.NEEDS_REVIEW
            : job.mode !== GENERATION_MODES.SYLLABUS && hasSourceRefs
              ? REVIEW_STATUS.SOURCE_SUPPORTED
              : job.mode !== GENERATION_MODES.SYLLABUS
                ? REVIEW_STATUS.NEEDS_REVIEW
                : REVIEW_STATUS.GENERATED;

        await Answer.findOneAndUpdate(
          { questionId: q._id, ownerId: job.ownerId },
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
              evidenceNote,
              reviewStatus,
              validationNotes: notes,
              needsRegeneration: false,
            },
          },
          { upsert: true, returnDocument: 'after' }
        );
      }
    }

    // One bounded single-question recovery pass if Gemini skipped any answer(s) in a batch
    const afterBatchAnswers = await Answer.find({ paperId: paper._id, ownerId: job.ownerId }).select('questionId');
    const answeredIds = new Set(afterBatchAnswers.map((a) => String(a.questionId)));
    const skippedQuestions = allQuestions.filter((q) => !answeredIds.has(String(q._id)));

    for (const q of skippedQuestions) {
      const prompt = buildAnswerGenerationPrompt({
        subject,
        mode: job.mode,
        questionsWithContext: [{ question: q.toJSON(), textBlock: slotContexts.get(q.slotId)?.textBlock || '' }],
      });
      geminiCalls += 1;
      const aiAnswers = await generateAnswersBatch({ prompt, maxRetries: 2 });
      const aiAns = aiAnswers.find((a) => String(a.questionId) === String(q._id)) || aiAnswers[0];
      if (!aiAns) continue;

      const hasSourceRefs = (q.sourceReferences || []).length > 0;
      await Answer.findOneAndUpdate(
        { questionId: q._id, ownerId: job.ownerId },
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
              job.mode === GENERATION_MODES.SYLLABUS
                ? 'Syllabus-scoped answer generated from general academic knowledge (not verified against uploaded study materials).'
                : hasSourceRefs
                  ? 'Generated using retrieved study material references. Review before approval.'
                  : 'Insufficient study material support found; faculty review required.',
            reviewStatus:
              job.mode !== GENERATION_MODES.SYLLABUS && hasSourceRefs
                ? REVIEW_STATUS.SOURCE_SUPPORTED
                : REVIEW_STATUS.GENERATED,
            validationNotes: [],
            needsRegeneration: false,
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    }

    // STAGE 5: Deterministic Quality Assurance Validation
    await setJobStage(
      job._id,
      JOB_STATUS.VALIDATING,
      'Running structural, unit, duplicate, and answer-key QA checks'
    );

    const report = await runPaperQualityValidation(paper._id, job.ownerId);
    const totalAnswers = await Answer.countDocuments({ paperId: paper._id, ownerId: job.ownerId });
    const isPartial = failedSlots.length > 0 || totalAnswers < allQuestions.length;
    const finalJobStatus = isPartial ? JOB_STATUS.PARTIAL : JOB_STATUS.COMPLETED;

    // Record initial immutable version snapshot (v1) after generation completes
    await createRevision({
      ownerId: job.ownerId,
      paperId: paper._id,
      modifiedBy: job.ownerId,
      changeDescription: isPartial
        ? `Initial AI generation (partial: ${allQuestions.length}/${blueprint.length} questions, ${totalAnswers} answers)`
        : `Initial AI generation (${allQuestions.length} questions, ${totalAnswers} answers)`,
    });

    await setJobStage(
      job._id,
      finalJobStatus,
      isPartial
        ? `Partial completion: ${allQuestions.length}/${blueprint.length} questions, ${totalAnswers} answers`
        : `Completed: ${allQuestions.length} questions and ${totalAnswers} answers generated`,
      {
        'metrics.completedAt': new Date(),
        'metrics.durationMs': Date.now() - startedAt,
        'metrics.geminiCalls': geminiCalls,
        'metrics.questionsGenerated': allQuestions.length,
        'metrics.answersGenerated': totalAnswers,
        'metrics.failedSlots': failedSlots,
      }
    );

    await syncSubjectPaperStats(job.subjectId, job.ownerId);

    return {
      skipped: false,
      status: finalJobStatus,
      paperId: String(paper._id),
      report,
    };
  } catch (err) {
    const errorCode = err?.code || 'GENERATION_FAILED';
    const errorMessage = err?.message || 'Question paper generation failed.';
    logger.error({ err, jobId: String(job._id), errorCode }, 'Generation job failed');

    await GenerationJob.findByIdAndUpdate(job._id, {
      $set: {
        status: JOB_STATUS.FAILED,
        currentStage: 'Generation failed',
        errorDetails: {
          code: errorCode,
          message: errorMessage,
          stage: job.status,
          at: new Date(),
        },
        'metrics.completedAt': new Date(),
        'metrics.durationMs': Date.now() - startedAt,
        'metrics.geminiCalls': geminiCalls,
      },
      $push: {
        stageHistory: { stage: JOB_STATUS.FAILED, message: errorMessage, at: new Date() },
      },
    });

    if (job.paperId) {
      await QuestionPaper.findByIdAndUpdate(job.paperId, {
        $set: { generationStatus: PAPER_STATUS.VALIDATION_FAILED },
      });
    }

    return { skipped: false, failed: true, error: { code: errorCode, message: errorMessage } };
  }
}
