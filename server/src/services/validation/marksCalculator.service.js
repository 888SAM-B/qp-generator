import { SELECTION_RULES } from '../../constants/patterns.js';

export function roundMarks(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Deterministic largest-remainder rounding to distribute `total` cleanly across weighted items
 * while guaranteeing the allocated values sum exactly to `total`.
 */
export function allocateByPercentage(total, items, { step = 1 } = {}) {
  const safeTotal = roundMarks(total);
  if (!Array.isArray(items) || items.length === 0 || safeTotal <= 0) {
    return items.map((item) => ({ ...item, targetValue: 0, exactValue: 0 }));
  }

  const unitsTotal = Math.round(safeTotal / step);
  const raw = items.map((item) => {
    const pct = Number(item.percentage) || 0;
    const exactValue = (safeTotal * pct) / 100;
    const exactUnits = (unitsTotal * pct) / 100;
    const floorUnits = Math.floor(exactUnits);
    return {
      item,
      exactValue: roundMarks(exactValue),
      floorUnits,
      remainder: exactUnits - floorUnits,
    };
  });

  const floorSum = raw.reduce((sum, r) => sum + r.floorUnits, 0);
  let remaining = unitsTotal - floorSum;

  const indexed = raw.map((entry, index) => ({ ...entry, index }));
  if (remaining > 0) {
    indexed.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    for (let i = 0; i < indexed.length && remaining > 0; i += 1) {
      indexed[i].floorUnits += 1;
      remaining -= 1;
    }
  } else if (remaining < 0) {
    indexed.sort((a, b) => a.remainder - b.remainder || a.index - b.index);
    for (let i = 0; i < indexed.length && remaining < 0; i += 1) {
      if (indexed[i].floorUnits > 0) {
        indexed[i].floorUnits -= 1;
        remaining += 1;
      }
    }
  }

  indexed.sort((a, b) => a.index - b.index);
  return indexed.map((entry) => ({
    ...entry.item,
    exactValue: entry.exactValue,
    targetValue: roundMarks(entry.floorUnits * step),
  }));
}

/**
 * Computes deterministic section marks from selection rule, marksConfiguration, and choiceGroups.
 * NEVER double-counts Either/Or or Grouped Choice alternatives.
 */
export function calculateSectionMarks(section = {}) {
  const rule = section.selectionRule || SELECTION_RULES.ANSWER_ALL;
  const marksCfg = section.marksConfiguration || {};
  const mode = marksCfg.mode === 'custom' ? 'custom' : 'uniform';
  const uniformMarks = Number(marksCfg.marksPerQuestion ?? section.marksPerQuestion ?? 0);
  const perQuestionMarks = Array.isArray(marksCfg.perQuestionMarks)
    ? marksCfg.perQuestionMarks.map((v) => Number(v))
    : [];
  const rawSlots = Number(section.questionSlots ?? 0);
  const rawRequired = Number(section.requiredAnswers ?? 0);
  const choiceGroups = Array.isArray(section.choiceGroups) ? section.choiceGroups : [];

  let displayedQuestions = rawSlots;
  let requiredAnswers = rawRequired;
  let totalMarks = 0;
  let choiceGroupSummaries = [];

  if (rule === SELECTION_RULES.ANSWER_ALL) {
    displayedQuestions = rawSlots;
    requiredAnswers = rawSlots;
    if (mode === 'custom' && perQuestionMarks.length > 0) {
      totalMarks = perQuestionMarks
        .slice(0, Math.max(0, rawSlots))
        .reduce((sum, m) => sum + (Number.isFinite(m) ? m : 0), 0);
    } else {
      totalMarks = rawSlots * (Number.isFinite(uniformMarks) ? uniformMarks : 0);
    }
  } else if (rule === SELECTION_RULES.ANSWER_ANY_N) {
    displayedQuestions = rawSlots;
    requiredAnswers = rawRequired;
    if (mode === 'custom' && perQuestionMarks.length > 0) {
      // Take the first `requiredAnswers` values as baseline; validator warns if non-uniform
      const validMarks = perQuestionMarks.slice(0, Math.max(0, rawSlots));
      const sliceForRequired = validMarks.slice(0, Math.max(0, requiredAnswers));
      totalMarks = sliceForRequired.reduce((sum, m) => sum + (Number.isFinite(m) ? m : 0), 0);
    } else {
      totalMarks = rawRequired * (Number.isFinite(uniformMarks) ? uniformMarks : 0);
    }
  } else if (rule === SELECTION_RULES.EITHER_OR) {
    if (choiceGroups.length > 0) {
      displayedQuestions = choiceGroups.reduce(
        (sum, g) => sum + Number(g.alternativeCount ?? 2),
        0
      );
      requiredAnswers = choiceGroups.length;
      choiceGroupSummaries = choiceGroups.map((g, idx) => {
        const altCount = Number(g.alternativeCount ?? 2);
        const groupMarks = Number(
          g.marksPerAnswer ?? (mode === 'custom' ? perQuestionMarks[idx] : uniformMarks) ?? 0
        );
        return {
          groupId: g.groupId || `group_${idx + 1}`,
          label: g.label || `Group ${idx + 1}`,
          alternativeCount: altCount,
          requiredInGroup: 1,
          marksPerAnswer: roundMarks(groupMarks),
          groupTotalMarks: roundMarks(groupMarks),
        };
      });
      totalMarks = choiceGroupSummaries.reduce((sum, g) => sum + g.groupTotalMarks, 0);
    } else {
      // Derive pairs from questionSlots (even number of displayed alternatives => slots / 2 required)
      displayedQuestions = rawSlots;
      const derivedGroups = Math.floor(Math.max(0, rawSlots) / 2);
      requiredAnswers = rawRequired > 0 ? rawRequired : derivedGroups;
      if (mode === 'custom' && perQuestionMarks.length > 0) {
        totalMarks = perQuestionMarks
          .slice(0, derivedGroups)
          .reduce((sum, m) => sum + (Number.isFinite(m) ? m : 0), 0);
      } else {
        totalMarks = derivedGroups * (Number.isFinite(uniformMarks) ? uniformMarks : 0);
      }
      choiceGroupSummaries = Array.from({ length: derivedGroups }, (_, idx) => {
        const groupMarks =
          mode === 'custom' && Number.isFinite(perQuestionMarks[idx])
            ? perQuestionMarks[idx]
            : uniformMarks;
        return {
          groupId: `group_${idx + 1}`,
          label: `Choice Group ${idx + 1}`,
          alternativeCount: 2,
          requiredInGroup: 1,
          marksPerAnswer: roundMarks(groupMarks),
          groupTotalMarks: roundMarks(groupMarks),
        };
      });
    }
  } else if (rule === SELECTION_RULES.GROUPED_CHOICE) {
    if (choiceGroups.length > 0) {
      displayedQuestions = choiceGroups.reduce(
        (sum, g) => sum + Number(g.alternativeCount ?? 0),
        0
      );
      requiredAnswers = choiceGroups.reduce(
        (sum, g) => sum + Number(g.requiredInGroup ?? 1),
        0
      );
      choiceGroupSummaries = choiceGroups.map((g, idx) => {
        const altCount = Number(g.alternativeCount ?? 0);
        const reqInGroup = Number(g.requiredInGroup ?? 1);
        const groupMarks = Number(g.marksPerAnswer ?? uniformMarks ?? 0);
        const groupTotal = reqInGroup * groupMarks;
        return {
          groupId: g.groupId || `group_${idx + 1}`,
          label: g.label || `Group ${idx + 1}`,
          alternativeCount: altCount,
          requiredInGroup: reqInGroup,
          marksPerAnswer: roundMarks(groupMarks),
          groupTotalMarks: roundMarks(groupTotal),
        };
      });
      totalMarks = choiceGroupSummaries.reduce((sum, g) => sum + g.groupTotalMarks, 0);
    } else {
      displayedQuestions = rawSlots;
      requiredAnswers = rawRequired;
      totalMarks = 0;
    }
  }

  return {
    sectionId: section.sectionId || '',
    sectionName: section.sectionName || '',
    selectionRule: rule,
    displayedQuestions,
    requiredAnswers,
    marksPerQuestion: mode === 'uniform' ? roundMarks(uniformMarks) : null,
    marksMode: mode,
    totalMarks: roundMarks(totalMarks),
    choiceGroupCount: choiceGroupSummaries.length,
    choiceGroupSummaries,
  };
}

/**
 * Computes deterministic total marks across all sections of an examination pattern.
 */
export function calculatePatternMarks(pattern = {}) {
  const sections = Array.isArray(pattern.sections) ? pattern.sections : [];
  const sectionBreakdowns = sections.map((section) => calculateSectionMarks(section));

  const totalDisplayedQuestions = sectionBreakdowns.reduce(
    (sum, s) => sum + s.displayedQuestions,
    0
  );
  const totalRequiredAnswers = sectionBreakdowns.reduce(
    (sum, s) => sum + s.requiredAnswers,
    0
  );
  const totalMarks = roundMarks(
    sectionBreakdowns.reduce((sum, s) => sum + s.totalMarks, 0)
  );

  return {
    sectionBreakdowns,
    totalSections: sections.length,
    totalDisplayedQuestions,
    totalRequiredAnswers,
    totalMarks,
  };
}
