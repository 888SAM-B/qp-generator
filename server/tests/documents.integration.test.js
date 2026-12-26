import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';
import {
  createNativePdfBuffer,
  createScannedLikePdfBuffer,
  createMixedPdfBuffer,
  createDocxBuffer,
  createPptxBuffer,
  createCorruptedPdfBuffer,
} from './helpers/fixtures.js';

// Mock Cloudinary storage & OCR worker deterministically for integration tests
const storedBuffers = new Map();
let mockDeleteShouldFail = false;

vi.mock('../src/services/storage/cloudinary.service.js', () => ({
  isCloudinaryConfigured: () => true,
  buildDocumentFolder: ({ ownerId, subjectId, documentType }) =>
    `qp-generator/users/${ownerId}/subjects/${subjectId}/${documentType === 'syllabus' ? 'syllabus' : 'materials'}`,
  sanitizeBaseName: (name) => name.replace(/\.[^.]+$/, '').toLowerCase(),
  uploadDocumentBuffer: vi.fn(async ({ buffer, ownerId, subjectId, documentType, extension }) => {
    const publicId = `mock/${ownerId}/${subjectId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${extension}`;
    storedBuffers.set(publicId, buffer);
    return {
      publicId,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: extension,
      folder: `qp-generator/users/${ownerId}/subjects/${subjectId}/${documentType}`,
      bytes: buffer.length,
      version: 1,
      secureAccessRef: `https://res.cloudinary.com/demo/raw/authenticated/${publicId}`,
    };
  }),
  downloadDocumentBuffer: vi.fn(async ({ publicId }) => {
    const buf = storedBuffers.get(publicId);
    if (!buf) {
      throw new Error(`Mock asset missing: ${publicId}`);
    }
    return buf;
  }),
  generateSignedDownloadUrl: vi.fn(({ publicId }) => `https://signed.example.test/${publicId}?sig=abc`),
  deleteCloudinaryResource: vi.fn(async ({ publicId }) => {
    if (mockDeleteShouldFail) {
      const err = new Error('Simulated Cloudinary outage');
      err.statusCode = 502;
      throw err;
    }
    storedBuffers.delete(publicId);
    return { result: 'ok' };
  }),
  safeCleanupResource: vi.fn(async ({ publicId }) => {
    storedBuffers.delete(publicId);
  }),
}));

vi.mock('../src/services/document-intel/ocr.service.js', () => ({
  runOcrOnPages: vi.fn(async (pageImages) => ({
    results: pageImages.map((img) => ({
      pageNumber: img.pageNumber,
      text: `UNIT II - OCR Recovered Page ${img.pageNumber}\nVirtual memory paging, TLB caching, and page replacement algorithms.`,
      charCount: 95,
      confidence: 91.4,
      extractionMethod: 'ocr',
    })),
    failedPages: [],
    averageConfidence: 91.4,
  })),
}));

vi.mock('../src/services/document-intel/pdfExtractor.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    renderPdfPagesToPng: vi.fn(async (_buf, pageNumbers) =>
      pageNumbers.map((pageNumber) => ({
        pageNumber,
        imageBuffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      }))
    ),
  };
});

import { createApp } from '../src/app.js';
import { DocumentModel } from '../src/models/Document.model.js';
import { ContentChunk } from '../src/models/ContentChunk.model.js';
import { waitForQueueIdle } from '../src/services/document-intel/processingQueue.service.js';
import {
  deleteCloudinaryResource,
  safeCleanupResource,
} from '../src/services/storage/cloudinary.service.js';

const app = createApp();

async function createUserAndSubject(email) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Dr. Test Faculty',
    email,
    password: 'Password123',
    department: 'CSE',
  });
  const token = reg.body.data.token;

  const subj = await request(app)
    .post('/api/v1/subjects')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Database Systems',
      code: 'CS301',
      department: 'CSE',
      semester: 'Sem 5',
    });

  return { token, subjectId: subj.body.data.subject.id };
}

