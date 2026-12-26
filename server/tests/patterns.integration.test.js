import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { DocumentModel } from '../src/models/Document.model.js';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';

const app = createApp();

async function setupUserAndSubject(email, code = 'CS301', name = 'DBMS') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Prof. Pattern Tester',
    email,
    password: 'Password123',
    department: 'CSE',
  });
  const token = reg.body.data.token;

  const subj = await request(app)
    .post('/api/v1/subjects')
    .set('Authorization', `Bearer ${token}`)
    .send({ name, code, department: 'CSE', semester: 'Sem 5' });

  return { token, userId: reg.body.data.user.id, subjectId: subj.body.data.subject.id };
}

function buildValidPatternPayload(subjectId, overrides = {}) {
  return {
    subjectId,
    patternName: 'DBMS End Sem 75',
    examinationTitle: 'END SEMESTER EXAMINATION',
    durationMinutes: 180,
    maximumMarks: 75,
    sections: [
      {
        sectionId: 'part_a',
        sectionName: 'PART A',
        displayOrder: 0,
        questionTypes: ['mcq', 'short_answer'],
        questionSlots: 10,
        requiredAnswers: 10,
        selectionRule: 'answer_all',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 2 },
      },
      {
        sectionId: 'part_b',
        sectionName: 'PART B',
        displayOrder: 1,
        questionTypes: ['descriptive'],
        questionSlots: 10,
        requiredAnswers: 5,
        selectionRule: 'either_or',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 5 },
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
        displayOrder: 2,
        questionTypes: ['essay'],
        questionSlots: 6,
        requiredAnswers: 3,
        selectionRule: 'either_or',
        marksConfiguration: { mode: 'uniform', marksPerQuestion: 10 },
        choiceGroups: Array.from({ length: 3 }, (_, i) => ({
          groupId: `c_${i + 1}`,
          label: `Q${16 + i}`,
          alternativeCount: 2,
          requiredInGroup: 1,
          marksPerAnswer: 10,
        })),
      },
    ],
    difficultyDistribution: {
      mode: 'percentage',
      entries: [
        { level: 'easy', value: 30 },
        { level: 'medium', value: 50 },
        { level: 'hard', value: 20 },
      ],
    },
    ...overrides,
  };
}

