import { PDFParse } from 'pdf-parse';
import { env } from '../../config/env.js';

function classifyPdfError(err) {
  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();

  if (
    name === 'PasswordException' ||
    msg.includes('password') ||
    msg.includes('encrypted')
  ) {
    const error = new Error('This PDF is password-protected and cannot be extracted automatically.');
    error.code = 'PDF_PASSWORD_PROTECTED';
    return error;
  }

  if (
    name === 'InvalidPDFException' ||
    name === 'FormatError' ||
    msg.includes('invalid pdf') ||
    msg.includes('bad xref') ||
    msg.includes('corrupt')
  ) {
    const error = new Error('The PDF file appears to be corrupted or malformed.');
    error.code = 'PDF_CORRUPTED';
    return error;
  }

  const error = new Error(`Failed to extract text from PDF: ${err?.message || 'Unknown error'}`);
  error.code = 'PDF_EXTRACTION_FAILED';
  return error;
}

function normalizeMetadata(infoObj) {
  const info = infoObj?.info || infoObj || {};
  return {
    title: typeof info.Title === 'string' ? info.Title.trim() : '',
    author: typeof info.Author === 'string' ? info.Author.trim() : '',
    subject: typeof info.Subject === 'string' ? info.Subject.trim() : '',
    creator: typeof info.Creator === 'string' ? info.Creator.trim() : '',
  };
}

/**
 * Extracts per-page text and metadata from a PDF buffer using pdf-parse v2.
 * Detects pages with insufficient extractable text (likely scanned/image-based).
 * Never labels a PDF "empty" merely because native text extraction returned blank text.
 */
export async function extractPdf(buffer, { minCharsPerPage = env.OCR_MIN_CHARS_PER_PAGE } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('PDF buffer is empty.');
    err.code = 'EMPTY_DOCUMENT';
    throw err;
  }

  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    // Sequential calls avoid pdf.js worker state races on a single PDFParse instance
    const textResult = await parser.getText();
    const infoResult = await parser.getInfo().catch(() => null);

    const rawPages = Array.isArray(textResult?.pages) ? textResult.pages : [];
    const totalPages =
      textResult?.total || infoResult?.total || (rawPages.length > 0 ? rawPages.length : 0);

    const pages = [];
    if (rawPages.length > 0) {
      rawPages.forEach((p, idx) => {
        const pageNumber = Number.isFinite(p?.num) ? p.num : idx + 1;
        const text = String(p?.text || '').trim();
        const charCount = text.replace(/\s+/g, '').length;
        pages.push({
          pageNumber,
          slideNumber: null,
          text,
          charCount,
          needsOcr: charCount < minCharsPerPage,
          extractionMethod: 'native',
          ocrConfidence: null,
        });
      });
    } else if (totalPages > 0) {
      const combined = String(textResult?.text || '').trim();
      const charCount = combined.replace(/\s+/g, '').length;
      pages.push({
        pageNumber: 1,
        slideNumber: null,
        text: combined,
        charCount,
        needsOcr: charCount < minCharsPerPage,
        extractionMethod: 'native',
        ocrConfidence: null,
      });
    }

    const pagesNeedingOcr = pages.filter((p) => p.needsOcr).map((p) => p.pageNumber);
    const nativePagesWithText = pages.filter((p) => !p.needsOcr).length;
    const isScannedPdf = pages.length > 0 && nativePagesWithText === 0;
    const hasMixedPages = pagesNeedingOcr.length > 0 && nativePagesWithText > 0;

    return {
      format: 'pdf',
      pageCount: totalPages || pages.length,
      slideCount: null,
      pages,
      pagesNeedingOcr,
      isScannedPdf,
      hasMixedPages,
      metadata: normalizeMetadata(infoResult),
    };
  } catch (err) {
    throw classifyPdfError(err);
  } finally {
    await parser.destroy?.().catch(() => {});
  }
}

/**
 * Renders specific PDF pages as PNG buffers so Tesseract OCR can run on scanned pages only.
 */
export async function renderPdfPagesToPng(buffer, pageNumbers = [], { scale = 2 } = {}) {
  if (!pageNumbers || pageNumbers.length === 0) return [];
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getScreenshot({
      partial: pageNumbers,
      scale,
      imageDataUrl: false,
      imageBuffer: true,
    });
    const rendered = Array.isArray(result?.pages) ? result.pages : [];
    return rendered
      .map((entry, idx) => ({
        pageNumber: Number.isFinite(entry?.pageNumber)
          ? entry.pageNumber
          : Number.isFinite(entry?.num)
            ? entry.num
            : pageNumbers[idx],
        imageBuffer: entry?.data ? Buffer.from(entry.data) : null,
      }))
      .filter((item) => item.imageBuffer && item.imageBuffer.length > 0);
  } catch (err) {
    throw classifyPdfError(err);
  } finally {
    await parser.destroy?.().catch(() => {});
  }
}
