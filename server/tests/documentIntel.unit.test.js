import { describe, it, expect } from 'vitest';
import { validateUploadedFile } from '../src/services/storage/fileValidation.service.js';
import { buildDocumentFolder, sanitizeBaseName } from '../src/services/storage/cloudinary.service.js';
import { extractPdf } from '../src/services/document-intel/pdfExtractor.service.js';
import { extractDocx } from '../src/services/document-intel/docxExtractor.service.js';
import { extractPptx } from '../src/services/document-intel/pptxExtractor.service.js';
import { organizeDocumentContent } from '../src/services/document-intel/contentOrganizer.service.js';
import { buildContentChunks } from '../src/services/document-intel/contentChunker.service.js';
import {
  createNativePdfBuffer,
  createScannedLikePdfBuffer,
  createMixedPdfBuffer,
  createDocxBuffer,
  createPptxBuffer,
  createCorruptedPdfBuffer,
} from './helpers/fixtures.js';

describe('File Validation Service', () => {
  const maxBytes = 10 * 1024 * 1024;

  it('accepts valid PDF, DOCX, and PPTX signatures', async () => {
    const pdfBuf = await createNativePdfBuffer([['UNIT I - Basics of Computer Science and Algorithms']]);
    const docxBuf = await createDocxBuffer();
    const pptxBuf = await createPptxBuffer();

    const vPdf = await validateUploadedFile(
      { originalname: 'syllabus.pdf', mimetype: 'application/pdf', buffer: pdfBuf },
      { maxSizeBytes: maxBytes }
    );
    expect(vPdf.extension).toBe('pdf');
    expect(vPdf.checksumSha256).toHaveLength(64);

    const vDocx = await validateUploadedFile(
      {
        originalname: 'notes.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: docxBuf,
      },
      { maxSizeBytes: maxBytes }
    );
    expect(vDocx.extension).toBe('docx');

    const vPptx = await validateUploadedFile(
      {
        originalname: 'slides.pptx',
        mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        buffer: pptxBuf,
      },
      { maxSizeBytes: maxBytes }
    );
    expect(vPptx.extension).toBe('pptx');
  });

  it('rejects empty, unsupported, oversized, and spoofed files', async () => {
    await expect(
      validateUploadedFile({ originalname: 'empty.pdf', mimetype: 'application/pdf', buffer: Buffer.alloc(0) }, { maxSizeBytes: maxBytes })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      validateUploadedFile({ originalname: 'malware.exe', mimetype: 'application/octet-stream', buffer: Buffer.from('MZ123') }, { maxSizeBytes: maxBytes })
    ).rejects.toMatchObject({ statusCode: 400, code: 'UNSUPPORTED_FILE' });

    const docxBuf = await createDocxBuffer();
    // Renamed DOCX disguised as PPTX must fail OOXML check
    await expect(
      validateUploadedFile(
        {
          originalname: 'fake.pptx',
          mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          buffer: docxBuf,
        },
        { maxSizeBytes: maxBytes }
      )
    ).rejects.toMatchObject({ statusCode: 400, code: 'UNSUPPORTED_FILE' });

    await expect(
      validateUploadedFile(
        { originalname: 'huge.docx', mimetype: 'application/octet-stream', buffer: docxBuf },
        { maxSizeBytes: 10 }
      )
    ).rejects.toMatchObject({ statusCode: 413, code: 'FILE_TOO_LARGE' });
  });

  it('builds predictable Cloudinary folders and sanitizes filenames', () => {
    expect(
      buildDocumentFolder({ ownerId: 'u1', subjectId: 's2', documentType: 'syllabus' })
    ).toBe('qp-generator/users/u1/subjects/s2/syllabus');

    expect(
      buildDocumentFolder({ ownerId: 'u1', subjectId: 's2', documentType: 'study_material' })
    ).toBe('qp-generator/users/u1/subjects/s2/materials');

    expect(sanitizeBaseName('My DBMS Notes (Final!!).pdf')).toBe('my-dbms-notes-final');
  });
});

