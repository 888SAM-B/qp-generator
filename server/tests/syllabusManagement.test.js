import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js';
import { createNativePdfBuffer, createDocxBuffer } from './helpers/fixtures.js';

const storedBuffers = new Map();

vi.mock('../src/services/storage/cloudinary.service.js', () => ({
  isCloudinaryConfigured: () => true,
  buildDocumentFolder: ({ ownerId, subjectId }) => `mock/${ownerId}/${subjectId}/syllabus`,
  sanitizeBaseName: (name) => name.replace(/\.[^.]+$/, '').toLowerCase(),
  uploadDocumentBuffer: vi.fn(async ({ buffer, extension }) => {
    const publicId = `mock/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${extension}`;
    storedBuffers.set(publicId, buffer);
    return {
      publicId,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: extension,
      folder: 'mock/syllabus',
      bytes: buffer.length,
      version: 1,
      secureAccessRef: `https://res.cloudinary.com/mock/${publicId}`,
    };
  }),
  downloadDocumentBuffer: vi.fn(async ({ publicId }) => storedBuffers.get(publicId)),
  generateSignedDownloadUrl: vi.fn(({ publicId }) => `https://signed.mock/${publicId}`),
  deleteCloudinaryResource: vi.fn(async ({ publicId }) => {
    storedBuffers.delete(publicId);
    return { result: 'ok' };
  }),
  safeCleanupResource: vi.fn(async ({ publicId }) => {
    storedBuffers.delete(publicId);
  }),
}));

import { createApp } from '../src/app.js';
import { ContentChunk } from '../src/models/ContentChunk.model.js';
import { waitForQueueIdle } from '../src/services/document-intel/processingQueue.service.js';
import { processDocumentPipeline } from '../src/services/document-intel/processingPipeline.service.js';
import { organizeDocumentContent } from '../src/services/document-intel/contentOrganizer.service.js';

const app = createApp();

async function createUserAndSubject(email) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Dr. Syllabus Faculty',
    email,
    password: 'Password123',
    department: 'CSE',
  });
  const token = reg.body.data.token;
  const subj = await request(app)
    .post('/api/v1/subjects')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Operating Systems',
      code: 'CS401',
      department: 'CSE',
      semester: 'Sem 6',
    });
  return { token, subjectId: subj.body.data.subject.id };
}

