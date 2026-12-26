import { ContentChunk } from '../../models/ContentChunk.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { GENERATION_MODES } from '../../constants/generation.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'can', 'will',
  'unit', 'module', 'chapter', 'part', 'introduction', 'overview', 'basics',
]);

function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function normalizeUnitKey(label = '') {
  return String(label)
    .toLowerCase()
    .replace(/[-–—:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreChunkForSlot(chunk, slot, allowedUnitKeys) {
  let score = 0;
  const chunkUnitKey = normalizeUnitKey(chunk.unit);
  const slotUnitKey = normalizeUnitKey(slot.unit);

  if (slotUnitKey && chunkUnitKey && chunkUnitKey === slotUnitKey) {
    score += 10;
  } else if (slotUnitKey && chunkUnitKey && (chunkUnitKey.includes(slotUnitKey) || slotUnitKey.includes(chunkUnitKey))) {
    score += 6;
  }

  // In combined mode, strongly prefer chunks inside allowed syllabus unit scope
  if (allowedUnitKeys && allowedUnitKeys.size > 0 && chunkUnitKey) {
    if (allowedUnitKeys.has(chunkUnitKey)) {
      score += 4;
    }
  }

  const slotTerms = new Set([
    ...tokenize(slot.topic),
    ...(slot.subtopics || []).flatMap(tokenize),
    ...tokenize(slot.unit),
  ]);
  const chunkTerms = new Set([
    ...tokenize(chunk.topic),
    ...tokenize(chunk.heading),
    ...tokenize(chunk.content),
  ]);

  let overlap = 0;
  for (const term of slotTerms) {
    if (chunkTerms.has(term)) overlap += 1;
  }
  score += Math.min(12, overlap * 2);

  // Mild preference for native text chunks over lower-confidence OCR when tied
  if (chunk.extractionMethod === 'native') score += 0.5;
  if ((chunk.content || '').length >= 120) score += 0.5;

  return score;
}

/**
 * Retrieves token-budgeted ContentChunk records relevant to each blueprint slot.
 * Never fabricates source references — every citation links to a real ContentChunk.
 * Also produces a deterministic coverage report BEFORE calling Gemini.
 */
export async function retrieveContentForBlueprint({
  ownerId,
  subjectId,
  mode,
  sourceDocumentIds = [],
  syllabusUnits = [],
  blueprint = [],
  maxChunksPerSlot = 3,
  maxCharsPerSlot = 2600,
}) {
  if (mode === GENERATION_MODES.SYLLABUS) {
    return {
      slotContexts: new Map(),
      coverage: {
        mode,
        sufficient: true,
        coverageRatio: 1,
        coveredSlots: blueprint.length,
        totalSlots: blueprint.length,
        uncoveredUnits: [],
        insufficientSlotIds: [],
        totalChunksAvailable: 0,
        note: 'Syllabus-based mode uses approved syllabus units and topics as scope (no uploaded study material citations claimed).',
      },
    };
  }

  const docs = await DocumentModel.find({
    _id: { $in: sourceDocumentIds },
    ownerId,
    subjectId,
    processingStatus: 'COMPLETED',
  }).select('title documentType extension processingStatus');

  const docTitleMap = new Map(docs.map((d) => [String(d._id), d.title]));
  const completedDocIds = docs.map((d) => d._id);

  const chunks =
    completedDocIds.length > 0
      ? await ContentChunk.find({
          ownerId,
          subjectId,
          documentId: { $in: completedDocIds },
        })
          .sort({ documentId: 1, chunkIndex: 1 })
          .select('documentId unit topic heading content pageNumber slideNumber extractionMethod chunkIndex')
          .lean()
      : [];

  const allowedUnitKeys =
    mode === GENERATION_MODES.COMBINED && syllabusUnits.length > 0
      ? new Set(syllabusUnits.map((u) => normalizeUnitKey(u.unitLabel)))
      : null;

  const slotContexts = new Map();
  const insufficientSlotIds = [];
  const uncoveredUnitsSet = new Set();

  for (const slot of blueprint) {
    if (chunks.length === 0) {
      slotContexts.set(slot.slotId, { textBlock: '', references: [] });
      insufficientSlotIds.push(slot.slotId);
      if (slot.unit) uncoveredUnitsSet.add(slot.unit);
      continue;
    }

    const scored = chunks
      .map((chunk) => ({ chunk, score: scoreChunkForSlot(chunk, slot, allowedUnitKeys) }))
      .filter((entry) => entry.score > 0 || chunks.length <= maxChunksPerSlot)
      .sort((a, b) => b.score - a.score || (a.chunk.chunkIndex ?? 0) - (b.chunk.chunkIndex ?? 0));

    const selected = [];
    let usedChars = 0;

    for (const entry of scored) {
      if (selected.length >= maxChunksPerSlot) break;
      const chunkText = String(entry.chunk.content || '').trim();
      if (!chunkText) continue;

      const remaining = maxCharsPerSlot - usedChars;
      if (remaining < 120) break;

      const clipped =
        chunkText.length > remaining ? `${chunkText.slice(0, remaining)}...` : chunkText;
      selected.push({ chunk: entry.chunk, text: clipped, score: entry.score });
      usedChars += clipped.length;
    }

    // Require genuine score match in combined/material mode so we never pretend random chunks cover a topic
    const hasRelevantMatch = selected.some((s) => s.score >= 2);
    if (selected.length === 0 || (mode === GENERATION_MODES.COMBINED && !hasRelevantMatch && chunks.length > maxChunksPerSlot)) {
      insufficientSlotIds.push(slot.slotId);
      if (slot.unit) uncoveredUnitsSet.add(slot.unit);
    }

    const references = selected.map(({ chunk, text }) => ({
      chunkId: chunk._id,
      documentId: chunk.documentId,
      documentTitle: docTitleMap.get(String(chunk.documentId)) || 'Study Material',
      pageNumber: chunk.pageNumber ?? null,
      slideNumber: chunk.slideNumber ?? null,
      extractionMethod: chunk.extractionMethod || 'native',
      excerpt: text.slice(0, 260),
    }));

    // Wrap untrusted source excerpts cleanly to mitigate prompt injection
    const textBlock = selected
      .map(({ chunk, text }, idx) => {
        const refLabel = chunk.pageNumber
          ? `Page ${chunk.pageNumber}`
          : chunk.slideNumber
            ? `Slide ${chunk.slideNumber}`
            : `Chunk ${chunk.chunkIndex + 1}`;
        const docTitle = docTitleMap.get(String(chunk.documentId)) || 'Document';
        return `[REF ${idx + 1} | ${docTitle} | ${refLabel} | ${chunk.unit || 'General'}]\n${text}`;
      })
      .join('\n\n---\n\n');

    slotContexts.set(slot.slotId, { textBlock, references });
  }

  const coveredSlots = blueprint.length - insufficientSlotIds.length;
  const coverageRatio =
    blueprint.length > 0 ? Math.round((coveredSlots / blueprint.length) * 100) / 100 : 0;

  return {
    slotContexts,
    coverage: {
      mode,
      sufficient: chunks.length > 0 && insufficientSlotIds.length === 0,
      coverageRatio,
      coveredSlots,
      totalSlots: blueprint.length,
      uncoveredUnits: Array.from(uncoveredUnitsSet),
      insufficientSlotIds,
      totalChunksAvailable: chunks.length,
      note:
        chunks.length === 0
          ? 'No completed ContentChunk records found in the selected study material documents.'
          : insufficientSlotIds.length > 0
            ? `Insufficient study material coverage for ${insufficientSlotIds.length} slot(s) across unit(s): ${Array.from(uncoveredUnitsSet).join(', ')}.`
            : 'All blueprint slots are backed by retrieved study material chunks.',
    },
  };
}