describe('Document Extractors (PDF, DOCX, PPTX)', () => {
  it('extracts native multi-page PDF text and metadata', async () => {
    const buf = await createNativePdfBuffer(
      [
        ['UNIT I - DBMS Architecture', 'Three schema architecture, data independence, ER diagrams, and keys.'],
        ['UNIT II - Normalization', 'Functional dependencies, 1NF, 2NF, 3NF, and Boyce-Codd Normal Form.'],
      ],
      { title: 'DBMS Syllabus', author: 'Faculty Team' }
    );

    const res = await extractPdf(buf);
    expect(res.pageCount).toBe(2);
    expect(res.isScannedPdf).toBe(false);
    expect(res.pagesNeedingOcr).toEqual([]);
    expect(res.pages[0].text).toContain('UNIT I');
    expect(res.pages[1].text).toContain('Normalization');
    expect(res.metadata.title).toBe('DBMS Syllabus');
  });

  it('detects scanned-style PDFs without misclassifying them as empty', async () => {
    const scannedBuf = await createScannedLikePdfBuffer(2);
    const res = await extractPdf(scannedBuf, { minCharsPerPage: 30 });
    expect(res.pageCount).toBe(2);
    expect(res.isScannedPdf).toBe(true);
    expect(res.pagesNeedingOcr).toEqual([1, 2]);
  });

  it('detects mixed PDFs (native text on page 1, scanned page 2)', async () => {
    const mixedBuf = await createMixedPdfBuffer();
    const res = await extractPdf(mixedBuf, { minCharsPerPage: 30 });
    expect(res.pageCount).toBe(2);
    expect(res.isScannedPdf).toBe(false);
    expect(res.hasMixedPages).toBe(true);
    expect(res.pagesNeedingOcr).toEqual([2]);
  });

  it('classifies corrupted PDF buffers cleanly', async () => {
    await expect(extractPdf(createCorruptedPdfBuffer())).rejects.toMatchObject({
      code: 'PDF_CORRUPTED',
    });
  });

  it('extracts PDF author metadata alongside title', async () => {
    const buf = await createNativePdfBuffer(
      [['UNIT I - Data Structures', 'Arrays, linked lists, stacks, queues, trees, and graphs.']],
      { title: 'DSA Guide', author: 'Prof. Sharma' }
    );
    const res = await extractPdf(buf);
    expect(res.metadata.title).toBe('DSA Guide');
    expect(res.metadata.author).toBe('Prof. Sharma');
  });

  it('extracts DOCX headings, bullets, and tables in order', async () => {
    const buf = await createDocxBuffer();
    const res = await extractDocx(buf);
    expect(res.format).toBe('docx');
    const text = res.pages[0].text;
    expect(text).toContain('## UNIT I - Database Fundamentals');
    expect(text).toContain('## Entity Relationship Model');
    expect(text).toContain('Cardinality constraints');
    expect(text).toContain('| Normalization | 6 |');
  });

  it('extracts PPTX slide numbers, titles, bullets, and tables', async () => {
    const buf = await createPptxBuffer();
    const res = await extractPptx(buf);
    expect(res.slideCount).toBe(2);
    expect(res.pages[0].slideNumber).toBe(1);
    expect(res.pages[0].text).toContain('UNIT 1 - Computer Networks');
    expect(res.pages[0].text).toContain('OSI Reference Model');
    expect(res.pages[1].slideNumber).toBe(2);
    expect(res.pages[1].text).toContain('| TCP | Yes |');
  });
});

describe('Content Organizer & Chunker', () => {
  it('recognizes diverse syllabus heading styles and flags unassigned content', () => {
    const pages = [
      {
        pageNumber: 1,
        slideNumber: null,
        extractionMethod: 'native',
        text: [
          'General course overview without a unit heading.',
          'UNIT – I: Foundations',
          'Sets; Relations; Functions; Graph Theory basics.',
          'MODULE 2 - Linear Algebra',
          '- Vector spaces and eigenvalues',
          'CHAPTER 3: Probability',
          'PART IV - Statistics',
        ].join('\n'),
      },
    ];

    const organized = organizeDocumentContent(pages);
    const labels = organized.units.map((u) => u.unitLabel);
    expect(labels).toContain('Unassigned');
    expect(labels).toContain('Unit I');
    expect(labels).toContain('Module 2');
    expect(labels).toContain('Chapter 3');
    expect(labels).toContain('Part IV');
    expect(organized.needsReview).toBe(true); // Because Unassigned exists
    expect(organized.hasIdentifiedUnits).toBe(true);
    const unit1 = organized.units.find((u) => u.unitLabel === 'Unit I');
    expect(unit1.topics.length).toBeGreaterThanOrEqual(3);
  });

  it('chunks long content preserving unit, page, overlap, and OCR metadata', () => {
    const longSentence =
      'Normalization reduces data redundancy and improves relational database integrity across tables. ';
    const sections = [
      {
        unit: 'Unit II',
        uncertainUnit: false,
        topic: 'Normalization',
        subtopic: '',
        heading: 'Unit II: Normalization',
        content: longSentence.repeat(20),
        pageNumber: 4,
        slideNumber: null,
        extractionMethod: 'ocr',
        ocrConfidence: 88.5,
      },
    ];

    const chunks = buildContentChunks({
      sections,
      ownerId: 'owner1',
      subjectId: 'subj1',
      documentId: 'doc1',
      documentType: 'study_material',
      maxChars: 500,
      overlapChars: 80,
    });

    expect(chunks.length).toBeGreaterThan(2);
    chunks.forEach((chunk, i) => {
      expect(chunk.chunkIndex).toBe(i);
      expect(chunk.unit).toBe('Unit II');
      expect(chunk.pageNumber).toBe(4);
      expect(chunk.extractionMethod).toBe('ocr');
      expect(chunk.ocrConfidence).toBe(88.5);
      expect(chunk.embeddingStatus).toBe('pending');
      expect(chunk.content.length).toBeLessThanOrEqual(520);
    });
  });
});
