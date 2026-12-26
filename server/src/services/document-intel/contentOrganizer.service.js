import crypto from 'node:crypto';
import { EXTRACTION_METHOD } from '../../constants/roles.js';

const ROMAN_MAP = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
};

const WORD_NUMBER_MAP = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  SIX: 6,
  SEVEN: 7,
  EIGHT: 8,
  NINE: 9,
  TEN: 10,
  ELEVEN: 11,
  TWELVE: 12,
};

// True hyphenated compound prefixes that must NOT be split as separate syllabus topics
// (Avoid standalone CS nouns like "api", "data", "sql", "stack", "tree", "process" so "API-Packages" splits cleanly.)
const COMPOUND_PREFIXES = new Set([
  'object', 'client', 'server', 'real', 'multi', 'non', 'self', 'sub', 'pre', 'post',
  're', 'co', 'inter', 'intra', 'cross', 'high', 'low', 'two', 'three', 'four', 'five',
  'single', 'double', 'well', 'read', 'write', 'open', 'closed', 'user', 'event',
  'key', 'plug', 'end', 'full', 'half', 'run', 'compile', 'command', 'zero', 'one', 'bit',
  'byte', 'fixed', 'variable', 'short', 'long', 'top', 'bottom', 'front', 'back', 'built',
  'in', 'on', 'off', 'e', 'b', 'red', 'black', 'peer', 'point', 'first', 'second', 'third',
  'semi', 'quasi', 'auto', 'meta', 'micro', 'macro', 'nano', 'bio', 'geo', 'eco', 'cyber',
  'tele', 'video', 'audio', 'error', 'fault', 'load', 'dead',
]);

function parseUnitNumber(token) {
  const cleaned = String(token || '').trim().toUpperCase();
  if (/^\d+$/.test(cleaned)) return Number(cleaned);
  return ROMAN_MAP[cleaned] ?? WORD_NUMBER_MAP[cleaned] ?? null;
}

