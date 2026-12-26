import mammoth from 'mammoth';

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Converts Mammoth HTML output into structured plain text preserving headings,
 * bullet/numbered lists, paragraphs, and tables in logical document order.
 */
function htmlToStructuredText(html) {
  let out = String(html || '');

  // Preserve tables row-by-row with pipe delimiters
  out = out.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rows = [];
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const row of rowMatches) {
      const cells = [];
      const cellMatches = row.match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || [];
      for (const cell of cellMatches) {
        cells.push(stripTags(cell));
      }
      if (cells.some(Boolean)) {
        rows.push(`| ${cells.join(' | ')} |`);
      }
    }
    return rows.length > 0 ? `\n\n${rows.join('\n')}\n\n` : '\n';
  });

  // Preserve headings with markdown-style markers so organizer recognizes them reliably
  out = out.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, _lvl, inner) => {
    const text = stripTags(inner);
    return text ? `\n\n## ${text}\n\n` : '\n';
  });

  // Preserve ordered/unordered list items
  out = out.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner) => {
    let index = 0;
    return `\n${inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_lm, item) => {
      index += 1;
      return `${index}. ${stripTags(item)}\n`;
    })}\n`;
  });

  out = out.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner) => {
    return `\n${inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_lm, item) => {
      return `- ${stripTags(item)}\n`;
    })}\n`;
  });

  // Paragraph & line breaks
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<\/p>/gi, '\n\n');
  out = out.replace(/<p[^>]*>/gi, '');

  // Remove remaining markup and decode entities
  out = decodeHtmlEntities(out.replace(/<[^>]+>/g, ''));
  return out
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocx(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('DOCX buffer is empty.');
    err.code = 'EMPTY_DOCUMENT';
    throw err;
  }

  let htmlResult;
  try {
    htmlResult = await mammoth.convertToHtml({ buffer });
  } catch (err) {
    const wrapped = new Error(`The DOCX file could not be parsed: ${err?.message || 'Corrupted document'}`);
    wrapped.code = 'DOCX_CORRUPTED';
    throw wrapped;
  }

  const structuredText = htmlToStructuredText(htmlResult.value);
  const warnings = (htmlResult.messages || [])
    .filter((m) => m.type === 'warning')
    .map((m) => m.message)
    .slice(0, 10);

  const charCount = structuredText.replace(/\s+/g, '').length;

  return {
    format: 'docx',
    pageCount: null,
    slideCount: null,
    pages: [
      {
        pageNumber: 1,
        slideNumber: null,
        text: structuredText,
        charCount,
        needsOcr: false,
        extractionMethod: 'native',
        ocrConfidence: null,
      },
    ],
    pagesNeedingOcr: [],
    isScannedPdf: false,
    hasMixedPages: false,
    warnings,
    metadata: {},
  };
}
