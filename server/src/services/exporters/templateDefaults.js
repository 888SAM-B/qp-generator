export const BUILTIN_TEMPLATES = Object.freeze([
  {
    id: 'builtin_traditional_university',
    isBuiltin: true,
    templateName: 'Traditional University Format',
    templateType: 'traditional_university',
    description: 'Classic centered serif examination layout with formal section headings and right-aligned marks.',
    layoutConfiguration: {
      marginTop: 52,
      marginBottom: 52,
      marginLeft: 52,
      marginRight: 52,
      questionSpacing: 10,
      sectionSpacing: 18,
      pageBreakBetweenSections: false,
      showBorderBox: false,
      marksAlignment: 'right',
    },
    typographyConfiguration: {
      fontFamily: 'Times',
      fontSize: 10.5,
      headingSize: 13,
      lineSpacing: 1.25,
      sectionHeadingStyle: 'centered_caps',
    },
    headerConfiguration: {
      style: 'classic',
      institutionName: '',
      subHeader: '',
      showExamMetaTable: true,
      showDividerLine: true,
    },
    footerConfiguration: {
      style: 'simple',
      leftText: '',
      showPageNumbers: true,
      showConfidentialTagOnKey: true,
    },
    logoConfiguration: {
      logoUrl: '',
      position: 'left',
      width: 56,
    },
  },
  {
    id: 'builtin_modern_academic',
    isBuiltin: true,
    templateName: 'Modern Academic Format',
    templateType: 'modern_academic',
    description: 'Crisp sans-serif layout with bold shaded section bands and structured metadata grid.',
    layoutConfiguration: {
      marginTop: 46,
      marginBottom: 48,
      marginLeft: 48,
      marginRight: 48,
      questionSpacing: 11,
      sectionSpacing: 18,
      pageBreakBetweenSections: false,
      showBorderBox: false,
      marksAlignment: 'right',
    },
    typographyConfiguration: {
      fontFamily: 'Helvetica',
      fontSize: 10,
      headingSize: 13,
      lineSpacing: 1.3,
      sectionHeadingStyle: 'bold_band',
    },
    headerConfiguration: {
      style: 'modern_banner',
      institutionName: '',
      subHeader: '',
      showExamMetaTable: true,
      showDividerLine: true,
    },
    footerConfiguration: {
      style: 'bordered',
      leftText: '',
      showPageNumbers: true,
      showConfidentialTagOnKey: true,
    },
    logoConfiguration: {
      logoUrl: '',
      position: 'left',
      width: 54,
    },
  },
  {
    id: 'builtin_minimal_exam',
    isBuiltin: true,
    templateName: 'Minimal Examination Format',
    templateType: 'minimal_exam',
    description: 'Clean high-readability print-saver layout ideal for quizzes, mid-terms, and internal assessments.',
    layoutConfiguration: {
      marginTop: 42,
      marginBottom: 42,
      marginLeft: 44,
      marginRight: 44,
      questionSpacing: 8,
      sectionSpacing: 14,
      pageBreakBetweenSections: false,
      showBorderBox: false,
      marksAlignment: 'right',
    },
    typographyConfiguration: {
      fontFamily: 'Helvetica',
      fontSize: 9.5,
      headingSize: 11.5,
      lineSpacing: 1.2,
      sectionHeadingStyle: 'uppercase_underline',
    },
    headerConfiguration: {
      style: 'minimal',
      institutionName: '',
      subHeader: '',
      showExamMetaTable: true,
      showDividerLine: true,
    },
    footerConfiguration: {
      style: 'simple',
      leftText: '',
      showPageNumbers: true,
      showConfidentialTagOnKey: true,
    },
    logoConfiguration: {
      logoUrl: '',
      position: 'none',
      width: 48,
    },
  },
  {
    id: 'builtin_custom_institution',
    isBuiltin: true,
    templateName: 'Custom Institution Format',
    templateType: 'custom_institution',
    description: 'Formal bordered institutional layout with centered logo slot and section page breaks.',
    layoutConfiguration: {
      marginTop: 50,
      marginBottom: 50,
      marginLeft: 50,
      marginRight: 50,
      questionSpacing: 12,
      sectionSpacing: 20,
      pageBreakBetweenSections: true,
      showBorderBox: true,
      marksAlignment: 'right',
    },
    typographyConfiguration: {
      fontFamily: 'Times',
      fontSize: 10.5,
      headingSize: 13.5,
      lineSpacing: 1.3,
      sectionHeadingStyle: 'bold_band',
    },
    headerConfiguration: {
      style: 'classic',
      institutionName: '',
      subHeader: '',
      showExamMetaTable: true,
      showDividerLine: true,
    },
    footerConfiguration: {
      style: 'bordered',
      leftText: '',
      showPageNumbers: true,
      showConfidentialTagOnKey: true,
    },
    logoConfiguration: {
      logoUrl: '',
      position: 'center',
      width: 60,
    },
  },
]);