describe('Examination Patterns API Integration (Phase 3)', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('validates, creates, activates, updates, reorders sections, and updates dashboard', async () => {
    const { token, subjectId } = await setupUserAndSubject('pat1@uni.edu');
    const payload = buildValidPatternPayload(subjectId);

    const dryRun = await request(app)
      .post('/api/v1/patterns/validate')
      .set('Authorization', `Bearer ${token}`)
      .send(payload);
    expect(dryRun.status).toBe(200);
    expect(dryRun.body.data.isValid).toBe(true);
    expect(dryRun.body.data.calculatedSummary.totalMarks).toBe(75);

    const created = await request(app)
      .post('/api/v1/patterns')
      .set('Authorization', `Bearer ${token}`)
      .send(payload);
    expect(created.status).toBe(201);
    const patId = created.body.data.pattern.id;
    expect(created.body.data.pattern.validationStatus).toBe('valid');
    expect(created.body.data.pattern.calculatedTotalMarks).toBe(75);

    const activated = await request(app)
      .post(`/api/v1/patterns/${patId}/activate`)
      .set('Authorization', `Bearer ${token}`);
    expect(activated.status).toBe(200);
    expect(activated.body.data.pattern.isActive).toBe(true);

    // Reorder sections
    const reordered = [...payload.sections].reverse().map((s, i) => ({ ...s, displayOrder: i }));
    const updated = await request(app)
      .patch(`/api/v1/patterns/${patId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ sections: reordered });
    expect(updated.status).toBe(200);
    expect(updated.body.data.pattern.sections[0].sectionName).toBe('PART C');

    // Editing to invalid maximumMarks must automatically deactivate & mark invalid
    const invalidated = await request(app)
      .patch(`/api/v1/patterns/${patId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ maximumMarks: 100 });
    expect(invalidated.status).toBe(200);
    expect(invalidated.body.data.pattern.validationStatus).toBe('invalid');
    expect(invalidated.body.data.pattern.isActive).toBe(false);

    // Reactivating invalid pattern must be strictly rejected
    const activateFail = await request(app)
      .post(`/api/v1/patterns/${patId}/activate`)
      .set('Authorization', `Bearer ${token}`);
    expect(activateFail.status).toBe(400);

    // Dashboard shows live pattern
    const dash = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(dash.body.data.moduleAvailability.patterns).toBe(true);
    expect(dash.body.data.recentPatterns).toHaveLength(1);
  });

  it('saves templates, lists /templates, duplicates across subjects, and revalidates syllabus units', async () => {
    const { token, userId, subjectId } = await setupUserAndSubject('tpl@uni.edu', 'CS301', 'DBMS');
    const secondSubj = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Operating Systems', code: 'CS401', department: 'CSE', semester: 'Sem 6' });
    const osSubjectId = secondSubj.body.data.subject.id;

    // Seed active syllabus for OS with only Unit A / Unit B (different labels from Unit I / II)
    await DocumentModel.create({
      ownerId: userId,
      subjectId: osSubjectId,
      title: 'OS Syllabus',
      documentType: 'syllabus',
      originalFilename: 'os.pdf',
      extension: 'pdf',
      mimeType: 'application/pdf',
      fileSize: 1234,
      cloudinaryPublicId: 'mock/os-syl.pdf',
      processingStatus: 'COMPLETED',
      extractionStatus: 'COMPLETED',
      isActive: true,
      extractedUnits: [
        { unitNumber: 1, unitLabel: 'Module 1', title: 'Processes', topics: [] },
      ],
    });

    const created = await request(app)
      .post('/api/v1/patterns')
      .set('Authorization', `Bearer ${token}`)
      .send(
        buildValidPatternPayload(subjectId, {
          unitDistribution: {
            mode: 'marks',
            entries: [
              { unitLabel: 'Unit I', value: 40 },
              { unitLabel: 'Unit II', value: 35 },
            ],
          },
        })
      );
    const patId = created.body.data.pattern.id;

    const tpl = await request(app)
      .post(`/api/v1/patterns/${patId}/save-template`)
      .set('Authorization', `Bearer ${token}`)
      .send({ patternName: 'University 75M Template' });
    expect(tpl.status).toBe(201);
    expect(tpl.body.data.template.isTemplate).toBe(true);
    const tplId = tpl.body.data.template.id;

    const tplList = await request(app)
      .get('/api/v1/patterns/templates')
      .set('Authorization', `Bearer ${token}`);
    expect(tplList.status).toBe(200);
    expect(tplList.body.data.templates).toHaveLength(1);

    // Reuse template on OS subject -> backend revalidates and warns about unmatched Unit I / Unit II
    const reused = await request(app)
      .post(`/api/v1/patterns/${tplId}/duplicate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId: osSubjectId, patternName: 'OS Model Exam', isTemplate: false });
    expect(reused.status).toBe(201);
    expect(reused.body.data.pattern.sourceTemplateId).toBe(tplId);
    expect(
      reused.body.data.pattern.validationResults.warnings.some(
        (w) => w.code === 'UNIT_NOT_IN_SYLLABUS'
      )
    ).toBe(true);
  });

  it('enforces ownership protection and blocks inaccessible subject IDs', async () => {
    const userA = await setupUserAndSubject('pA@uni.edu', 'CS301', 'DBMS');
    const userB = await setupUserAndSubject('pB@uni.edu', 'CS302', 'CN');

    // User B cannot create a pattern tied to User A's subject
    const crossSubj = await request(app)
      .post('/api/v1/patterns')
      .set('Authorization', `Bearer ${userB.token}`)
      .send(buildValidPatternPayload(userA.subjectId));
    expect(crossSubj.status).toBe(404);

    const created = await request(app)
      .post('/api/v1/patterns')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(buildValidPatternPayload(userA.subjectId));
    const patId = created.body.data.pattern.id;

    expect((await request(app).get(`/api/v1/patterns/${patId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).patch(`/api/v1/patterns/${patId}`).set('Authorization', `Bearer ${userB.token}`).send({ patternName: 'X' })).status).toBe(404);
    expect((await request(app).post(`/api/v1/patterns/${patId}/activate`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).post(`/api/v1/patterns/${patId}/duplicate`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).delete(`/api/v1/patterns/${patId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);

    // Owner delete succeeds
    const deleted = await request(app)
      .delete(`/api/v1/patterns/${patId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(deleted.status).toBe(200);
  });
});
