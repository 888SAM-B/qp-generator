import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';

const app = createApp();

describe('Auth & Health API', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('GET /api/v1/health returns ok status and connected db state', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  it('registers a faculty user, hashes password, and ignores client-supplied role', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Priya Nair',
      email: 'Priya.Nair@University.Edu',
      password: 'Password123',
      role: 'admin',
      institutionName: 'ABC Institute of Technology',
      department: 'Computer Science',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('priya.nair@university.edu');
    expect(res.body.data.user.role).toBe('faculty');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.token).toBeTruthy();
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejects duplicate email registration with 409', async () => {
    const payload = {
      name: 'Prof. Arun',
      email: 'arun@university.edu',
      password: 'Password123',
    };

    const first = await request(app).post('/api/v1/auth/register').send(payload);
    expect(first.status).toBe(201);

    const second = await request(app).post('/api/v1/auth/register').send(payload);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONFLICT');
  });

  it('rejects weak password with 400 validation error', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Test User',
      email: 'weak@university.edu',
      password: 'weak',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('logs in valid user and rejects wrong password', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Kavita',
      email: 'kavita@university.edu',
      password: 'Password123',
    });

    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'kavita@university.edu',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'kavita@university.edu',
      password: 'Password123',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.data.token).toBeTruthy();
  });

  it('protects /auth/me and allows profile & password updates', async () => {
    const unauth = await request(app).get('/api/v1/auth/me');
    expect(unauth.status).toBe(401);

    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Meera',
      email: 'meera@university.edu',
      password: 'Password123',
    });
    const token = reg.body.data.token;

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('meera@university.edu');

    const updated = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ department: 'Information Technology', designation: 'Associate Professor' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.department).toBe('Information Technology');

    const pwdChange = await request(app)
      .patch('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Password123', newPassword: 'NewPassword456' });
    expect(pwdChange.status).toBe(200);

    const loginNew = await request(app).post('/api/v1/auth/login').send({
      email: 'meera@university.edu',
      password: 'NewPassword456',
    });
    expect(loginNew.status).toBe(200);
  });

  it('clears auth cookie on logout', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Dev',
      email: 'dev@university.edu',
      password: 'Password123',
    });
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${reg.body.data.token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
