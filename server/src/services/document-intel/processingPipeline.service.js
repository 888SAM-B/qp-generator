import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  PROCESSING_STATUS,
  EXTRACTION_STATUS,
  EXTRACTION_METHOD,
  ACTIVE_PROCESSING_STATUSES,
  SYLLABUS_STATUS,
} from '../../constants/roles.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ContentChunk } from '../../models/ContentChunk.model.js';
import { Subject } from '../../models/Subject.model.js';
import { downloadDocumentBuffer } from '../storage/cloudinary.service.js';
import { extractPdf, renderPdfPagesToPng } from './pdfExtractor.service.js';
import { extractDocx } from './docxExtractor.service.js';
import { extractPptx } from './pptxExtractor.service.js';
import { runOcrOnPages } from './ocr.service.js';
import { organizeDocumentContent } from './contentOrganizer.service.js';
import { buildContentChunks } from './contentChunker.service.js';

export async function syncSubjectDocumentStats(subjectId, ownerId) {
  if (!subjectId) return;
  const [total, syllabusCount, materialCount] = await Promise.all([
    DocumentModel.countDocuments({ subjectId, ownerId }),
    DocumentModel.countDocuments({ subjectId, ownerId, documentType: 'syllabus' }),
    DocumentModel.countDocuments({ subjectId, ownerId, documentType: 'study_material' }),
  ]);

  await Subject.findOneAndUpdate(
    { _id: subjectId, ownerId },
    {
      $set: {
        'stats.documentCount': total,
        'stats.syllabusCount': syllabusCount,
        'stats.materialCount': materialCount,
      },
    }
  );
}

async function transitionStatus(documentId, status, message, extraSet = {}) {
  return DocumentModel.findByIdAndUpdate(
    documentId,
    {
      $set: {
        processingStatus: status,
        processingStageMessage: message,
        ...extraSet,
      },
      $push: {
        statusHistory: { status, message, at: new Date() },
      },
    },
    { returnDocument: 'after' }
  );
}

function summarizeExtractionMethod(pages) {
  const hasNative = pages.some((p) => p.extractionMethod === EXTRACTION_METHOD.NATIVE && p.charCount > 0);
  const hasOcr = pages.some((p) => p.extractionMethod === EXTRACTION_METHOD.OCR && p.charCount > 0);
  if (hasNative && hasOcr) return EXTRACTION_METHOD.HYBRID;
  if (hasOcr) return EXTRACTION_METHOD.OCR;
  if (hasNative) return EXTRACTION_METHOD.NATIVE;
  return EXTRACTION_METHOD.NONE;
}

/**
 * Executes the full Document Intelligence pipeline for a single document record.
 * Idempotent: acquires an atomic DB lock so duplicate runs on the same document are skipped.
 */
