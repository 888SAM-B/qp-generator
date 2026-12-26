import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  removeNSPrefix: true,
  trimValues: false,
  isArray: (name) => ['sp', 'p', 'r', 'tr', 'tc', 'graphicFrame'].includes(name),
});

function extractTextFromParagraph(pNode) {
  if (!pNode) return '';
  const runs = Array.isArray(pNode.r) ? pNode.r : pNode.r ? [pNode.r] : [];
  let text = '';
  for (const run of runs) {
    if (run?.t !== undefined) {
      text += typeof run.t === 'object' ? String(run.t['#text'] ?? '') : String(run.t);
    }
  }
  if (!text && pNode.t !== undefined) {
    text = typeof pNode.t === 'object' ? String(pNode.t['#text'] ?? '') : String(pNode.t);
  }
  return text.replace(/[ \t]+/g, ' ').trim();
}

function isBulletParagraph(pNode) {
  const pPr = pNode?.pPr;
  if (!pPr) return false;
  if (pPr.buNone !== undefined) return false;
  return Boolean(pPr.buChar || pPr.buAutoNum || pPr['@_lvl']);
}

function extractTextFromShape(sp) {
  const phType = sp?.nvSpPr?.nvPr?.ph?.['@_type'] || '';
  const isTitle = phType === 'title' || phType === 'ctrTitle';
  const paragraphs = Array.isArray(sp?.txBody?.p) ? sp.txBody.p : [];
  const lines = [];

  for (const p of paragraphs) {
    const text = extractTextFromParagraph(p);
    if (!text) continue;
    if (isTitle) {
      lines.push(text);
    } else if (isBulletParagraph(p)) {
      lines.push(`- ${text}`);
    } else {
      lines.push(text);
    }
  }

  return { isTitle, lines };
}

function extractTablesFromGraphicFrames(frames) {
  const tableBlocks = [];
  for (const frame of frames || []) {
    const tbl = frame?.graphic?.graphicData?.tbl;
    if (!tbl) continue;
    const rows = [];
    const trList = Array.isArray(tbl.tr) ? tbl.tr : [];
    for (const tr of trList) {
      const cells = [];
      const tcList = Array.isArray(tr.tc) ? tr.tc : [];
      for (const tc of tcList) {
        const ps = Array.isArray(tc?.txBody?.p) ? tc.txBody.p : [];
        const cellText = ps.map(extractTextFromParagraph).filter(Boolean).join(' ');
        cells.push(cellText);
      }
      if (cells.some(Boolean)) {
        rows.push(`| ${cells.join(' | ')} |`);
      }
    }
    if (rows.length > 0) {
      tableBlocks.push(rows.join('\n'));
    }
  }
  return tableBlocks;
}

export async function extractPptx(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('PPTX buffer is empty.');
    err.code = 'EMPTY_DOCUMENT';
    throw err;
  }

  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    const err = new Error('The PPTX file appears to be corrupted or malformed.');
    err.code = 'PPTX_CORRUPTED';
    throw err;
  }

  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .map((name) => ({
      name,
      slideNumber: Number(name.match(/slide(\d+)\.xml$/i)?.[1] || 0),
    }))
    .sort((a, b) => a.slideNumber - b.slideNumber);

  if (slideFiles.length === 0) {
    const err = new Error('The PPTX file contains no readable slides.');
    err.code = 'PPTX_EMPTY';
    throw err;
  }

  const pages = [];

  for (const { name, slideNumber } of slideFiles) {
    const xml = await zip.file(name).async('string');
    const parsed = xmlParser.parse(xml);
    const spTree = parsed?.sld?.cSld?.spTree || {};

    const shapes = Array.isArray(spTree.sp) ? spTree.sp : [];
    const titleLines = [];
    const bodyLines = [];

    for (const sp of shapes) {
      const { isTitle, lines } = extractTextFromShape(sp);
      if (lines.length === 0) continue;
      if (isTitle) {
        titleLines.push(...lines);
      } else {
        bodyLines.push(...lines);
      }
    }

    const tableBlocks = extractTablesFromGraphicFrames(
      Array.isArray(spTree.graphicFrame) ? spTree.graphicFrame : []
    );

    const sections = [];
    if (titleLines.length > 0) {
      sections.push(`## ${titleLines.join(' ')}`);
    }
    if (bodyLines.length > 0) {
      sections.push(bodyLines.join('\n'));
    }
    if (tableBlocks.length > 0) {
      sections.push(tableBlocks.join('\n\n'));
    }

    const text = sections.join('\n\n').trim();
    const charCount = text.replace(/\s+/g, '').length;

    pages.push({
      pageNumber: null,
      slideNumber,
      slideTitle: titleLines.join(' ').trim(),
      text,
      charCount,
      needsOcr: false,
      extractionMethod: 'native',
      ocrConfidence: null,
    });
  }

  return {
    format: 'pptx',
    pageCount: null,
    slideCount: pages.length,
    pages,
    pagesNeedingOcr: [],
    isScannedPdf: false,
    hasMixedPages: false,
    metadata: {},
  };
}
