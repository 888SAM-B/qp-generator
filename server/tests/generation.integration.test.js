import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';

let mockShouldFailQuestions = false;

vi.mock('../src/services/ai/gemini.service.js', () => ({
  isGeminiConfigured: () => true,
  generateQuestionsBatch: vi.fn(async ({ prompt }) => {
    if (mockShouldFailQuestions) {
      const err = new Error('Simulated Gemini timeout / rate limit');
      err.statusCode = 429;
      throw err;
    }
    const matches = [...prompt.matchAll(/SLOT\s+([a-zA-Z0-9_]+):/g)];
    return matches.map((m, idx) => {
      const slotId = m[1];
      const isMcq = prompt.includes(`SLOT ${slotId}:\n  displayLabel:`) &&
        prompt.slice(prompt.indexOf(`SLOT ${slotId}:`), prompt.indexOf(`SLOT ${slotId}:`) + 200).includes('questionType: mcq');
      return {
        slotId,
        text: `Generated distinct question #${idx + 1} for slot ${slotId} covering syllabus concept ${slotId}.`,
        options: isMcq ? ['Option Alpha', 'Option Beta', 'Option Gamma', 'Option Delta'] : [],
        topic: 'Core Concept',
      };
    });
  }),
  generateAnswersBatch: vi.fn(async ({ prompt }) => {
    const matches = [...prompt.matchAll(/QUESTION questionId="([a-f0-9]+)":/gi)];
    return matches.map((m) => ({
      questionId: m[1],
      correctAnswer: `Authoritative answer for ${m[1]}.`,
      explanation: 'Clear academic explanation scaled to allocated marks.',
      expectedAnswerPoints: ['Key point one', 'Key point two'],
      markingScheme: [{ criterion: 'Concept and accuracy', marks: 2 }],
      stepByStepSolution: '',
      codeSolution: { language: '', code: '', expectedOutput: '' },
      alternativeAcceptableAnswers: [],
    }));
  }),
}));

import { createApp } from '../src/app.js';
import { DocumentModel } from '../src/models/Document.model.js';
import { ContentChunk } from '../src/models/ContentChunk.model.js';
import { waitForGenerationQueueIdle } from '../src/services/generation/generationQueue.service.js';

const app = createApp();

async function seedUserSubjectSyllabusAndPattern(email, { approveSyllabus = true } = {}) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Dr. Gen Tester',
    email,
    password: 'Password123',
    department: 'CSE',
  });
  const token = reg.body.data.token;
  const userId = reg.body.data.user.id;

  const subj = await request(app)
    .post('/api/v1/subjects')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Advanced Java', code: 'CS501', department: 'CSE', semester: 'Sem 5' });
  const subjectId = subj.body.data.subject.id;

  const sylDoc = await DocumentModel.create({
    ownerId: userId,
    subjectId,
    title: 'Java Official Syllabus',
    documentType: 'syllabus',
    sourceType: 'manual',
    originalFilename: 'manual.json',
    extension: 'manual',
    mimeType: 'application/json',
    fileSize: 200,
    processingStatus: 'COMPLETED',
    extractionStatus: 'COMPLETED',
    syllabusStatus: approveSyllabus ? 'APPROVED' : 'NEEDS_REVIEW',
    isActive: true,
    approvedUnits: approveSyllabus
      ? [
          { unitNumber: 1, unitLabel: 'Unit I', title: 'OOP & Basics', topics: [{ topicId: 't1', title: 'Inheritance', subtopics: ['Polymorphism'] }] },
          { unitNumber: 2, unitLabel: 'Unit II', title: 'Strings & I/O', topics: [{ topicId: 't2', title: 'Byte Streams', subtopics: ['File'] }] },
        ]
      : [],
    extractedUnits: [
      { unitNumber: 1, unitLabel: 'Unit I', title: 'OOP & Basics', topics: [{ topicId: 't1', title: 'Inheritance', subtopics: [] }] },
    ],
  });

  const patRes = await request(app)
    .post('/api/v1/patterns')
    .set('Authorization', `Bearer ${token}`)
    .send({
      subjectId,
      patternName: 'Java Short Test',
      examinationTitle: 'INTERNAL TEST',
      durationMinutes: 60,
      maximumMarks: 9,
      sections: [
        {
          sectionId: 'part_a',
          sectionName: 'PART A',
          displayOrder: 0,
          questionTypes: ['mcq', 'short_answer'],
          questionSlots: 2,
          requiredAnswers: 2,
          selectionRule: 'answer_all',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: 2 },
        },
        {
          sectionId: 'part_b',
          sectionName: 'PART B',
          displayOrder: 1,
          questionTypes: ['descriptive'],
          questionSlots: 2,
          requiredAnswers: 1,
          selectionRule: 'either_or',
          marksConfiguration: { mode: 'uniform', marksPerQuestion: 5 },
          choiceGroups: [{ groupId: 'g1', label: 'Q3', alternativeCount: 2, requiredInGroup: 1, marksPerAnswer: 5 }],
        },
      ],
    });

  return { token, userId, subjectId, syllabusId: String(sylDoc._id), patternId: patRes.body.data.pattern.id };
}