export function getDefaultTemplate(templateId) {
  if (templateId) {
    const found = BUILTIN_TEMPLATES.find((t) => t.id === templateId || t.templateType === templateId);
    if (found) return found;
  }
  return BUILTIN_TEMPLATES[0];
}

export function formatDurationLabel(minutes) {
  const num = Number(minutes) || 0;
  if (num <= 0) return '—';
  const h = Math.floor(num / 60);
  const m = num % 60;
  if (h && m) return `${h} Hr ${m} Min`;
  if (h) return `${h} Hour${h === 1 ? '' : 's'}`;
  return `${m} Minutes`;
}

export function formatExamDate(dateValue) {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDepartmentHeading(department = '') {
  const trimmed = String(department || '').trim();
  if (!trimmed) return '';
  return /^department\s+of\b/i.test(trimmed)
    ? trimmed.toUpperCase()
    : `DEPARTMENT OF ${trimmed.toUpperCase()}`;
}

/**
 * Normalizes common Unicode mathematical/typography symbols for PDF standard fonts
 * (Helvetica/Times/Courier use WinAnsiEncoding and silently drop unsupported glyphs).
 */
export function normalizeTextForPdf(input = '') {
  return String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u21D2/g, '=>')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00F7/g, '/')
    .replace(/\u00B1/g, '+/-')
    .replace(/\u221E/g, 'inf')
    .replace(/\u2211/g, 'SUM')
    .replace(/\u220F/g, 'PROD')
    .replace(/\u221A/g, 'sqrt')
    .replace(/\u2208/g, 'in')
    .replace(/\u2209/g, 'not in')
    .replace(/\u2282/g, 'subset')
    .replace(/\u222A/g, 'U')
    .replace(/\u2229/g, 'intersect')
    .replace(/\u2200/g, 'for all')
    .replace(/\u2203/g, 'exists')
    .replace(/\u03B1/g, 'alpha')
    .replace(/\u03B2/g, 'beta')
    .replace(/\u03B3/g, 'gamma')
    .replace(/\u03B4/g, 'delta')
    .replace(/\u03B8/g, 'theta')
    .replace(/\u03BB/g, 'lambda')
    .replace(/\u03BC/g, 'mu')
    .replace(/\u03C0/g, 'pi')
    .replace(/\u03C3/g, 'sigma')
    .replace(/\u03C9/g, 'omega')
    .replace(/\u0398/g, 'Theta')
    .replace(/\u03A9/g, 'Omega')
    .replace(/\u0394/g, 'Delta')
    .replace(/\u03A3/g, 'Sigma')
    .replace(/\u00B2/g, '^2')
    .replace(/\u00B3/g, '^3')
    .replace(/\u2248/g, '~=')
    .replace(/\u2261/g, '===');
}

/**
 * Safely fetches an optional logo image URL as a Buffer (HTTPS only, max 2 MB, PNG/JPEG).
 */
export async function fetchLogoBuffer(logoUrl) {
  if (!logoUrl || typeof logoUrl !== 'string') return null;
  if (!logoUrl.startsWith('https://') && !logoUrl.startsWith('http://')) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(logoUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('image/png') && !contentType.includes('image/jpeg') && !contentType.includes('image/jpg')) {
      return null;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return null;
    return { buffer: buf, isPng: contentType.includes('png') };
  } catch {
    return null;
  }
}

export function groupQuestionsBySection(paper, questions = []) {
  const orderedQs = [...questions].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  const snapshotSections = paper?.patternSnapshot?.sections || [];
  const sectionDescMap = paper?.sectionDescriptions || {};

  const sectionOrder = new Map();
  snapshotSections.forEach((sec, idx) => {
    sectionOrder.set(sec.sectionName, {
      order: sec.displayOrder ?? idx,
      instructions: sectionDescMap[sec.sectionId] || sec.instructions || '',
      selectionRule: sec.selectionRule || 'answer_all',
      calculatedMarks: sec.calculatedMarks || null,
    });
  });

  const groupsMap = new Map();
  for (const q of orderedQs) {
    const name = q.sectionName || 'SECTION';
    if (!groupsMap.has(name)) {
      const meta = sectionOrder.get(name) || {
        order: groupsMap.size + 100,
        instructions: sectionDescMap[q.sectionId] || '',
        selectionRule: q.selectionRule || 'answer_all',
        calculatedMarks: null,
      };
      groupsMap.set(name, {
        sectionId: q.sectionId,
        sectionName: name,
        instructions: meta.instructions,
        selectionRule: meta.selectionRule,
        calculatedMarks: meta.calculatedMarks,
        order: meta.order,
        questions: [],
      });
    }
    groupsMap.get(name).questions.push(q);
  }

  return Array.from(groupsMap.values()).sort((a, b) => a.order - b.order);
}