describe('Documents API Integration (Phase 2)', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    storedBuffers.clear();
    mockDeleteShouldFail = false;
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('uploads PDF, extracts units/topics/chunks asynchronously, and updates dashboard & subject stats', async () => {
    const { token, subjectId } = await createUserAndSubject('pdf@uni.edu');
    const pdfBuf = await createNativePdfBuffer([
      [
        'UNIT I - Relational Model',
        'Relational algebra, tuple relational calculus, keys, and integrity constraints.',
      ],
      [
        'UNIT II - Indexing and Hashing',
        'B+ trees, dense and sparse indexes, extendible hashing, and query optimization.',
      ],
    ]);

    const uploadRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .field('title', 'DBMS Official Syllabus')
      .attach('file', pdfBuf, { filename: 'dbms-syllabus.pdf', contentType: 'application/pdf' });

    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.data.document.id;
    expect(uploadRes.body.data.document.processingStatus).toBe('QUEUED');
    expect(uploadRes.body.data.document.signedDownloadUrl).toContain('https://signed.example.test/');

    await waitForQueueIdle();

    const statusRes = await request(app)
      .get(`/api/v1/documents/${docId}/status`)
      .set('Authorization', `Bearer ${token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status.processingStatus).toBe('COMPLETED');
    expect(statusRes.body.data.status.extractionMethod).toBe('native');
    expect(statusRes.body.data.status.pageCount).toBe(2);

    const topicsRes = await request(app)
      .get(`/api/v1/documents/${docId}/topics`)
      .set('Authorization', `Bearer ${token}`);
    expect(topicsRes.status).toBe(200);
    expect(topicsRes.body.data.units.map((u) => u.unitLabel)).toEqual(
      expect.arrayContaining(['Unit I', 'Unit II'])
    );

    const contentRes = await request(app)
      .get(`/api/v1/documents/${docId}/content?unit=Unit%20II`)
      .set('Authorization', `Bearer ${token}`);
    expect(contentRes.status).toBe(200);
    expect(contentRes.body.data.chunks.length).toBeGreaterThanOrEqual(1);
    expect(contentRes.body.data.chunks[0].pageNumber).toBe(2);

    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(dashRes.body.data.metrics.totalDocuments).toBe(1);
    expect(dashRes.body.data.moduleAvailability.documents).toBe(true);

    // Subject cannot be deleted while documents remain attached
    const deleteSubjBlocked = await request(app)
      .delete(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteSubjBlocked.status).toBe(409);
  });

  it('processes DOCX and PPTX uploads with format-specific metadata', async () => {
    const { token, subjectId } = await createUserAndSubject('office@uni.edu');
    const docxBuf = await createDocxBuffer();
    const pptxBuf = await createPptxBuffer();

    const docxUpload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', docxBuf, {
        filename: 'dbms-notes.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    expect(docxUpload.status).toBe(201);

    const pptxUpload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', pptxBuf, {
        filename: 'networks-slides.pptx',
        contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
    expect(pptxUpload.status).toBe(201);

    await waitForQueueIdle();

    const docxDetail = await request(app)
      .get(`/api/v1/documents/${docxUpload.body.data.document.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(docxDetail.body.data.document.processingStatus).toBe('COMPLETED');
    expect(docxDetail.body.data.document.extractionMeta.chunkCount).toBeGreaterThanOrEqual(1);

    const pptxContent = await request(app)
      .get(`/api/v1/documents/${pptxUpload.body.data.document.id}/content`)
      .set('Authorization', `Bearer ${token}`);
    expect(pptxContent.body.data.document.slideCount).toBe(2);
    expect(pptxContent.body.data.chunks.some((c) => c.slideNumber === 2)).toBe(true);
  });

  it('triggers OCR for scanned PDFs and marks hybrid extraction for mixed PDFs', async () => {
    const { token, subjectId } = await createUserAndSubject('ocr@uni.edu');

    const scannedBuf = await createScannedLikePdfBuffer(1);
    const scannedRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', scannedBuf, { filename: 'scanned.pdf', contentType: 'application/pdf' });

    const mixedBuf = await createMixedPdfBuffer();
    const mixedRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', mixedBuf, { filename: 'mixed.pdf', contentType: 'application/pdf' });

    await waitForQueueIdle();

    const scannedDetail = await request(app)
      .get(`/api/v1/documents/${scannedRes.body.data.document.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(scannedDetail.body.data.document.processingStatus).toBe('COMPLETED');
    expect(scannedDetail.body.data.document.extractionMethod).toBe('ocr');
    expect(scannedDetail.body.data.document.extractionMeta.ocrApplied).toBe(true);
    expect(scannedDetail.body.data.document.extractionMeta.ocrAverageConfidence).toBe(91.4);

    const mixedDetail = await request(app)
      .get(`/api/v1/documents/${mixedRes.body.data.document.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(mixedDetail.body.data.document.processingStatus).toBe('COMPLETED');
    expect(mixedDetail.body.data.document.extractionMethod).toBe('hybrid');
    expect(mixedDetail.body.data.document.extractionMeta.mixedNativeAndOcr).toBe(true);
  });

  it('enforces active syllabus safeguard and supports explicit replacement', async () => {
    const { token, subjectId } = await createUserAndSubject('syllabus@uni.edu');
    const pdfBuf = await createNativePdfBuffer([['UNIT I - Basics of Algorithms and Complexity Analysis']]);

    const first = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .attach('file', pdfBuf, { filename: 'syllabus-v1.pdf', contentType: 'application/pdf' });
    expect(first.status).toBe(201);
    const firstId = first.body.data.document.id;

    // Second active syllabus without confirmReplaceActive must be rejected
    const blocked = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .attach('file', pdfBuf, { filename: 'syllabus-v2.pdf', contentType: 'application/pdf' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('ACTIVE_SYLLABUS_EXISTS');

    // Explicit replacement deactivates v1 and activates v2
    const second = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .field('confirmReplaceActive', 'true')
      .attach('file', pdfBuf, { filename: 'syllabus-v2.pdf', contentType: 'application/pdf' });
    expect(second.status).toBe(201);

    await waitForQueueIdle();

    const v1After = await request(app)
      .get(`/api/v1/documents/${firstId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(v1After.body.data.document.isActive).toBe(false);
    expect(second.body.data.document.isActive).toBe(true);
  });

  it('handles corrupted PDFs cleanly with FAILED status', async () => {
    const { token, subjectId } = await createUserAndSubject('corrupt@uni.edu');
    const badBuf = createCorruptedPdfBuffer();

    const upload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', badBuf, { filename: 'broken.pdf', contentType: 'application/pdf' });
    expect(upload.status).toBe(201);

    await waitForQueueIdle();

    const status = await request(app)
      .get(`/api/v1/documents/${upload.body.data.document.id}/status`)
      .set('Authorization', `Bearer ${token}`);
    expect(status.body.data.status.processingStatus).toBe('FAILED');
    expect(status.body.data.status.processingError.code).toBe('PDF_CORRUPTED');
  });

  it('supports reprocessing, prevents duplicate processing, and cleans up on delete', async () => {
    const { token, subjectId } = await createUserAndSubject('ops@uni.edu');
    const pdfBuf = await createNativePdfBuffer([['UNIT I - Software Engineering Models and Agile Processes']]);

    const upload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', pdfBuf, { filename: 'se.pdf', contentType: 'application/pdf' });
    const docId = upload.body.data.document.id;

    // Duplicate reprocess while still queued must fail with 409
    const dupReprocess = await request(app)
      .post(`/api/v1/documents/${docId}/reprocess`)
      .set('Authorization', `Bearer ${token}`);
    expect(dupReprocess.status).toBe(409);
    expect(dupReprocess.body.error.code).toBe('PROCESSING_IN_PROGRESS');

    await waitForQueueIdle();

    // Valid reprocess after completion succeeds and increments attempts
    const reprocess = await request(app)
      .post(`/api/v1/documents/${docId}/reprocess`)
      .set('Authorization', `Bearer ${token}`);
    expect(reprocess.status).toBe(202);
    await waitForQueueIdle();

    const statusAfter = await request(app)
      .get(`/api/v1/documents/${docId}/status`)
      .set('Authorization', `Bearer ${token}`);
    expect(statusAfter.body.data.status.processingAttempts).toBe(2);
    expect(statusAfter.body.data.status.processingStatus).toBe('COMPLETED');

    // If Cloudinary deletion fails, DB record stays intact (no orphaned storage)
    mockDeleteShouldFail = true;
    const failedDelete = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(failedDelete.status).toBe(500);
    expect(await DocumentModel.findById(docId)).not.toBeNull();

    // Successful delete cleans up DB record, ContentChunks, and Cloudinary resource
    mockDeleteShouldFail = false;
    const delRes = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
    expect(deleteCloudinaryResource).toHaveBeenCalled();
    expect(await DocumentModel.findById(docId)).toBeNull();
    expect(await ContentChunk.countDocuments({ documentId: docId })).toBe(0);
  });

  it('prevents cross-user access to documents (ownership isolation)', async () => {
    const userA = await createUserAndSubject('ownA@uni.edu');
    const userB = await createUserAndSubject('ownB@uni.edu');
    const pdfBuf = await createNativePdfBuffer([['UNIT I - Private Confidential Course Content']]);

    const upload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('subjectId', userA.subjectId)
      .field('documentType', 'syllabus')
      .attach('file', pdfBuf, { filename: 'private.pdf', contentType: 'application/pdf' });
    const docId = upload.body.data.document.id;
    await waitForQueueIdle();

    expect((await request(app).get(`/api/v1/documents/${docId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/documents/${docId}/status`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/documents/${docId}/topics`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/documents/${docId}/content`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).post(`/api/v1/documents/${docId}/reprocess`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
    expect((await request(app).patch(`/api/v1/documents/${docId}`).set('Authorization', `Bearer ${userB.token}`).send({ title: 'Stolen' })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/documents/${docId}`).set('Authorization', `Bearer ${userB.token}`)).status).toBe(404);
  });

  it('cleans up Cloudinary asset if database creation fails during upload', async () => {
    const { token, subjectId } = await createUserAndSubject('cleanup@uni.edu');
    const pdfBuf = await createNativePdfBuffer([['UNIT I - Cleanup Verification Document Content']]);

    const spy = vi.spyOn(DocumentModel, 'create').mockRejectedValueOnce(new Error('Simulated DB crash'));

    const res = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'study_material')
      .attach('file', pdfBuf, { filename: 'cleanup.pdf', contentType: 'application/pdf' });

    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(safeCleanupResource).toHaveBeenCalledTimes(1);
    expect(storedBuffers.size).toBe(0);
  });
});