export async function processDocumentPipeline(
  documentId,
  { buffer = null, ocrEnabled = env.OCR_ENABLED, forceOverwriteApproved = false } = {}
) {
  // Atomic claim prevents accidental double-processing of the same document
  const doc = await DocumentModel.findOneAndUpdate(
    {
      _id: documentId,
      processingStatus: { $nin: ACTIVE_PROCESSING_STATUSES },
    },
    {
      $set: {
        processingStatus: PROCESSING_STATUS.EXTRACTING,
        extractionStatus: EXTRACTION_STATUS.PROCESSING,
        processingStageMessage: 'Extracting text and document structure',
        processingStartedAt: new Date(),
        processingCompletedAt: null,
        processingError: { code: '', message: '', at: null },
      },
      $inc: { processingAttempts: 1 },
      $push: {
        statusHistory: {
          status: PROCESSING_STATUS.EXTRACTING,
          message: 'Extracting text and document structure',
          at: new Date(),
        },
      },
    },
    { returnDocument: 'after' }
  );

  if (!doc) {
    logger.info({ documentId }, 'Skipping pipeline run — document missing or already processing');
    return { skipped: true };
  }

  const preserveApproved =
    !forceOverwriteApproved &&
    (doc.syllabusStatus === SYLLABUS_STATUS.APPROVED || doc.hasFacultyEdits === true);

  if (!preserveApproved) {
    doc.syllabusStatus = SYLLABUS_STATUS.PROCESSING;
    await doc.save();
  }

  const warnings = [];
  let workingBuffer = buffer;

  try {
    // 1. Obtain file bytes (memory shortcut on initial upload, or signed download on reprocess)
    if (!workingBuffer) {
      workingBuffer = await downloadDocumentBuffer({
        publicId: doc.cloudinaryPublicId,
        resourceType: doc.cloudinaryResourceType,
        deliveryType: doc.cloudinaryDeliveryType,
        format: doc.cloudinaryFormat,
      });
    }

    // 2. Format-specific native extraction
    let extracted;
    if (doc.extension === 'pdf') {
      extracted = await extractPdf(workingBuffer);
    } else if (doc.extension === 'docx') {
      extracted = await extractDocx(workingBuffer);
    } else if (doc.extension === 'pptx') {
      extracted = await extractPptx(workingBuffer);
    } else {
      const err = new Error(`Unsupported extension: ${doc.extension}`);
      err.code = 'UNSUPPORTED_FILE';
      throw err;
    }

    if (Array.isArray(extracted.warnings) && extracted.warnings.length > 0) {
      warnings.push(...extracted.warnings);
    }

    let pages = extracted.pages;
    let ocrApplied = false;
    let ocrPagesProcessed = 0;
    let ocrFailedPages = [];
    let ocrAverageConfidence = null;

    // 3. OCR fallback ONLY for PDF pages with insufficient native text
    if (doc.extension === 'pdf' && extracted.pagesNeedingOcr.length > 0) {
      if (ocrEnabled) {
        await transitionStatus(
          doc._id,
          PROCESSING_STATUS.OCR_PROCESSING,
          `Running OCR on ${extracted.pagesNeedingOcr.length} scanned/image-based page(s)`
        );

        try {
          const renderedPages = await renderPdfPagesToPng(
            workingBuffer,
            extracted.pagesNeedingOcr
          );

          if (renderedPages.length === 0) {
            ocrFailedPages = [...extracted.pagesNeedingOcr];
            warnings.push(
              `Could not render scanned PDF page(s) (${ocrFailedPages.join(', ')}) for OCR.`
            );
          } else {
            const ocrResult = await runOcrOnPages(renderedPages, {
              language: env.OCR_LANGUAGE,
            });
            ocrApplied = ocrResult.results.length > 0;
            ocrPagesProcessed = ocrResult.results.length;
            ocrFailedPages = ocrResult.failedPages;
            ocrAverageConfidence = ocrResult.averageConfidence;

            const ocrByPage = new Map(ocrResult.results.map((r) => [r.pageNumber, r]));
            pages = pages.map((page) => {
              const ocrPage = ocrByPage.get(page.pageNumber);
              if (!ocrPage) return page;
              // Replace page text only when OCR produced meaningful output
              if (ocrPage.charCount > page.charCount) {
                return {
                  ...page,
                  text: ocrPage.text,
                  charCount: ocrPage.charCount,
                  extractionMethod: EXTRACTION_METHOD.OCR,
                  ocrConfidence: ocrPage.confidence,
                  needsOcr: false,
                };
              }
              return page;
            });

            if (ocrApplied) {
              warnings.push(
                `OCR was applied to ${ocrPagesProcessed} page(s)${
                  ocrAverageConfidence !== null ? ` (avg confidence ${ocrAverageConfidence}%)` : ''
                }. Review OCR-derived text for accuracy.`
              );
            }
            if (ocrFailedPages.length > 0) {
              warnings.push(
                `OCR failed on page(s): ${ocrFailedPages.join(', ')}. Reprocess or upload a clearer scan.`
              );
            }
          }
        } catch (ocrErr) {
          logger.warn({ err: ocrErr, documentId: String(doc._id) }, 'OCR stage encountered an error');
          ocrFailedPages = [...extracted.pagesNeedingOcr];
          warnings.push(
            `OCR processing failed (${ocrErr?.message || 'unknown error'}). Native text was preserved where available.`
          );
        }
      } else {
        warnings.push(
          `${extracted.pagesNeedingOcr.length} page(s) appear to be scanned/image-based, but OCR is disabled in server configuration.`
        );
      }
    }

    const totalChars = pages.reduce((sum, p) => sum + (p.charCount || 0), 0);
    const totalWords = pages.reduce(
      (sum, p) => sum + (p.text ? p.text.trim().split(/\s+/).filter(Boolean).length : 0),
      0
    );

    if (totalChars === 0) {
      const reason = extracted.isScannedPdf
        ? 'No readable text could be extracted from this scanned PDF. Verify OCR is enabled and scan quality is sufficient.'
        : 'The document contains no extractable text content.';
      const err = new Error(reason);
      err.code = extracted.isScannedPdf ? 'OCR_NO_TEXT_EXTRACTED' : 'EMPTY_EXTRACTED_TEXT';
      throw err;
    }

    // 4. Content cleaning, unit/heading/topic organization
    await transitionStatus(
      doc._id,
      PROCESSING_STATUS.ORGANIZING,
      'Normalizing text and identifying units, topics, and subtopics'
    );

    const organized = organizeDocumentContent(pages);
    if (organized.needsReview) {
      warnings.push(
        organized.hasIdentifiedUnits
          ? 'Some content could not be confidently assigned to a unit and is marked "Unassigned" for review.'
          : 'No standard unit headings (e.g., UNIT I, MODULE 1, CHAPTER 1) were detected. Please review the extracted structure.'
      );
    }

    // 5. Boundary-aware chunking
    await transitionStatus(
      doc._id,
      PROCESSING_STATUS.CHUNKING,
      'Splitting structured content into retrieval-ready chunks'
    );

    const chunks = buildContentChunks({
      sections: organized.sections,
      ownerId: doc.ownerId,
      subjectId: doc.subjectId,
      documentId: doc._id,
      documentType: doc.documentType,
    });

    // Replace previous chunks ONLY if we are not preserving faculty-approved syllabus edits
    if (!preserveApproved) {
      await ContentChunk.deleteMany({ documentId: doc._id, ownerId: doc.ownerId });
      if (chunks.length > 0) {
        await ContentChunk.insertMany(chunks, { ordered: true });
      }
    } else {
      warnings.push(
        'Re-extraction refreshed raw extracted data only. Your faculty-approved/edited syllabus structure and active chunks were preserved.'
      );
    }

    const extractionMethod = summarizeExtractionMethod(pages);
    const mixedNativeAndOcr = extractionMethod === EXTRACTION_METHOD.HYBRID;

    const updateSet = {
      pageCount: extracted.pageCount,
      slideCount: extracted.slideCount,
      processingStatus: PROCESSING_STATUS.COMPLETED,
      extractionStatus: EXTRACTION_STATUS.COMPLETED,
      extractionMethod,
      processingStageMessage: preserveApproved
        ? 'Raw extraction refreshed (approved syllabus preserved)'
        : `Completed: ${chunks.length} chunk(s) extracted`,
      processingCompletedAt: new Date(),
      extractedUnits: organized.units,
      warnings,
      extractionMeta: {
        charCount: totalChars,
        wordCount: totalWords,
        chunkCount: preserveApproved ? doc.extractionMeta?.chunkCount ?? chunks.length : chunks.length,
        isScannedPdf: Boolean(extracted.isScannedPdf),
        ocrApplied,
        ocrPagesProcessed,
        ocrFailedPages,
        ocrAverageConfidence,
        mixedNativeAndOcr,
        needsReview: preserveApproved
          ? false
          : organized.needsReview || ocrApplied || ocrFailedPages.length > 0,
        pdfMetadata: extracted.metadata || { title: '', author: '', subject: '', creator: '' },
        extractorVersion: '2.1.0',
        processedAt: new Date(),
      },
    };

    if (forceOverwriteApproved) {
      updateSet.approvedUnits = [];
      updateSet.hasFacultyEdits = false;
      updateSet.approvedAt = null;
      updateSet.approvedBy = null;
      updateSet.syllabusStatus = SYLLABUS_STATUS.NEEDS_REVIEW;
    } else if (!preserveApproved) {
      updateSet.syllabusStatus = SYLLABUS_STATUS.NEEDS_REVIEW;
    }

    const updated = await DocumentModel.findByIdAndUpdate(
      doc._id,
      {
        $set: updateSet,
        $push: {
          statusHistory: {
            status: PROCESSING_STATUS.COMPLETED,
            message: preserveApproved
              ? 'Raw extraction refreshed; faculty-approved syllabus preserved'
              : `Completed: ${chunks.length} chunk(s), ${organized.units.length} unit group(s)`,
            at: new Date(),
          },
        },
      },
      { returnDocument: 'after' }
    );

    await syncSubjectDocumentStats(doc.subjectId, doc.ownerId);

    return { skipped: false, document: updated?.toJSON(), chunkCount: chunks.length };
  } catch (err) {
    const errorCode = err?.code || 'EXTRACTION_FAILED';
    const errorMessage = err?.message || 'Document processing failed unexpectedly.';

    logger.error(
      { err, documentId: String(doc._id), errorCode },
      'Document processing pipeline failed'
    );

    const failureSet = {
      processingStatus: PROCESSING_STATUS.FAILED,
      extractionStatus: EXTRACTION_STATUS.FAILED,
      processingStageMessage: 'Processing failed',
      processingCompletedAt: new Date(),
      processingError: {
        code: errorCode,
        message: errorMessage,
        at: new Date(),
      },
    };
    if (!preserveApproved) {
      failureSet.syllabusStatus = SYLLABUS_STATUS.FAILED;
    }

    await DocumentModel.findByIdAndUpdate(doc._id, {
      $set: failureSet,
      $push: {
        statusHistory: {
          status: PROCESSING_STATUS.FAILED,
          message: errorMessage,
          at: new Date(),
        },
      },
    });

    return { skipped: false, failed: true, error: { code: errorCode, message: errorMessage } };
  } finally {
    // Release memory reference quickly for large documents
    workingBuffer = null;
  }
}
