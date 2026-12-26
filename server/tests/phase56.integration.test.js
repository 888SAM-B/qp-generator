import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';

import { ApiError } from '../src/utils/ApiError.js';

let mockCloudinaryShouldFail = false;

vi.mock('../src/services/storage/cloudinary.service.js', () => ({
  isCloudinaryConfigured: () => true,
  uploadGeneratedBuffer: vi.fn(async ({ buffer, ownerId, paperId, kind, extension }) => {
    if (mockCloudinaryShouldFail) {
      throw new ApiError(502, 'Simulated Cloudinary upload failure', 'STORAGE_ERROR');
    }
    return {
      publicId: `qp-generator/users/${ownerId}/generated-papers/${paperId}/${kind}/mock-${Date.now()}.${extension}`,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: extension,
      bytes: buffer.length,
      secureAccessRef: 'https://res.cloudinary.com/mock/raw/authenticated/mock',
    };
  }),
  generateSignedDownloadUrl: vi.fn(({ publicId }) => `https://signed.mock.cloudinary/${encodeURIComponent(publicId)}?sig=valid&exp=900`),
  deleteCloudinaryResource: vi.fn(async () => ({ result: 'ok' })),
  safeCleanupResource: vi.fn(async () => {}),
}));

vi.mock('../src/services/ai/gemini.service.js', () => ({
  isGeminiConfigured: () => true,
  generateQuestionsBatch: vi.fn(async ({ prompt }) => {
    const matches = [...prompt.matchAll(/SLOT\s+([a-zA-Z0-9_]+):/g)];
    return matches.map((m, idx) => ({
      slotId: m[1],
      text: `AI regenerated question ${idx + 1} for slot ${m[1]} covering core topic.`,
      options: [],
      topic: 'Core Topic',
    }));
  }),
  generateAnswersBatch: vi.fn(async ({ prompt }) => {
    const matches = [...prompt.matchAll(/QUESTION questionId="([a-f0-9]+)":/gi)];
    return matches.map((m) => ({
      questionId: m[1],
      correctAnswer: `Regenerated answer for ${m[1]}`,
      explanation: 'Clear explanation',
      expectedAnswerPoints: ['Point A'],
      markingScheme: [{ criterion: 'Accuracy', marks: 2 }],
      stepByStepSolution: '',
      codeSolution: { language: '', code: '', expectedOutput: '' },
      alternativeAcceptableAnswers: [],
    }));
  }),
}));

import { createApp } from '../src/app.js';
import { QuestionPaper } from '../src/models/QuestionPaper.model.js';
import { Question } from '../src/models/Question.model.js';
import { AnswerKey } from '../src/models/AnswerKey.model.js';
import { Answer } from '../src/models/Answer.model.js';

const app = createApp();