describe('Editable Syllabus Management & Manual Input', () => {
  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    storedBuffers.clear();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('parses real-world inline dash- & colon-delimited university syllabus format cleanly (Units I–V)', () => {
    const javaSyllabus = `Subject Code: 23UPCSC1C07  Credits: 04
ADVANCED JAVA PROGRAMMING
COURSE OBJECTIVES
• To gain knowledge of Object Oriented Programming Concept in Java
• To understand usages of String functions in Java
UNIT I
An Overview of Java: Object Oriented Programming- Data Types, Variables, and Arrays:
Primitive Types-Literals Variables - Type Conversion and Casting - Arrays-Operators: Control
Statements-Classes and Methods - Inheritance- Exception Handling.
UNIT II
String Handling: The String Constructors - String Length - Special String Operations - Character
Extraction - String Comparison - Searching Strings - Modifying a String - Input/Output: The I/O
Classes and Interfaces – File - Byte Streams - Character Streams.
UNIT III
Introducing GUI Programming with Swing– Introducing Swing - Swing Is Built on the AWT-
Two Key Swing Features - The MVC Connection - Components and Containers - The Swing
Packages - A Simple Swing Application - Exploring Swing.
UNIT IV
Java Beans: Introduction - Advantages of Beans – Introspection - The JavaBeans API - A Bean
Example. Servlets: Life Cycle Simple Servlet-Servlet API-Packages-Cookies session tracking.
UNIT V
Network Programming: Working with URLs- Working with Sockets - Remote Method
Invocation. Introduction to Database Management Systems - Tables, Rows, and Columns -
Introduction to the SQL SELECT Statement - Inserting Rows - Updating and Deleting Existing
Rows - Creating and Deleting Tables - Creating a New Database with JDBC - Scrollable Result
Sets.
TEXT BOOKS:
1. Herbert Schildt, "Java the Complete Reference", 10th edition, McGraw Hill Publishing Company Ltd, New Delhi, 2017.
45`;

    const organized = organizeDocumentContent([{ pageNumber: 1, text: javaSyllabus }]);
    expect(organized.units.map((u) => u.unitLabel)).toEqual([
      'Unit I',
      'Unit II',
      'Unit III',
      'Unit IV',
      'Unit V',
    ]);
    expect(organized.hasIdentifiedUnits).toBe(true);

    const [u1, u2, u3, u4, u5] = organized.units;
    expect(u1.topics.map((t) => t.title)).toEqual([
      'An Overview of Java',
      'Data Types, Variables, and Arrays',
      'Operators',
    ]);
    expect(u1.topics[1].subtopics).toEqual(
      expect.arrayContaining(['Primitive Types', 'Literals Variables', 'Type Conversion and Casting', 'Arrays'])
    );
    expect(u1.topics[2].subtopics).toEqual(
      expect.arrayContaining(['Control Statements', 'Classes and Methods', 'Inheritance', 'Exception Handling'])
    );

    expect(u2.topics.map((t) => t.title)).toEqual(['String Handling', 'Input/Output']);
    expect(u2.topics[0].subtopics).toEqual(
      expect.arrayContaining(['The String Constructors', 'String Comparison', 'Modifying a String'])
    );
    expect(u2.topics[1].subtopics).toEqual(
      expect.arrayContaining(['The I/O Classes and Interfaces', 'File', 'Byte Streams', 'Character Streams'])
    );

    expect(u3.topics[0].title).toBe('Introducing GUI Programming with Swing');
    expect(u3.topics[0].subtopics).toEqual(
      expect.arrayContaining(['Introducing Swing', 'The MVC Connection', 'Exploring Swing'])
    );

    expect(u4.topics.map((t) => t.title)).toEqual(['Java Beans', 'Servlets']);
    expect(u4.topics[0].subtopics).toEqual(
      expect.arrayContaining(['Introduction', 'Advantages of Beans', 'Introspection', 'A Bean Example'])
    );
    expect(u4.topics[1].subtopics).toEqual(
      expect.arrayContaining(['Servlet API', 'Packages', 'Cookies session tracking'])
    );

    expect(u5.topics.map((t) => t.title)).toEqual([
      'Network Programming',
      'Introduction to Database Management Systems',
    ]);
    expect(u5.topics[0].subtopics).toEqual(
      expect.arrayContaining(['Working with URLs', 'Working with Sockets', 'Remote Method Invocation'])
    );
    expect(u5.topics[1].subtopics).toEqual(
      expect.arrayContaining([
        'Tables, Rows, and Columns',
        'Introduction to the SQL SELECT Statement',
        'Creating a New Database with JDBC',
        'Scrollable Result Sets',
      ])
    );
    // Trailing textbook reference & page number must NOT leak into Unit V
    const u5AllText = JSON.stringify(u5.topics);
    expect(u5AllText).not.toContain('Herbert Schildt');
    expect(u5AllText).not.toContain('McGraw Hill');
  });

  it('parses diverse syllabus formats including next-line titles, descriptions, colon & nested subtopics', () => {
    const raw = [
      'UNIT I',
      'Process Management (9 hrs)',
      'Covers operating system abstractions, execution states, and scheduling strategies.',
      '- CPU Scheduling: FCFS, SJF, Round Robin, Priority',
      '- Synchronization (Mutex, Semaphores, Monitors)',
      '  - Peterson algorithm',
      '  - Bounded buffer problem',
      'Module Two - Memory Management',
      'Paging; Segmentation; Virtual Memory; Page Replacement',
      'CHAPTER 3: File Systems',
      'Directory Structure, Allocation Methods, Free Space Management',
    ].join('\n');

    const organized = organizeDocumentContent([{ pageNumber: 1, text: raw }]);
    expect(organized.units.map((u) => u.unitLabel)).toEqual(['Unit I', 'Module 2', 'Chapter 3']);
    expect(organized.units[0].title).toBe('Process Management');
    expect(organized.units[0].description).toContain('operating system abstractions');
    expect(organized.units[0].topics[0].title).toBe('CPU Scheduling');
    expect(organized.units[0].topics[0].subtopics).toEqual(['FCFS', 'SJF', 'Round Robin', 'Priority']);
    expect(organized.units[0].topics[1].subtopics).toEqual(
      expect.arrayContaining(['Mutex', 'Semaphores', 'Peterson algorithm'])
    );
    expect(organized.units[1].topics.map((t) => t.title)).toEqual(
      expect.arrayContaining(['Paging', 'Segmentation', 'Virtual Memory'])
    );
    expect(organized.units[2].topics.map((t) => t.title)).toEqual(
      expect.arrayContaining(['Directory Structure', 'Allocation Methods'])
    );
  });

  it('supports PDF and DOCX syllabus uploads landing in NEEDS_REVIEW', async () => {
    const { token, subjectId } = await createUserAndSubject('up@uni.edu');
    const pdfBuf = await createNativePdfBuffer([
      ['UNIT I - Kernel Basics', 'Processes, threads, system calls, and interrupts.'],
    ]);
    const pdfUpload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .attach('file', pdfBuf, { filename: 'os.pdf', contentType: 'application/pdf' });

    const docxBuf = await createDocxBuffer();
    const docxUpload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .field('setActive', 'false')
      .attach('file', docxBuf, {
        filename: 'db.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

    await waitForQueueIdle();

    const pdfTopics = await request(app)
      .get(`/api/v1/documents/${pdfUpload.body.data.document.id}/topics`)
      .set('Authorization', `Bearer ${token}`);
    expect(pdfTopics.body.data.syllabusStatus).toBe('NEEDS_REVIEW');
    expect(pdfTopics.body.data.sourceOfTruth).toBe('extracted');
    expect(pdfTopics.body.data.extractedUnits.length).toBeGreaterThanOrEqual(1);

    const docxTopics = await request(app)
      .get(`/api/v1/documents/${docxUpload.body.data.document.id}/topics`)
      .set('Authorization', `Bearer ${token}`);
    expect(docxTopics.body.data.syllabusStatus).toBe('NEEDS_REVIEW');
    expect(docxTopics.body.data.extractedUnits[0].topics.length).toBeGreaterThanOrEqual(1);
  });

  it('creates pasted syllabus, preserves raw text & extracted data, saves edits, reorders, approves, and protects from re-extraction', async () => {
    const { token, subjectId } = await createUserAndSubject('paste@uni.edu');
    const rawText = [
      'UNIT I - Processes',
      'Process states, PCB, and context switching.',
      '- Scheduling: FCFS, SJF, RR',
      'UNIT II - Deadlocks',
      'Necessary conditions, Banker algorithm, recovery.',
    ].join('\n');

    const created = await request(app)
      .post('/api/v1/documents/syllabus/paste')
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId, title: 'OS Pasted Syllabus', rawText });
    expect(created.status).toBe(201);
    const docId = created.body.data.document.id;
    expect(created.body.data.document.sourceType).toBe('paste');
    expect(created.body.data.document.syllabusStatus).toBe('NEEDS_REVIEW');

    // Faculty edits: rename, reorder units, add a new unit & topic, delete old subtopic
    const editedUnits = [
      {
        unitNumber: 1,
        unitLabel: 'Unit II (Revised)',
        title: 'Deadlocks & Recovery',
        description: 'Faculty-updated description',
        topics: [
          { title: 'Banker Algorithm', subtopics: ['Safety check', 'Resource request'] },
        ],
      },
      {
        unitNumber: 2,
        unitLabel: 'Unit I (Revised)',
        title: 'Processes & Threads',
        description: '',
        topics: [{ title: 'CPU Scheduling', subtopics: ['FCFS', 'SJF'] }],
      },
      {
        unitNumber: 3,
        unitLabel: 'Unit III (Added)',
        title: 'Memory Management',
        description: 'Added by faculty during review',
        topics: [{ title: 'Virtual Memory', subtopics: ['Demand Paging'] }],
      },
    ];

    const saved = await request(app)
      .patch(`/api/v1/documents/${docId}/syllabus`)
      .set('Authorization', `Bearer ${token}`)
      .send({ units: editedUnits, approve: true });
    expect(saved.status).toBe(200);
    expect(saved.body.data.syllabusStatus).toBe('APPROVED');
    expect(saved.body.data.sourceOfTruth).toBe('approved');
    expect(saved.body.data.approvedAt).toBeTruthy();
    expect(saved.body.data.hasFacultyEdits).toBe(true);
    expect(saved.body.data.rawInputText).toBe(rawText);
    // Raw extracted units remain completely untouched!
    expect(saved.body.data.extractedUnits.map((u) => u.unitLabel)).toEqual(['Unit I', 'Unit II']);
    // Approved units hold faculty corrections in the new order
    expect(saved.body.data.approvedUnits.map((u) => u.unitLabel)).toEqual([
      'Unit II (Revised)',
      'Unit I (Revised)',
      'Unit III (Added)',
    ]);

    // Phase 3 Pattern Builder reads APPROVED syllabus as source of truth
    const validateRes = await request(app)
      .post('/api/v1/patterns/validate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        subjectId,
        patternName: 'OS Exam',
        examinationTitle: 'END SEM',
        durationMinutes: 180,
        maximumMarks: 30,
        sections: [
          {
            sectionId: 's1',
            sectionName: 'PART A',
            questionTypes: ['short_answer'],
            questionSlots: 3,
            requiredAnswers: 3,
            selectionRule: 'answer_all',
            marksConfiguration: { mode: 'uniform', marksPerQuestion: 10 },
          },
        ],
        unitDistribution: {
          mode: 'marks',
          entries: [
            { unitLabel: 'Unit II (Revised)', value: 10 },
            { unitLabel: 'Unit I (Revised)', value: 10 },
            { unitLabel: 'Unit III (Added)', value: 10 },
          ],
        },
      });
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.data.isValid).toBe(true);
    expect(validateRes.body.data.syllabusContext.sourceOfTruth).toBe('approved');
    expect(validateRes.body.data.syllabusContext.syllabusStatus).toBe('APPROVED');
    expect(
      validateRes.body.data.warnings.some((w) => w.code === 'UNIT_NOT_IN_SYLLABUS')
    ).toBe(false);

    // Re-extraction WITHOUT explicit confirmation MUST be blocked (409)
    const blockedReprocess = await request(app)
      .post(`/api/v1/documents/${docId}/reprocess`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(blockedReprocess.status).toBe(409);
    expect(blockedReprocess.body.error.code).toBe('APPROVED_SYLLABUS_PROTECTED');

    // Explicit overwrite clears approved data & returns to NEEDS_REVIEW
    const forced = await request(app)
      .post(`/api/v1/documents/${docId}/reprocess`)
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmOverwriteApproved: true });
    expect(forced.status).toBe(200);

    const afterForce = await request(app)
      .get(`/api/v1/documents/${docId}/topics`)
      .set('Authorization', `Bearer ${token}`);
    expect(afterForce.body.data.syllabusStatus).toBe('NEEDS_REVIEW');
    expect(afterForce.body.data.approvedUnits).toHaveLength(0);
    expect(afterForce.body.data.hasFacultyEdits).toBe(false);
  });

  it('preserves faculty-approved syllabus when pipeline re-runs without forceOverwriteApproved', async () => {
    const { token, subjectId } = await createUserAndSubject('pipe@uni.edu');
    const pdfBuf = await createNativePdfBuffer([
      ['UNIT I - Initial Extraction', 'Original extracted PDF text for testing protection.'],
    ]);

    const upload = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('subjectId', subjectId)
      .field('documentType', 'syllabus')
      .attach('file', pdfBuf, { filename: 'protected.pdf', contentType: 'application/pdf' });
    const docId = upload.body.data.document.id;
    await waitForQueueIdle();

    await request(app)
      .patch(`/api/v1/documents/${docId}/syllabus`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        approve: true,
        units: [
          {
            unitNumber: 1,
            unitLabel: 'Unit 1 - Approved',
            title: 'Faculty Approved Title',
            topics: [{ title: 'Verified Topic', subtopics: [] }],
          },
        ],
      });

    // Run pipeline directly without forceOverwriteApproved
    await processDocumentPipeline(docId, { buffer: pdfBuf, forceOverwriteApproved: false });

    const topics = await request(app)
      .get(`/api/v1/documents/${docId}/topics`)
      .set('Authorization', `Bearer ${token}`);
    expect(topics.body.data.syllabusStatus).toBe('APPROVED');
    expect(topics.body.data.approvedUnits[0].unitLabel).toBe('Unit 1 - Approved');
    expect(topics.body.data.extractedUnits[0].unitLabel).toBe('Unit I');
    expect(topics.body.data.warnings.some((w) => w.includes('preserved'))).toBe(true);
  });

  it('creates manual syllabus, builds chunks, approves, and blocks cross-user access', async () => {
    const owner = await createUserAndSubject('manA@uni.edu');
    const other = await createUserAndSubject('manB@uni.edu');

    const manual = await request(app)
      .post('/api/v1/documents/syllabus/manual')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        subjectId: owner.subjectId,
        title: 'OS Manual Syllabus',
        approveImmediately: true,
        units: [
          {
            unitNumber: 1,
            unitLabel: 'Unit 1',
            title: 'Introduction',
            description: 'OS roles and structures',
            topics: [{ title: 'Kernel Architecture', subtopics: ['Monolithic', 'Microkernel'] }],
          },
        ],
      });

    expect(manual.status).toBe(201);
    const docId = manual.body.data.document.id;
    expect(manual.body.data.document.sourceType).toBe('manual');
    expect(manual.body.data.document.syllabusStatus).toBe('APPROVED');
    expect(await ContentChunk.countDocuments({ documentId: docId })).toBe(1);

    // Other user cannot edit or approve
    expect(
      (
        await request(app)
          .patch(`/api/v1/documents/${docId}/syllabus`)
          .set('Authorization', `Bearer ${other.token}`)
          .send({ units: [{ unitLabel: 'Hacked', topics: [] }] })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/documents/${docId}/syllabus/approve`)
          .set('Authorization', `Bearer ${other.token}`)
      ).status
    ).toBe(404);

    // Manual syllabus delete works even with no Cloudinary asset
    const deleted = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);
    expect(await ContentChunk.countDocuments({ documentId: docId })).toBe(0);
  });
});
