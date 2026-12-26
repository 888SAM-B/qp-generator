import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';

const app = createApp();

async function registerAndToken(email, name = 'Faculty User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'Password123',
    department: 'Computer Science',
  });
  return res.body.data.token;
}

describe('Subjects & Dashboard API', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('performs full CRUD on subjects and reflects count in dashboard summary', async () => {
    const token = await registerAndToken('faculty1@university.edu', 'Dr. One');

    const createRes = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Database Management Systems',
        code: 'cs301',
        department: 'Computer Science',
        semester: 'Sem 5',
        credits: 4,
        description: 'Relational databases, SQL, indexing, and transactions.',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.subject.code).toBe('CS301');
    const subjectId = createRes.body.data.subject.id;

    const listRes = await request(app)
      .get('/api/v1/subjects?search=database')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.subjects).toHaveLength(1);
    expect(listRes.body.meta.total).toBe(1);

    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.metrics.totalSubjects).toBe(1);
    expect(dashRes.body.data.metrics.totalDocuments).toBe(0);
    expect(dashRes.body.data.metrics.totalQuestionPapers).toBe(0);

    const updateRes = await request(app)
      .patch(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Advanced Database Systems', credits: 3 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.subject.name).toBe('Advanced Database Systems');
    expect(updateRes.body.data.subject.credits).toBe(3);

    const deleteRes = await request(app)
      .delete(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(200);

    const getDeleted = await request(app)
      .get(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getDeleted.status).toBe(404);
  });

  it('prevents cross-user access to subjects (ownership isolation)', async () => {
    const tokenA = await registerAndToken('a@university.edu', 'Faculty A');
    const tokenB = await registerAndToken('b@university.edu', 'Faculty B');

    const created = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Operating Systems',
        code: 'CS401',
        department: 'Computer Science',
        semester: 'Sem 6',
      });
    const subjectId = created.body.data.subject.id;

    const listB = await request(app)
      .get('/api/v1/subjects')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.body.data.subjects).toHaveLength(0);

    const getB = await request(app)
      .get(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(getB.status).toBe(404);

    const patchB = await request(app)
      .patch(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hijacked' });
    expect(patchB.status).toBe(404);

    const deleteB = await request(app)
      .delete(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(deleteB.status).toBe(404);
  });

  it('enforces unique subject code + semester per owner while allowing across different owners', async () => {
    const tokenA = await registerAndToken('owner1@university.edu');
    const tokenB = await registerAndToken('owner2@university.edu');

    const payload = {
      name: 'Computer Networks',
      code: 'CS305',
      department: 'Computer Science',
      semester: 'Sem 5',
    };

    expect(
      (await request(app).post('/api/v1/subjects').set('Authorization', `Bearer ${tokenA}`).send(payload)).status
    ).toBe(201);

    expect(
      (await request(app).post('/api/v1/subjects').set('Authorization', `Bearer ${tokenA}`).send(payload)).status
    ).toBe(409);

    expect(
      (await request(app).post('/api/v1/subjects').set('Authorization', `Bearer ${tokenB}`).send(payload)).status
    ).toBe(201);
  });

  it('rejects malformed subject ID with 400 validation error', async () => {
    const token = await registerAndToken('val@university.edu');
    const res = await request(app)
      .get('/api/v1/subjects/not-a-valid-id')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
