import { env } from '../../config/env.js';
import { EMBEDDING_STATUS } from '../../constants/roles.js';

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

function splitLongParagraph(paragraph, maxChars) {
  if (paragraph.length <= maxChars) return [paragraph];
  // Prefer splitting on sentence boundaries
  const sentences = paragraph.match(/[^.!?]+(?:[.!?]+|$)\s*/g) || [paragraph];
  const parts = [];
  let current = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (!current) {
      if (trimmed.length <= maxChars) {
        current = trimmed;
      } else {
        // Hard word-boundary fallback for giant single sentences
        const words = trimmed.split(/\s+/);
        let wordBuf = '';
        for (const w of words) {
          if (wordBuf.length + w.length + 1 <= maxChars) {
            wordBuf = wordBuf ? `${wordBuf} ${w}` : w;
          } else {
            if (wordBuf) parts.push(wordBuf);
            wordBuf = w;
          }
        }
        if (wordBuf) current = wordBuf;
      }
    } else if (current.length + trimmed.length + 1 <= maxChars) {
      current = `${current} ${trimmed}`;
    } else {
      parts.push(current);
      current = trimmed;
    }
  }

  if (current) parts.push(current);
  return parts;
}

function extractOverlapTail(text, overlapChars) {
  if (!overlapChars || overlapChars <= 0 || !text) return '';
  if (text.length <= overlapChars) return text;
  const slice = text.slice(-overlapChars);
  const sentenceStart = slice.search(/[.!?]\s+/);
  if (sentenceStart >= 0 && sentenceStart < slice.length - 15) {
    return slice.slice(sentenceStart + 2).trim();
  }
  const spaceIdx = slice.indexOf(' ');
  return spaceIdx >= 0 ? slice.slice(spaceIdx + 1).trim() : slice.trim();
}

/**
 * Splits organized sections into retrieval-ready ContentChunk documents while respecting
 * unit, topic, heading, paragraph, sentence, and page/slide boundaries.
 */
export function buildContentChunks({
  sections = [],
  ownerId,
  subjectId,
  documentId,
  documentType,
  maxChars = env.CHUNK_MAX_CHARS || 1400,
  overlapChars = env.CHUNK_OVERLAP_CHARS || 180,
}) {
  const chunks = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const rawContent = String(section.content || '').trim();
    if (!rawContent) continue;

    const paragraphs = rawContent
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const expandedParts = [];
    for (const para of paragraphs) {
      expandedParts.push(...splitLongParagraph(para, maxChars));
    }

    let current = '';
    for (const part of expandedParts) {
      if (!current) {
        current = part;
      } else if (current.length + part.length + 2 <= maxChars) {
        current = `${current}\n\n${part}`;
      } else {
        chunks.push({
          ownerId,
          subjectId,
          documentId,
          documentType,
          unit: section.unit || 'Unassigned',
          topic: section.topic || '',
          subtopic: section.subtopic || '',
          heading: section.heading || '',
          content: current.trim(),
          charCount: current.trim().length,
          tokenEstimate: estimateTokens(current),
          pageNumber: section.pageNumber ?? null,
          pageEnd: section.pageNumber ?? null,
          slideNumber: section.slideNumber ?? null,
          chunkIndex,
          extractionMethod: section.extractionMethod || 'native',
          ocrConfidence: section.ocrConfidence ?? null,
          uncertainUnit: Boolean(section.uncertainUnit),
          embeddingStatus: EMBEDDING_STATUS.PENDING,
        });
        chunkIndex += 1;

        const overlap = extractOverlapTail(current, overlapChars);
        current = overlap && overlap.length + part.length + 2 <= maxChars
          ? `${overlap}\n\n${part}`
          : part;
      }
    }

    if (current.trim()) {
      chunks.push({
        ownerId,
        subjectId,
        documentId,
        documentType,
        unit: section.unit || 'Unassigned',
        topic: section.topic || '',
        subtopic: section.subtopic || '',
        heading: section.heading || '',
        content: current.trim(),
        charCount: current.trim().length,
        tokenEstimate: estimateTokens(current),
        pageNumber: section.pageNumber ?? null,
        pageEnd: section.pageNumber ?? null,
        slideNumber: section.slideNumber ?? null,
        chunkIndex,
        extractionMethod: section.extractionMethod || 'native',
        ocrConfidence: section.ocrConfidence ?? null,
        uncertainUnit: Boolean(section.uncertainUnit),
        embeddingStatus: EMBEDDING_STATUS.PENDING,
      });
      chunkIndex += 1;
    }
  }

  return chunks;
}