// Matches UNIT I, UNIT 1, UNIT – I, UNIT-II:, Unit One, MODULE 1, CHAPTER 2, PART I, SECTION 1
const UNIT_HEADING_REGEX =
  /^(?:#{1,6}\s*)?(UNIT|MODULE|CHAPTER|PART|SECTION)\s*[-–—:]?\s*(\d{1,2}|XII|XI|IX|VIII|VII|VI|IV|V|III|II|I|TWELVE|ELEVEN|TEN|NINE|EIGHT|SEVEN|SIX|FIVE|FOUR|THREE|TWO|ONE)\b(?:\s*[-–—:.]\s*(.*)|\s+([A-Z].*))?$/i;

// Non-unit preamble/footer headings found in university syllabus PDFs
const PREAMBLE_HEADING_REGEX =
  /^(?:#{1,6}\s*)?(?:COURSE\s+OBJECTIVES?|LEARNING\s+OBJECTIVES?|PREREQUISITES?|COURSE\s+DESCRIPTION|SYLLABUS)\s*:?\s*$/i;

const FOOTER_HEADING_REGEX =
  /^(?:#{1,6}\s*)?(?:TEXT\s*BOOKS?|REFERENCE\s*BOOKS?|REFERENCES?|WEB\s+REFERENCES?|E-?\s*BOOKS?|E-?\s*RESOURCES?|SUGGESTED\s+READINGS?|RECOMMENDED\s+BOOKS?|COURSE\s+OUTCOMES?(?:\s*\(COs?\))?|MAPPING\s+WITH)\s*:?\s*$/i;

const MARKDOWN_HEADING_REGEX = /^(#{1,6})\s+(.+)$/;
const INDENTED_BULLET_REGEX = /^(\s{2,}|\t+)(?:[-*•▪◦]|\d+[.)]|\([a-z0-9]+\)|[a-z][.)])\s+(.+)$/i;
const BULLET_LINE_REGEX = /^(?:[-*•▪◦]|\d+[.)]|\([a-z0-9]+\))\s+(.+)$/i;
const COLON_TOPIC_REGEX = /^([A-Za-z][A-Za-z0-9 &/(),.'-]{2,70}):\s+(.+)$/;
const PAREN_SUBTOPICS_REGEX = /^([^()]{3,100})\(([^()]{3,240})\)\.?$/;
const STANDALONE_PAGE_NUMBER_REGEX = /^\d{1,4}$/;
const HEADER_META_LINE_REGEX = /^(?:subject\s*code|course\s*code|credits?|semester|hours?|l\s*[-:]\s*t\s*[-:]\s*p|total\s+hours)\s*[:]/i;

export function normalizeText(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\f/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*)(.*)$/);
      const indent = match ? match[1] : '';
      const rest = match ? match[2].replace(/[ \t]{2,}/g, ' ').trimEnd() : '';
      return indent && rest ? `${indent}${rest}` : rest;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isLikelyStandaloneHeading(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 110 || trimmed.length < 3) return false;
  if (trimmed.startsWith('|') || BULLET_LINE_REGEX.test(trimmed)) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  if (/^\d+\.\d+(?:\.\d+)?\s+[A-Z]/.test(trimmed)) return true;
  const alphaOnly = trimmed.replace(/[^A-Za-z]/g, '');
  if (alphaOnly.length >= 4 && alphaOnly === alphaOnly.toUpperCase()) return true;
  return false;
}

function addUniqueNumber(arr, value) {
  if (Number.isFinite(value) && value > 0 && !arr.includes(value)) {
    arr.push(value);
  }
}

function addUniqueString(arr, value, max = 40) {
  const cleaned = String(value || '').replace(/\.$/, '').trim();
  if (!cleaned || cleaned.length < 2) return;
  if (arr.length >= max) return;
  if (!arr.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
    arr.push(cleaned);
  }
}

function splitTopicsList(text) {
  if (text.includes(';') && text.length > 20) {
    return text
      .split(';')
      .map((s) => s.replace(/\.$/, '').trim())
      .filter((s) => s.length >= 2);
  }
  return [text.trim()];
}

function splitSubtopicItems(text) {
  const items = [];
  let buf = '';
  let depth = 0;
  for (const ch of String(text || '')) {
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;

    if ((ch === ',' || ch === ';') && depth === 0) {
      if (buf.trim()) items.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) items.push(buf.trim());
  return items.map((s) => s.replace(/\.$/, '').trim()).filter((s) => s.length >= 2);
}

function isSyllabusCommaList(line) {
  const trimmed = line.trim();
  if (trimmed.includes(';') || !trimmed.includes(',')) return false;
  if (trimmed.length > 260) return false;
  if (/^(?:covers|introduces|focuses|explores|provides|discusses|examines|presents|this unit|this module|students will)\b/i.test(trimmed)) {
    return false;
  }
  const parts = splitSubtopicItems(trimmed);
  if (parts.length < 2 || parts.length > 12) return false;
  const avgWords =
    parts.reduce((sum, p) => sum + p.split(/\s+/).filter(Boolean).length, 0) / parts.length;
  if (/[.!?]$/.test(trimmed) && avgWords > 3.5) return false;
  if (parts.some((p) => /^(?:and|or)\s+/i.test(p))) return false;
  return avgWords <= 6.5;
}

/**
 * Counts dash/en-dash/em-dash delimiters indicating a packed inline syllabus paragraph
 * (e.g., "String Handling: Constructors - String Length - Character Extraction – File - Byte Streams.").
 */
function countDashDelimiters(text) {
  const spaced = text.match(/\s+[-–—]\s+|[-–—]\s+|\s+[-–—]/g) || [];
  let unspaced = 0;
  const unspacedMatches = text.matchAll(/([A-Za-z0-9)]+)[-–—]([A-Z][a-zA-Z]*)/g);
  for (const m of unspacedMatches) {
    const left = m[1].toLowerCase();
    if (!COMPOUND_PREFIXES.has(left) && left.length >= 3) {
      unspaced += 1;
    }
  }
  return spaced.length + unspaced;
}

/**
 * Splits a packed dash-delimited syllabus line/paragraph into clean items while preserving
 * legitimate hyphenated compound terms (e.g., "Object-Oriented", "Client-Server", "B-Trees").
 */
function splitDashDelimitedText(text) {
  const sentinel = '\u0000SEP\u0000';
  let normalized = String(text || '');

  // 1. Always split on spaced dashes, dash+space, or space+dash (hyphen, en-dash, em-dash)
  normalized = normalized.replace(/\s+[-–—]\s+|\s+[-–—]|[-–—]\s+/g, sentinel);

  // 2. Also split chained unspaced dashes between non-compound words (e.g., "API-Packages-Cookies")
  let previous;
  let passes = 0;
  do {
    previous = normalized;
    normalized = normalized.replace(/([A-Za-z0-9)]+)[-–—]([A-Z][A-Za-z]*)/g, (full, left, right) => {
      const lowerLeft = left.toLowerCase();
      if (COMPOUND_PREFIXES.has(lowerLeft)) return full;
      if (lowerLeft === 'input' && right.toLowerCase() === 'output') return full;
      if (left.length <= 2 && !/^[A-Z]{2}$/.test(left)) return full;
      return `${left}${sentinel}${right}`;
    });
    passes += 1;
  } while (normalized !== previous && passes < 10);

  return normalized
    .split(sentinel)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Splits a dash segment on sentence-ending periods (e.g., "A Bean Example. Servlets: Life Cycle")
 * without breaking common abbreviations (e.g., "e.g.", "i.e.", "vs.", "etc.", "Dr.").
 */
function splitSentenceTopicBreaks(segment) {
  const abbrSafe = segment.replace(/\b(e\.g|i\.e|etc|vs|dr|mr|mrs|ms|prof|fig|no|st|ch)\.\s+/gi, '$1__DOT__ ');
  const parts = abbrSafe.split(/\.\s+(?=[A-Z])/);
  return parts
    .map((p) => p.replace(/__DOT__/g, '.').replace(/\.$/, '').trim())
    .filter(Boolean);
}

/**
 * Parses inline university syllabus paragraphs like:
 *   "Java Beans: Introduction - Advantages of Beans – Introspection - The JavaBeans API - A Bean Example. Servlets: Life Cycle - Simple Servlet-Servlet API-Packages-Cookies session tracking."
 * Returns structured { topics: [{ title, subtopics }] }.
 */
function parseInlineDashSyllabusBlock(rawParagraph) {
  const dashSegments = splitDashDelimitedText(rawParagraph);
  const tokens = [];

  dashSegments.forEach((seg) => {
    const sentenceParts = splitSentenceTopicBreaks(seg);
    sentenceParts.forEach((part, idx) => {
      const cleaned = part.replace(/\.$/, '').trim();
      if (!cleaned) return;
      tokens.push({ text: cleaned, afterPeriodBreak: idx > 0 });
    });
  });

  const topics = [];
  let currentTopic = null;

  const startTopic = (title) => {
    const cleanTitle = title.replace(/[:;,.\-–—\s]+$/, '').trim().slice(0, 180);
    if (!cleanTitle || cleanTitle.length < 2) return null;
    const found = topics.find((t) => t.title.toLowerCase() === cleanTitle.toLowerCase());
    if (found) {
      currentTopic = found;
      return found;
    }
    const created = { title: cleanTitle, subtopics: [] };
    topics.push(created);
    currentTopic = created;
    return created;
  };

  for (const token of tokens) {
    const text = token.text;

    // Handle tokens containing one or more "Heading: Subtopic" segments
    // e.g. "An Overview of Java: Object Oriented Programming"
    // or "Data Types, Variables, and Arrays: Primitive Types"
    const colonIdx = text.indexOf(':');
    if (colonIdx > 1 && colonIdx < text.length - 1) {
      const left = text.slice(0, colonIdx).trim();
      const right = text.slice(colonIdx + 1).trim();

      // Avoid treating URLs (http:...) or short label codes as topic headings
      if (!/^https?$/i.test(left) && left.length <= 80 && /[A-Za-z]{2,}/.test(left)) {
        const topic = startTopic(left);
        if (topic && right) {
          // If the right side itself has another "Heading: Detail", handle recursively
          const nestedColon = right.indexOf(':');
          if (nestedColon > 1 && nestedColon < 60 && !/^https?$/i.test(right.slice(0, nestedColon))) {
            const subLeft = right.slice(0, nestedColon).trim();
            const subRight = right.slice(nestedColon + 1).trim();
            const nestedTopic = startTopic(subLeft);
            if (nestedTopic && subRight) addUniqueString(nestedTopic.subtopics, subRight);
          } else {
            addUniqueString(topic.subtopics, right);
          }
        }
        continue;
      }
    }

    // Period-separated new topic heading (e.g., "Remote Method Invocation. Introduction to Database Management Systems")
    if (token.afterPeriodBreak) {
      startTopic(text);
      continue;
    }

    if (!currentTopic) {
      startTopic(text);
    } else {
      addUniqueString(currentTopic.subtopics, text);
    }
  }

  return topics;
}

export function makeTopicId() {
  return `topic_${crypto.randomBytes(4).toString('hex')}`;
}

function addOrMergeTopic(unit, { title, subtopics = [], pageNumber, slideNumber, extractionMethod }) {
  const cleanTitle = String(title || '').replace(/\.$/, '').trim().slice(0, 180);
  if (!cleanTitle || cleanTitle.length < 2) return null;

  let existing = unit.topics.find((t) => t.title.toLowerCase() === cleanTitle.toLowerCase());
  if (!existing) {
    existing = {
      topicId: makeTopicId(),
      title: cleanTitle,
      subtopics: [],
      pageRefs: [],
      slideRefs: [],
      extractionMethod,
      uncertain: unit.uncertain,
      facultyEdited: false,
    };
    unit.topics.push(existing);
  }
  addUniqueNumber(existing.pageRefs, pageNumber);
  addUniqueNumber(existing.slideRefs, slideNumber);
  for (const sub of subtopics) {
    addUniqueString(existing.subtopics, sub);
  }
  return existing;
}

function joinWrappedLines(lines) {
  let out = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) {
      out = line;
    } else if (/[-–—]$/.test(out)) {
      // Preserve trailing dash as a clean delimiter before next line
      out = `${out} ${line}`;
    } else {
      out = `${out} ${line}`;
    }
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Normalizes page/slide/pasted text content and deterministically extracts units,
 * unit descriptions, headings, topics, and subtopics across diverse syllabus formats
 * including inline dash- & colon-delimited university syllabi.
 */
export function organizeDocumentContent(pages = []) {
  const units = [];
  const sections = [];
  let currentUnit = null;
  let currentTopic = null;
  let currentHeading = '';
  let uncertainUnitCount = 0;
  let awaitingUnitTitle = false;
  let inFooterSection = false;
  let inPreambleSection = false;
  let inlineParagraphLines = [];
  let inlinePageMeta = null;

  const ensureUnit = ({ label, number = null, title = '', uncertain = false, pageNumber, slideNumber }) => {
    const existing = units.find(
      (u) => u.unitLabel.toLowerCase() === label.toLowerCase() && u.uncertain === uncertain
    );
    if (existing) {
      addUniqueNumber(existing.pageRefs, pageNumber);
      addUniqueNumber(existing.slideRefs, slideNumber);
      return existing;
    }

    const created = {
      unitNumber: number,
      unitLabel: label,
      title: title.trim(),
      description: '',
      pageRefs: [],
      slideRefs: [],
      uncertain,
      needsReview: uncertain,
      topics: [],
    };
    addUniqueNumber(created.pageRefs, pageNumber);
    addUniqueNumber(created.slideRefs, slideNumber);
    if (uncertain) uncertainUnitCount += 1;
    units.push(created);
    return created;
  };

  const flushInlineDashBlock = (targetUnit) => {
    if (inlineParagraphLines.length === 0) return;
    const joined = joinWrappedLines(inlineParagraphLines);
    const meta = inlinePageMeta || { pageNumber: null, slideNumber: null, extractionMethod: EXTRACTION_METHOD.NATIVE, ocrConfidence: null };
    inlineParagraphLines = [];
    inlinePageMeta = null;
    if (!joined) return;

    const unit =
      targetUnit ||
      currentUnit ||
      ensureUnit({
        label: 'Unassigned',
        number: null,
        title: 'Needs unit classification',
        uncertain: true,
        pageNumber: meta.pageNumber,
        slideNumber: meta.slideNumber,
      });

    if (countDashDelimiters(joined) >= 2) {
      const parsedTopics = parseInlineDashSyllabusBlock(joined);
      for (const pt of parsedTopics) {
        currentTopic = addOrMergeTopic(unit, {
          title: pt.title,
          subtopics: pt.subtopics,
          pageNumber: meta.pageNumber,
          slideNumber: meta.slideNumber,
          extractionMethod: meta.extractionMethod,
        });
      }
      // Derive clean unit title if still empty and there is a single umbrella topic
      if (!unit.title && parsedTopics.length === 1) {
        unit.title = parsedTopics[0].title;
      }
      return;
    }

    // Fallback: colon line or semicolon/comma list or description
    const colonMatch = joined.match(COLON_TOPIC_REGEX);
    if (colonMatch && !/^(note|objective|reference|textbook|co\d+)/i.test(colonMatch[1])) {
      const subs = splitSubtopicItems(colonMatch[2]);
      currentTopic = addOrMergeTopic(unit, {
        title: colonMatch[1],
        subtopics: subs.length > 1 || colonMatch[2].length <= 120 ? subs : [],
        pageNumber: meta.pageNumber,
        slideNumber: meta.slideNumber,
        extractionMethod: meta.extractionMethod,
      });
    } else if (joined.includes(';') && unit.topics.length < 30) {
      for (const t of splitTopicsList(joined)) {
        const parenMatch = t.match(PAREN_SUBTOPICS_REGEX);
        if (parenMatch) {
          currentTopic = addOrMergeTopic(unit, {
            title: parenMatch[1],
            subtopics: splitSubtopicItems(parenMatch[2]),
            pageNumber: meta.pageNumber,
            slideNumber: meta.slideNumber,
            extractionMethod: meta.extractionMethod,
          });
        } else {
          currentTopic = addOrMergeTopic(unit, {
            title: t,
            pageNumber: meta.pageNumber,
            slideNumber: meta.slideNumber,
            extractionMethod: meta.extractionMethod,
          });
        }
      }
    } else if (isSyllabusCommaList(joined) && unit.topics.length < 30) {
      for (const t of splitSubtopicItems(joined)) {
        addOrMergeTopic(unit, {
          title: t,
          pageNumber: meta.pageNumber,
          slideNumber: meta.slideNumber,
          extractionMethod: meta.extractionMethod,
        });
      }
    } else if (!unit.description && unit.topics.length === 0 && joined.length >= 20 && joined.length <= 500) {
      unit.description = joined;
    }
  };

  for (const page of pages) {
    const pageNumber = page.pageNumber ?? null;
    const slideNumber = page.slideNumber ?? null;
    const extractionMethod = page.extractionMethod || EXTRACTION_METHOD.NATIVE;
    const ocrConfidence = page.ocrConfidence ?? null;
    const cleanedText = normalizeText(page.text);
    if (!cleanedText) continue;

    const lines = cleanedText.split('\n');
    let bufferedParagraphs = [];

    const flushBuffer = () => {
      if (bufferedParagraphs.length === 0) return;
      const content = bufferedParagraphs.join('\n').trim();
      bufferedParagraphs = [];
      if (!content) return;

      // Do not mix trailing textbook references or course objectives into unit sections
      if (inFooterSection) return;

      // Skip preamble metadata/objective content before UNIT I when building units
      if (!currentUnit && inPreambleSection) {
        return;
      }

      // Skip standalone course title or metadata line right before UNIT I
      if (!currentUnit && isLikelyStandaloneHeading(content)) {
        return;
      }

      const unitRef =
        currentUnit ||
        ensureUnit({
          label: 'Unassigned',
          number: null,
          title: 'Needs unit classification',
          uncertain: true,
          pageNumber,
          slideNumber,
        });

      sections.push({
        unit: unitRef.unitLabel,
        uncertainUnit: unitRef.uncertain,
        topic: currentTopic?.title || '',
        subtopic: '',
        heading: currentHeading || unitRef.title || '',
        content,
        pageNumber,
        slideNumber,
        extractionMethod,
        ocrConfidence,
      });
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (currentUnit && inlineParagraphLines.length > 0) {
          flushInlineDashBlock(currentUnit);
        }
        if (bufferedParagraphs.length > 0 && bufferedParagraphs[bufferedParagraphs.length - 1] !== '') {
          bufferedParagraphs.push('');
        }
        continue;
      }

      // Skip standalone PDF page numbers like "45"
      if (STANDALONE_PAGE_NUMBER_REGEX.test(line)) {
        continue;
      }

      // Detect footer sections (TEXT BOOKS:, REFERENCES:, COURSE OUTCOMES:)
      if (FOOTER_HEADING_REGEX.test(line)) {
        flushInlineDashBlock(currentUnit);
        flushBuffer();
        inFooterSection = true;
        awaitingUnitTitle = false;
        continue;
      }

      // 1. Detect UNIT / MODULE / CHAPTER / PART / SECTION headings (resets footer/preamble state!)
      const unitMatch = line.match(UNIT_HEADING_REGEX);
      if (unitMatch) {
        flushInlineDashBlock(currentUnit);
        // Only flush non-preamble content into Unassigned before first UNIT
        if (!currentUnit && bufferedParagraphs.length > 0 && !inPreambleSection) {
          const cleanedPre = bufferedParagraphs
            .filter((l) => l.trim() && !isLikelyStandaloneHeading(l.trim()) && !HEADER_META_LINE_REGEX.test(l.trim()))
            .join('\n')
            .trim();
          bufferedParagraphs = cleanedPre ? [cleanedPre] : [];
        } else if (!currentUnit && inPreambleSection) {
          bufferedParagraphs = [];
        }
        flushBuffer();
        inFooterSection = false;
        inPreambleSection = false;

        const prefixRaw = unitMatch[1].toUpperCase();
        const prefix = prefixRaw.charAt(0) + prefixRaw.slice(1).toLowerCase();
        const numTokenRaw = unitMatch[2].toUpperCase();
        const numVal = parseUnitNumber(numTokenRaw);
        const unitLabel = WORD_NUMBER_MAP[numTokenRaw]
          ? `${prefix} ${numVal}`
          : `${prefix} ${numTokenRaw}`;
        const restTitle = (unitMatch[3] || unitMatch[4] || '')
          .replace(/^[-–—:.\s]+/, '')
          .replace(/\s*\(\d+\s*(?:hrs?|hours?)\)\s*$/i, '')
          .trim();

        currentUnit = ensureUnit({
          label: unitLabel,
          number: numVal,
          title: restTitle,
          uncertain: false,
          pageNumber,
          slideNumber,
        });
        awaitingUnitTitle = !restTitle;
        currentHeading = restTitle ? `${unitLabel}: ${restTitle}` : unitLabel;
        currentTopic = null;
        continue;
      }

      if (inFooterSection) {
        continue;
      }

      // Detect COURSE OBJECTIVES preamble before UNIT I
      if (!currentUnit && PREAMBLE_HEADING_REGEX.test(line)) {
        inPreambleSection = true;
        continue;
      }

      // Skip metadata lines like "Subject Code: 23UPCSC1C07" or "Credits: 04" before UNIT I
      if (!currentUnit && HEADER_META_LINE_REGEX.test(line)) {
        continue;
      }

      // Skip preamble objective bullets if we're inside COURSE OBJECTIVES
      if (inPreambleSection && !currentUnit) {
        bufferedParagraphs.push(line);
        continue;
      }

      // If previous line was bare "UNIT I" with no title, ONLY treat the next line as unit.title
      // when it is a short standalone title (NO colon, NO dash delimiters, NO semicolons/commas).
      if (
        awaitingUnitTitle &&
        currentUnit &&
        !BULLET_LINE_REGEX.test(line) &&
        !line.includes(':') &&
        !line.includes(';') &&
        countDashDelimiters(line) === 0 &&
        line.length <= 80 &&
        !/[.!?]$/.test(line)
      ) {
        currentUnit.title = line.replace(/\s*\(\d+\s*(?:hrs?|hours?)\)\s*$/i, '').trim();
        currentHeading = `${currentUnit.unitLabel}: ${currentUnit.title}`;
        awaitingUnitTitle = false;
        bufferedParagraphs.push(line);
        continue;
      }
      awaitingUnitTitle = false;

      // 2. Detect explicit markdown headings (from DOCX/PPTX extraction)
      const mdMatch = line.match(MARKDOWN_HEADING_REGEX);
      if (mdMatch) {
        flushInlineDashBlock(currentUnit);
        flushBuffer();
        const headingText = mdMatch[2].trim();
        currentHeading = headingText;

        const targetUnit =
          currentUnit ||
          ensureUnit({
            label: 'Unassigned',
            number: null,
            title: 'Needs unit classification',
            uncertain: true,
            pageNumber,
            slideNumber,
          });
        addUniqueNumber(targetUnit.pageRefs, pageNumber);
        addUniqueNumber(targetUnit.slideRefs, slideNumber);

        currentTopic = addOrMergeTopic(targetUnit, {
          title: headingText,
          pageNumber,
          slideNumber,
          extractionMethod,
        });
        continue;
      }

      // 3. Indented bullet => explicit subtopic under current topic
      const indentedMatch = rawLine.match(INDENTED_BULLET_REGEX);
      if (indentedMatch && currentTopic) {
        flushInlineDashBlock(currentUnit);
        addUniqueString(currentTopic.subtopics, indentedMatch[2]);
        bufferedParagraphs.push(line);
        continue;
      }

      // 4. Standalone heading (ALL CAPS or numbered like "1.2 Relational Algebra")
      if (isLikelyStandaloneHeading(line) && countDashDelimiters(line) === 0) {
        if (!currentUnit) {
          // Defer course title lines (e.g., "ADVANCED JAVA PROGRAMMING") before COURSE OBJECTIVES / UNIT I
          bufferedParagraphs.push(line);
          continue;
        }
        flushInlineDashBlock(currentUnit);
        flushBuffer();
        currentHeading = line;
        if (currentUnit && !currentUnit.title && currentUnit.topics.length === 0) {
          currentUnit.title = line;
        } else {
          currentTopic = addOrMergeTopic(currentUnit, {
            title: line,
            pageNumber,
            slideNumber,
            extractionMethod,
          });
        }
        continue;
      }

      // 5. Bullet / numbered item
      const bulletMatch = line.match(BULLET_LINE_REGEX);
      if (bulletMatch) {
        flushInlineDashBlock(currentUnit);
        const itemText = bulletMatch[1].trim();
        const targetUnit =
          currentUnit ||
          ensureUnit({
            label: 'Unassigned',
            number: null,
            title: 'Needs unit classification',
            uncertain: true,
            pageNumber,
            slideNumber,
          });
        addUniqueNumber(targetUnit.pageRefs, pageNumber);
        addUniqueNumber(targetUnit.slideRefs, slideNumber);

        const colonInner = itemText.match(COLON_TOPIC_REGEX);
        const parenInner = !colonInner ? itemText.match(PAREN_SUBTOPICS_REGEX) : null;

        if (colonInner) {
          currentTopic = addOrMergeTopic(targetUnit, {
            title: colonInner[1],
            subtopics: splitSubtopicItems(colonInner[2]),
            pageNumber,
            slideNumber,
            extractionMethod,
          });
        } else if (parenInner) {
          currentTopic = addOrMergeTopic(targetUnit, {
            title: parenInner[1],
            subtopics: splitSubtopicItems(parenInner[2]),
            pageNumber,
            slideNumber,
            extractionMethod,
          });
        } else if (currentTopic && currentTopic.subtopics.length > 0 && itemText.length <= 160) {
          addUniqueString(currentTopic.subtopics, itemText);
        } else if (itemText.length >= 2 && itemText.length <= 220) {
          currentTopic = addOrMergeTopic(targetUnit, {
            title: itemText,
            pageNumber,
            slideNumber,
            extractionMethod,
          });
        }
        bufferedParagraphs.push(line);
        continue;
      }

      // 6. Regular prose/wrapped syllabus lines inside a unit -> accumulate so wrapped dash/colon blocks parse as ONE coherent unit!
      if (currentUnit) {
        if (!inlinePageMeta) {
          inlinePageMeta = { pageNumber, slideNumber, extractionMethod, ocrConfidence };
        }
        inlineParagraphLines.push(line);
        bufferedParagraphs.push(line);
        continue;
      }

      bufferedParagraphs.push(line);
    }

    flushInlineDashBlock(currentUnit);
    flushBuffer();
  }

  const hasRealUnits = units.some((u) => !u.uncertain);
  const finalUncertainCount = units.filter((u) => u.uncertain).length;
  const needsReview = units.length === 0 || finalUncertainCount > 0;

  return {
    units,
    sections,
    needsReview,
    hasIdentifiedUnits: hasRealUnits,
  };
}

