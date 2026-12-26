import { createWorker } from 'tesseract.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Independent OCR service using Tesseract.js.
 * Processes individual rendered page images and preserves page numbers and confidence.
 */
export async function runOcrOnPages(
  pageImages,
  { language = env.OCR_LANGUAGE || 'eng', onProgress } = {}
) {
  if (!Array.isArray(pageImages) || pageImages.length === 0) {
    return {
      results: [],
      failedPages: [],
      averageConfidence: null,
    };
  }

  const results = [];
  const failedPages = [];
  let worker = null;

  try {
    worker = await createWorker(language);

    for (let i = 0; i < pageImages.length; i += 1) {
      const { pageNumber, imageBuffer } = pageImages[i];
      if (!imageBuffer || imageBuffer.length === 0) {
        failedPages.push(pageNumber);
        continue;
      }

      try {
        const response = await worker.recognize(imageBuffer);
        const text = String(response?.data?.text || '').trim();
        const confidence = Number.isFinite(response?.data?.confidence)
          ? Math.round(response.data.confidence * 100) / 100
          : null;

        results.push({
          pageNumber,
          text,
          charCount: text.replace(/\s+/g, '').length,
          confidence,
          extractionMethod: 'ocr',
        });
      } catch (err) {
        logger.warn({ err, pageNumber }, 'OCR failed for individual page');
        failedPages.push(pageNumber);
      }

      if (typeof onProgress === 'function') {
        await onProgress({ processed: i + 1, total: pageImages.length, pageNumber });
      }
    }
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }

  const confValues = results.map((r) => r.confidence).filter((v) => Number.isFinite(v));
  const averageConfidence =
    confValues.length > 0
      ? Math.round((confValues.reduce((sum, v) => sum + v, 0) / confValues.length) * 100) / 100
      : null;

  return { results, failedPages, averageConfidence };
}