async function seedUserAndPaper(email) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Prof. Phase56',
    email,
    password: 'Password123',
    department: 'CSE',
  });
  const token = reg.body.data.token;
  const userId = reg.body.data.user.id;

  const subj = await request(app)
    .post('/api/v1/subjects')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'DBMS', code: 'CS301', department: 'CSE', semester: 'Sem 5' });
  const subjectId = subj.body.data.subject.id;

  const patRes = await request(app)
    .post('/api/v1/patterns')
    .set('Authorization', `Bearer ${token}`)
    .send({
      subjectId,
      patternName: 'Model Pattern',
      examinationTitle: 'MODEL EXAM',
      durationMinutes: 90,
      maximumMarks: 9,
      sections: [
        {
          sectionId: 'part_a',
          sectionName: 'PART A',
          displayOrder: 0,
          questionTypes: ['short_answer'],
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
  const pattern = patRes.body.data.pattern;

  const paper = await QuestionPaper.create({
    ownerId: userId,
    subjectId,
    patternId: pattern.id,
    mode: 'syllabus',
    evidenceMode: 'syllabus_scoped',
    title: 'CS301 Model Paper',
    header: {
      examinationTitle: 'MODEL EXAM',
      institutionName: 'DYC University',
      department: 'CSE',
      subjectName: 'DBMS',
      subjectCode: 'CS301',
      durationMinutes: 90,
      maximumMarks: 9,
      generalInstructions: ['Read carefully.'],
    },
    patternSnapshot: pattern,
    blueprint: [
      { slotId: 's1', sectionId: 'part_a', sectionName: 'PART A', questionNumber: 1, displayLabel: '1', selectionRule: 'answer_all', questionType: 'short_answer', marks: 2, unit: 'Unit I', difficulty: 'easy', bloomLevel: 'remember', countsTowardTotal: true },
      { slotId: 's2', sectionId: 'part_a', sectionName: 'PART A', questionNumber: 2, displayLabel: '2', selectionRule: 'answer_all', questionType: 'short_answer', marks: 2, unit: 'Unit II', difficulty: 'medium', bloomLevel: 'understand', countsTowardTotal: true },
      { slotId: 's3a', sectionId: 'part_b', sectionName: 'PART B', questionNumber: 3, displayLabel: '3(a)', choiceGroupId: 'g1', alternativeTag: 'a', selectionRule: 'either_or', questionType: 'descriptive', marks: 5, unit: 'Unit III', difficulty: 'medium', bloomLevel: 'apply', countsTowardTotal: true },
      { slotId: 's3b', sectionId: 'part_b', sectionName: 'PART B', questionNumber: 3, displayLabel: '3(b)', choiceGroupId: 'g1', alternativeTag: 'b', selectionRule: 'either_or', questionType: 'descriptive', marks: 5, unit: 'Unit IV', difficulty: 'hard', bloomLevel: 'analyze', countsTowardTotal: false },
    ],
    totalMarks: 14,
    answerableMarks: 9,
    totalDisplayedQuestions: 4,
    totalRequiredAnswers: 3,
    generationStatus: 'needs_review',
  });

  const ak = await AnswerKey.create({
    ownerId: userId,
    paperId: paper._id,
    subjectId,
    overallStatus: 'GENERATED',
  });

  const qDefs = [
    { slotId: 's1', sectionId: 'part_a', sectionName: 'PART A', questionNumber: 1, displayLabel: '1', orderIndex: 0, selectionRule: 'answer_all', questionType: 'short_answer', text: 'Define relational schema and keys clearly.', unit: 'Unit I', marks: 2, difficulty: 'easy', bloomLevel: 'remember' },
    { slotId: 's2', sectionId: 'part_a', sectionName: 'PART A', questionNumber: 2, displayLabel: '2', orderIndex: 1, selectionRule: 'answer_all', questionType: 'short_answer', text: 'Explain ACID properties of database transactions.', unit: 'Unit II', marks: 2, difficulty: 'medium', bloomLevel: 'understand' },
    { slotId: 's3a', sectionId: 'part_b', sectionName: 'PART B', questionNumber: 3, displayLabel: '3(a)', orderIndex: 2, choiceGroupId: 'g1', alternativeTag: 'a', selectionRule: 'either_or', questionType: 'descriptive', text: 'Describe B+ Tree indexing structure and operations.', unit: 'Unit III', marks: 5, difficulty: 'medium', bloomLevel: 'apply' },
    { slotId: 's3b', sectionId: 'part_b', sectionName: 'PART B', questionNumber: 3, displayLabel: '3(b)', orderIndex: 3, choiceGroupId: 'g1', alternativeTag: 'b', selectionRule: 'either_or', questionType: 'descriptive', text: 'Analyze normalization up to BCNF with examples.', unit: 'Unit IV', marks: 5, difficulty: 'hard', bloomLevel: 'analyze' },
  ];

  const questions = [];
  const answers = [];
  for (const qd of qDefs) {
    const q = await Question.create({ ownerId: userId, paperId: paper._id, subjectId, ...qd });
    const a = await Answer.create({
      ownerId: userId,
      answerKeyId: ak._id,
      paperId: paper._id,
      questionId: q._id,
      questionNumber: q.questionNumber,
      displayLabel: q.displayLabel,
      allocatedMarks: q.marks,
      correctAnswer: `Expected answer for Q${q.displayLabel}.`,
      explanation: 'Grading note',
      markingScheme: [{ criterion: 'Core concept', marks: q.marks }],
    });
    questions.push(q);
    answers.push(a);
  }

  return { token, userId, subjectId, paperId: String(paper._id), questions, answers };
}

describe('Phase 5 & 6 Integration Tests', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    mockCloudinaryShouldFail = false;
  });

  it('supports Document Templates CRUD and lists 4 built-in presets', async () => {
    const { token } = await seedUserAndPaper('tpl@test.edu');

    const listRes = await request(app)
      .get('/api/v1/document-templates')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.builtInTemplates).toHaveLength(4);

    const createRes = await request(app)
      .post('/api/v1/document-templates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        templateName: 'DYC Custom Serif',
        templateType: 'custom_institution',
        headerConfiguration: { institutionName: 'DYC Engineering College', style: 'modern_banner' },
        isDefault: true,
      });
    expect(createRes.status).toBe(201);
    const tplId = createRes.body.data.template.id;

    const patchRes = await request(app)
      .patch(`/api/v1/document-templates/${tplId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ templateName: 'DYC Final Serif' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.template.templateName).toBe('DYC Final Serif');

    const delRes = await request(app)
      .delete(`/api/v1/document-templates/${tplId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
  });

  it('exports all 4 separate PDF/DOCX artifacts, tracks history, handles Cloudinary failure, and serves signed URLs', async () => {
    const { token, paperId } = await seedUserAndPaper('exp@test.edu');

    const qpPdf = await request(app)
      .post(`/api/v1/exports/question-paper/${paperId}/pdf`)
      .set('Authorization', `Bearer ${token}`)
      .send({ templateId: 'builtin_traditional_university' });
    expect(qpPdf.status).toBe(201);
    expect(qpPdf.body.data.export.signedDownloadUrl).toContain('signed.mock.cloudinary');

    const qpDocx = await request(app)
      .post(`/api/v1/exports/question-paper/${paperId}/docx`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(qpDocx.status).toBe(201);

    const akPdf = await request(app)
      .post(`/api/v1/exports/answer-key/${paperId}/pdf`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(akPdf.status).toBe(201);

    const akDocx = await request(app)
      .post(`/api/v1/exports/answer-key/${paperId}/docx`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(akDocx.status).toBe(201);

    // Failed Cloudinary upload should return 502 and log failed record
    mockCloudinaryShouldFail = true;
    const failedExp = await request(app)
      .post(`/api/v1/exports/question-paper/${paperId}/pdf`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(failedExp.status).toBe(502);

    const histRes = await request(app)
      .get(`/api/v1/exports/history/${paperId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.exports).toHaveLength(5);
    expect(histRes.body.data.exports.filter((e) => e.generationStatus === 'failed')).toHaveLength(1);
    expect(histRes.body.data.exports.filter((e) => e.generationStatus === 'completed')).toHaveLength(4);
  });

  it('handles full Editor workflow: edit marks recalc, outdated answer flag, marking scheme limit, versioning, diff, restore & approval revocation', async () => {
    const { token, paperId, questions, answers } = await seedUserAndPaper('edit@test.edu');

    // Approve initial paper (creates v1 + APPROVED Audit Record)
    const appRes = await request(app)
      .post(`/api/v1/question-papers/${paperId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ acknowledgeWarnings: true, comments: 'Initial signoff' });
    expect(appRes.status).toBe(200);
    expect(appRes.body.data.paper.generationStatus).toBe('faculty_approved');

    // Edit Q1 text & marks -> MUST revoke approval, create new revision, recalculate marks, and flag linked answer
    const q1 = questions[0];
    const editQRes = await request(app)
      .patch(`/api/v1/questions/${q1.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Updated: Define composite primary keys and foreign keys with examples.', marks: 4 });
    expect(editQRes.status).toBe(200);
    expect(editQRes.body.data.approvalRevoked).toBe(true);
    expect(editQRes.body.data.answerFlaggedForReview).toBe(true);
    // Changing Q1 marks from blueprint (2 -> 4) properly triggers pattern mismatch validation_failed
    expect(editQRes.body.data.paper.generationStatus).toBe('validation_failed');
    expect(editQRes.body.data.validationReport.structuralErrors.some((e) => e.code === 'SLOT_MARKS_MISMATCH')).toBe(true);
    expect(editQRes.body.data.paper.answerableMarks).toBe(11); // 4 + 2 + 5 (Either/Or counted once)

    // Verify Answer 1 flagged for review and allocatedMarks synced to 4
    const ans1 = await Answer.findById(answers[0]._id);
    expect(ans1.needsRegeneration).toBe(true);
    expect(ans1.allocatedMarks).toBe(4);

    // Reject marking scheme exceeding allocated marks
    const badScheme = await request(app)
      .patch(`/api/v1/answers/${answers[0]._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ markingScheme: [{ criterion: 'Too high', marks: 9 }] });
    expect(badScheme.status).toBe(400);

    // List versions & compare v1 -> v2
    const versRes = await request(app)
      .get(`/api/v1/question-papers/${paperId}/versions`)
      .set('Authorization', `Bearer ${token}`);
    expect(versRes.status).toBe(200);
    expect(versRes.body.data.versions.length).toBeGreaterThanOrEqual(2);
    const vLatest = versRes.body.data.versions[0];
    const vOld = versRes.body.data.versions[versRes.body.data.versions.length - 1];

    const diffRes = await request(app)
      .get(`/api/v1/question-papers/${paperId}/versions/compare`)
      .query({ from: vOld.id, to: vLatest.id })
      .set('Authorization', `Bearer ${token}`);
    expect(diffRes.status).toBe(200);
    expect(diffRes.body.data.diff.summary.modifiedQuestions).toBeGreaterThanOrEqual(1);

    // Non-destructive restore creates a brand-new revision rather than overwriting history
    const restoreRes = await request(app)
      .post(`/api/v1/question-papers/${paperId}/versions/${vOld.id}/restore`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Revert Q1 marks change' });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.paper.generationStatus).toBe('needs_review');
    expect(restoreRes.body.data.paper.answerableMarks).toBe(9);
    expect(restoreRes.body.data.restoredVersion.versionNumber).toBe(vLatest.versionNumber + 1);

    // Approval audit trail includes APPROVED and REVOKED records
    const auditRes = await request(app)
      .get(`/api/v1/question-papers/${paperId}/approvals`)
      .set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(200);
    const statuses = auditRes.body.data.approvals.map((a) => a.approvalStatus);
    expect(statuses).toContain('APPROVED');
    expect(statuses).toContain('REVOKED');
  });

  it('preserves faculty edits during bulk regeneration unless forceReplaceFacultyEdits is true', async () => {
    const { token, paperId, questions } = await seedUserAndPaper('regen@test.edu');

    // Manually edit Q1 so facultyEdited = true
    await request(app)
      .patch(`/api/v1/questions/${questions[0].id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Faculty custom handcrafted question text.' });

    // Bulk regenerate PART A without force -> skips Q1, regenerates Q2
    const safeBulk = await request(app)
      .post('/api/v1/questions/bulk-regenerate')
      .set('Authorization', `Bearer ${token}`)
      .send({ paperId, sectionId: 'part_a', forceReplaceFacultyEdits: false });
    expect(safeBulk.status).toBe(200);
    expect(safeBulk.body.data.regeneratedCount).toBe(1);
    expect(safeBulk.body.data.skippedFacultyEdited).toHaveLength(1);

    const q1After = await Question.findById(questions[0]._id);
    expect(q1After.text).toBe('Faculty custom handcrafted question text.');

    // Bulk regenerate WITH force -> overwrites Q1
    const forcedBulk = await request(app)
      .post('/api/v1/questions/bulk-regenerate')
      .set('Authorization', `Bearer ${token}`)
      .send({ paperId, questionIds: [String(questions[0]._id)], forceReplaceFacultyEdits: true });
    expect(forcedBulk.status).toBe(200);
    expect(forcedBulk.body.data.regeneratedCount).toBe(1);
  });

  it('supports search, duplicate, archive/unarchive and enforces strict cross-user ownership isolation', async () => {
    const owner = await seedUserAndPaper('owner@test.edu');
    const intruder = await seedUserAndPaper('intruder@test.edu');

    // Duplicate & Archive
    const dupRes = await request(app)
      .post(`/api/v1/question-papers/${owner.paperId}/duplicate`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(dupRes.status).toBe(201);
    const copyId = dupRes.body.data.paper.id;

    const archRes = await request(app)
      .patch(`/api/v1/question-papers/${copyId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isArchived: true });
    expect(archRes.status).toBe(200);

    const defaultList = await request(app)
      .get('/api/v1/question-papers')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(defaultList.body.data.papers.map((p) => p.id)).not.toContain(copyId);

    const withArch = await request(app)
      .get('/api/v1/question-papers')
      .query({ includeArchived: 'true' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(withArch.body.data.papers.map((p) => p.id)).toContain(copyId);

    // Cross-user isolation
    expect((await request(app).get(`/api/v1/question-papers/${owner.paperId}`).set('Authorization', `Bearer ${intruder.token}`)).status).toBe(404);
    expect((await request(app).post(`/api/v1/exports/answer-key/${owner.paperId}/pdf`).set('Authorization', `Bearer ${intruder.token}`).send({})).status).toBe(404);
    expect((await request(app).patch(`/api/v1/questions/${owner.questions[0].id}`).set('Authorization', `Bearer ${intruder.token}`).send({ text: 'Hacked question text here' })).status).toBe(404);
    expect((await request(app).get(`/api/v1/question-papers/${owner.paperId}/versions`).set('Authorization', `Bearer ${intruder.token}`)).status).toBe(404);
  });

  it('never leaks answers through student-facing GET /api/v1/question-papers/:id', async () => {
    const { token, paperId } = await seedUserAndPaper('isolation@test.edu');
    const res = await request(app)
      .get(`/api/v1/question-papers/${paperId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('Expected answer for Q');
    expect(serialized).not.toContain('correctAnswer');
    expect(serialized).not.toContain('answerKey');
  });
});