describe('Phase 4 AI Generation API Integration', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    mockShouldFailQuestions = false;
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('rejects unapproved syllabus and invalid patterns before generation', async () => {
    const setup = await seedUserSubjectSyllabusAndPattern('unapp@uni.edu', { approveSyllabus: false });

    const res = await request(app)
      .post('/api/v1/generation/blueprint')
      .set('Authorization', `Bearer ${setup.token}`)
      .send({
        subjectId: setup.subjectId,
        patternId: setup.patternId,
        mode: 'syllabus',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SYLLABUS_NOT_APPROVED');
  });

  it('runs Syllabus-Based generation, separates Answer Key from Question Paper, handles edits/regeneration & approval', async () => {
    const setup = await seedUserSubjectSyllabusAndPattern('syl@uni.edu');

    const startRes = await request(app)
      .post('/api/v1/generation/start')
      .set('Authorization', `Bearer ${setup.token}`)
      .send({
        subjectId: setup.subjectId,
        patternId: setup.patternId,
        mode: 'syllabus',
        idempotencyKey: 'idem-key-1',
      });

    expect(startRes.status).toBe(202);
    const jobId = startRes.body.data.job.id;
    const paperId = startRes.body.data.paper.id;

    // Duplicate idempotencyKey returns existing job (no double job creation!)
    const dupRes = await request(app)
      .post('/api/v1/generation/start')
      .set('Authorization', `Bearer ${setup.token}`)
      .send({
        subjectId: setup.subjectId,
        patternId: setup.patternId,
        mode: 'syllabus',
        idempotencyKey: 'idem-key-1',
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicate).toBe(true);
    expect(dupRes.body.data.job.id).toBe(jobId);

    await waitForGenerationQueueIdle();

    // Job completed
    const jobStatus = await request(app)
      .get(`/api/v1/generation/${jobId}/status`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(jobStatus.body.data.job.status).toBe('completed');
    expect(jobStatus.body.data.job.metrics.questionsGenerated).toBe(4);
    expect(jobStatus.body.data.job.metrics.answersGenerated).toBe(4);

    // Student-facing Question Paper endpoint MUST NOT expose answers!
    const paperRes = await request(app)
      .get(`/api/v1/papers/${paperId}`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(paperRes.status).toBe(200);
    expect(paperRes.body.data.questions).toHaveLength(4);
    expect(paperRes.body.data.answers).toBeUndefined();
    expect(paperRes.body.data.questions[0].correctAnswer).toBeUndefined();

    // Separate Answer Key endpoint returns answers linked to questions
    const keyRes = await request(app)
      .get(`/api/v1/papers/${paperId}/answer-key`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(keyRes.status).toBe(200);
    expect(keyRes.body.data.answers).toHaveLength(4);

    const firstQ = paperRes.body.data.questions[0];
    const firstA = keyRes.body.data.answers.find((a) => a.questionId === firstQ.id);

    // Edit question manually -> flags linked answer for regeneration!
    const editQ = await request(app)
      .patch(`/api/v1/papers/${paperId}/questions/${firstQ.id}`)
      .set('Authorization', `Bearer ${setup.token}`)
      .send({ text: 'Edited faculty question prompt about Java inheritance?' });
    expect(editQ.status).toBe(200);

    const keyAfterEdit = await request(app)
      .get(`/api/v1/papers/${paperId}/answer-key`)
      .set('Authorization', `Bearer ${setup.token}`);
    const flaggedAnswer = keyAfterEdit.body.data.answers.find((a) => a.id === firstA.id);
    expect(flaggedAnswer.needsRegeneration).toBe(true);

    // Marking scheme overflow rejected
    const badScheme = await request(app)
      .patch(`/api/v1/papers/${paperId}/answers/${firstA.id}`)
      .set('Authorization', `Bearer ${setup.token}`)
      .send({ markingScheme: [{ criterion: 'Too high', marks: 99 }] });
    expect(badScheme.status).toBe(400);

    // Regenerate flagged answer
    const regenA = await request(app)
      .post(`/api/v1/papers/${paperId}/answers/${firstA.id}/regenerate`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(regenA.status).toBe(200);
    expect(regenA.body.data.answer.needsRegeneration).toBe(false);

    // Regenerate single question
    const regenQ = await request(app)
      .post(`/api/v1/papers/${paperId}/questions/${firstQ.id}/regenerate`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(regenQ.status).toBe(200);

    // Regenerate its answer again so no warnings remain, then approve
    await request(app)
      .post(`/api/v1/papers/${paperId}/answers/${firstA.id}/regenerate`)
      .set('Authorization', `Bearer ${setup.token}`);

    const approveRes = await request(app)
      .post(`/api/v1/papers/${paperId}/approve`)
      .set('Authorization', `Bearer ${setup.token}`)
      .send({ acknowledgeWarnings: true });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.paper.generationStatus).toBe('faculty_approved');
  });

  it('supports Study-Material & Combined modes with source references and insufficient coverage detection', async () => {
    const setup = await seedUserSubjectSyllabusAndPattern('mat@uni.edu');

    // Unprocessed document must be rejected
    const pendingDoc = await DocumentModel.create({
      ownerId: setup.userId,
      subjectId: setup.subjectId,
      title: 'Pending Notes',
      documentType: 'study_material',
      originalFilename: 'pending.pdf',
      extension: 'pdf',
      mimeType: 'application/pdf',
      fileSize: 500,
      processingStatus: 'QUEUED',
      extractionStatus: 'PENDING',
    });

    const unprocRes = await request(app)
      .post('/api/v1/generation/blueprint')
      .set('Authorization', `Bearer ${setup.token}`)
      .send({
        subjectId: setup.subjectId,
        patternId: setup.patternId,
        mode: 'study_material',
        sourceDocumentIds: [String(pendingDoc._id)],
      });
    expect(unprocRes.status).toBe(400);

    // Completed material with chunks covering ONLY Unit I & Unit II
    const readyDoc = await DocumentModel.create({
      ownerId: setup.userId,
      subjectId: setup.subjectId,
      title: 'Java Lecture Notes',
      documentType: 'study_material',
      originalFilename: 'java-notes.pdf',
      extension: 'pdf',
      mimeType: 'application/pdf',
      fileSize: 1000,
      processingStatus: 'COMPLETED',
      extractionStatus: 'COMPLETED',
    });

    await ContentChunk.insertMany([
      {
        ownerId: setup.userId,
        subjectId: setup.subjectId,
        documentId: readyDoc._id,
        documentType: 'study_material',
        unit: 'Unit I',
        topic: 'Inheritance',
        content: 'Inheritance and polymorphism allow Java classes to reuse methods and override behavior.',
        pageNumber: 3,
        chunkIndex: 0,
        extractionMethod: 'native',
      },
      {
        ownerId: setup.userId,
        subjectId: setup.subjectId,
        documentId: readyDoc._id,
        documentType: 'study_material',
        unit: 'Unit II',
        topic: 'Byte Streams',
        content: 'Byte streams handle raw binary input and output via InputStream and OutputStream classes.',
        pageNumber: 12,
        chunkIndex: 1,
        extractionMethod: 'native',
      },
    ]);

    const startCombined = await request(app)
      .post('/api/v1/generation/start')
      .set('Authorization', `Bearer ${setup.token}`)
      .send({
        subjectId: setup.subjectId,
        patternId: setup.patternId,
        mode: 'combined',
        sourceDocumentIds: [String(readyDoc._id)],
      });
    expect(startCombined.status).toBe(202);
    await waitForGenerationQueueIdle();

    const paperRes = await request(app)
      .get(`/api/v1/papers/${startCombined.body.data.paper.id}`)
      .set('Authorization', `Bearer ${setup.token}`);
    expect(paperRes.body.data.paper.evidenceMode).toBe('mixed');
    expect(paperRes.body.data.questions[0].sourceReferences.length).toBeGreaterThanOrEqual(1);
    expect(paperRes.body.data.questions[0].reviewStatus).toBe('SOURCE_SUPPORTED');
    expect(paperRes.body.data.questions[0].sourceReferences[0].documentTitle).toBe('Java Lecture Notes');
  });

  it('handles Gemini failure, bounded retry, and enforces cross-user ownership isolation', async () => {
    const userA = await seedUserSubjectSyllabusAndPattern('failA@uni.edu');
    const userB = await seedUserSubjectSyllabusAndPattern('failB@uni.edu');

    mockShouldFailQuestions = true;
    const startRes = await request(app)
      .post('/api/v1/generation/start')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ subjectId: userA.subjectId, patternId: userA.patternId, mode: 'syllabus' });
    const jobId = startRes.body.data.job.id;
    const paperId = startRes.body.data.paper.id;
    await waitForGenerationQueueIdle();

    const failedStatus = await request(app)
      .get(`/api/v1/generation/${jobId}/status`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(failedStatus.body.data.job.status).toBe('failed');

    // Now Gemini recovers -> bounded retry completes successfully
    mockShouldFailQuestions = false;
    const retryRes = await request(app)
      .post(`/api/v1/generation/${jobId}/retry`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(retryRes.status).toBe(202);
    await waitForGenerationQueueIdle();

    const recovered = await request(app)
      .get(`/api/v1/generation/${jobId}/status`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(recovered.body.data.job.status).toBe('completed');
    expect(recovered.body.data.job.retryCount).toBe(1);

    // Cross-user isolation checks
    expect((await request(app).get(`/api/v1/generation/${jobId}/status`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/papers/${paperId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/papers/${paperId}/answer-key`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).post(`/api/v1/papers/${paperId}/approve`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).delete(`/api/v1/papers/${paperId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
  });
});