/**
 * Converts a faculty-approved or manually created unit tree into ContentChunk-ready sections
 * so Phase 4 retrieval and blueprint generation work uniformly across upload, paste, and manual syllabi.
 */
export function unitsToSections(units = [], extractionMethod = EXTRACTION_METHOD.MANUAL) {
  const sections = [];
  for (const unit of units) {
    const unitLabel = unit.unitLabel || (unit.unitNumber ? `Unit ${unit.unitNumber}` : 'Unassigned');
    const lines = [];
    if (unit.title) lines.push(`${unitLabel}: ${unit.title}`);
    if (unit.description) lines.push(unit.description);
    for (const topic of unit.topics || []) {
      const subStr = topic.subtopics?.length ? `: ${topic.subtopics.join(', ')}` : '';
      lines.push(`- ${topic.title}${subStr}`);
    }
    const content = lines.join('\n').trim();
    if (!content) continue;

    sections.push({
      unit: unitLabel,
      uncertainUnit: Boolean(unit.uncertain),
      topic: unit.topics?.[0]?.title || '',
      subtopic: '',
      heading: unit.title ? `${unitLabel}: ${unit.title}` : unitLabel,
      content,
      pageNumber: unit.pageRefs?.[0] ?? 1,
      slideNumber: unit.slideRefs?.[0] ?? null,
      extractionMethod,
      ocrConfidence: null,
    });
  }
  return sections;
}
