import {
  BLOOM_LEVELS,
  DIFFICULTY_LEVELS,
  SELECTION_RULES,
} from '../../constants/patterns.js';
import { GENERATION_MODES } from '../../constants/generation.js';
import {
  allocateByPercentage,
  roundMarks,
} from '../validation/marksCalculator.service.js';
import { validateExaminationPattern } from '../validation/patternValidator.service.js';

function expandDistributionPool({ distribution, totalCount, totalMarks, fallbackItems }) {
  const entries = distribution?.entries || [];
  if (entries.length === 0 || totalCount <= 0) {
    return Array.from({ length: totalCount }, (_, i) => fallbackItems[i % fallbackItems.length]);
  }

  const mode = distribution.mode || 'percentage';
  let counts = [];

  if (mode === 'count') {
    counts = entries.map((e) => ({
      key: e.level || e.unitLabel,
      count: Math.max(0, Math.round(Number(e.value) || 0)),
    }));
  } else if (mode === 'marks') {
    const sumMarks = entries.reduce((s, e) => s + (Number(e.value) || 0), 0);
    const asPct = entries.map((e) => ({
      key: e.level || e.unitLabel,
      percentage: sumMarks > 0 ? ((Number(e.value) || 0) / sumMarks) * 100 : 0,
    }));
    counts = allocateByPercentage(totalCount, asPct, { step: 1 }).map((a) => ({
      key: a.key,
      count: Math.max(0, Math.round(a.targetValue)),
    }));
  } else {
    // percentage
    const asPct = entries.map((e) => ({
      key: e.level || e.unitLabel,
      percentage: Number(e.value) || 0,
    }));
    counts = allocateByPercentage(totalCount, asPct, { step: 1 }).map((a) => ({
      key: a.key,
      count: Math.max(0, Math.round(a.targetValue)),
    }));
  }

  const pool = [];
  for (const item of counts) {
    for (let i = 0; i < item.count; i += 1) {
      pool.push(item.key);
    }
  }

  while (pool.length < totalCount) {
    pool.push(fallbackItems[pool.length % fallbackItems.length]);
  }

  // Spread values evenly (interleave) so consecutive questions don't cluster on one unit/difficulty
  const buckets = new Map();
  for (const val of pool.slice(0, totalCount)) {
    if (!buckets.has(val)) buckets.set(val, []);
    buckets.get(val).push(val);
  }
  const interleaved = [];
  while (interleaved.length < totalCount) {
    let added = false;
    for (const arr of buckets.values()) {
      if (arr.length > 0) {
        interleaved.push(arr.shift());
        added = true;
      }
    }
    if (!added) break;
  }

  return interleaved;
}

function buildUnitPool({ patternUnitDistribution, syllabusUnits, requiredSlots }) {
  const unitLabelsFromSyllabus = syllabusUnits.map((u) => u.unitLabel);
  const configuredEntries = patternUnitDistribution?.entries || [];

  if (requiredSlots.length === 0) return [];

  // Prefer marks-aware greedy assignment when unitDistribution is explicitly configured by marks
  if (configuredEntries.length > 0 && patternUnitDistribution.mode === 'marks') {
    const remainingMarks = configuredEntries.map((e) => ({
      unitLabel: e.unitLabel,
      remaining: roundMarks(Number(e.value) || 0),
    }));

    // Assign heaviest question slots first (first-fit decreasing) for accurate marks matching
    const indexedSlots = requiredSlots.map((slot, idx) => ({ idx, marks: slot.marks }));
    indexedSlots.sort((a, b) => b.marks - a.marks || a.idx - b.idx);

    const assigned = new Array(requiredSlots.length);
    for (const s of indexedSlots) {
      remainingMarks.sort((a, b) => b.remaining - a.remaining);
      assigned[s.idx] = remainingMarks[0].unitLabel;
      remainingMarks[0].remaining = roundMarks(remainingMarks[0].remaining - s.marks);
    }
    return assigned;
  }

  const fallbackUnits =
    configuredEntries.length > 0
      ? configuredEntries.map((e) => e.unitLabel)
      : unitLabelsFromSyllabus.length > 0
        ? unitLabelsFromSyllabus
        : ['General'];

  return expandDistributionPool({
    distribution: patternUnitDistribution,
    totalCount: requiredSlots.length,
    totalMarks: requiredSlots.reduce((s, r) => s + r.marks, 0),
    fallbackItems: fallbackUnits,
  });
}

function pickTopicForUnit(unitObj, cursorMap) {
  if (!unitObj || !Array.isArray(unitObj.topics) || unitObj.topics.length === 0) {
    return { topic: unitObj?.title || '', subtopics: [] };
  }
  const key = unitObj.unitLabel.toLowerCase();
  const idx = cursorMap.get(key) || 0;
  const chosen = unitObj.topics[idx % unitObj.topics.length];
  cursorMap.set(key, idx + 1);
  return {
    topic: chosen.title || '',
    subtopics: Array.isArray(chosen.subtopics) ? chosen.subtopics.slice(0, 8) : [],
  };
}

/**
 * Deterministic Blueprint Engine.
 * Derives an immutable slot-by-slot generation contract from a validated ExaminationPattern
 * and approved syllabus units. AI NEVER chooses marks, counts, sections, or choice rules.
 */
export function buildGenerationBlueprint({
  pattern,
  syllabusUnits = [],
  mode = GENERATION_MODES.SYLLABUS,
}) {
  const validation = validateExaminationPattern(pattern, { syllabusUnits });
  if (!validation.isValid) {
    return {
      isValid: false,
      errors: validation.errors,
      warnings: validation.warnings,
      blueprint: [],
      summary: null,
    };
  }

  const unitLookup = new Map(
    syllabusUnits.map((u) => [String(u.unitLabel || '').trim().toLowerCase(), u])
  );
  const topicCursors = new Map();

  const sections = [...(pattern.sections || [])].sort(
    (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
  );

  // 1. Expand sections into structural slots (including Either/Or & Grouped Choices)
  const rawSlots = [];
  let nextQuestionNumber = 1;

  for (const section of sections) {
    const rule = section.selectionRule || SELECTION_RULES.ANSWER_ALL;
    const qTypes =
      Array.isArray(section.questionTypes) && section.questionTypes.length > 0
        ? section.questionTypes
        : ['short_answer'];
    const marksCfg = section.marksConfiguration || {};
    const uniformMarks = Number(marksCfg.marksPerQuestion ?? 0);
    const customMarks = Array.isArray(marksCfg.perQuestionMarks) ? marksCfg.perQuestionMarks : [];

    if (rule === SELECTION_RULES.ANSWER_ALL || rule === SELECTION_RULES.ANSWER_ANY_N) {
      const count = Number(section.questionSlots) || 0;
      const required = rule === SELECTION_RULES.ANSWER_ALL ? count : Number(section.requiredAnswers) || count;

      for (let i = 0; i < count; i += 1) {
        const qNum = nextQuestionNumber;
        nextQuestionNumber += 1;
        const slotMarks =
          marksCfg.mode === 'custom' && Number.isFinite(Number(customMarks[i]))
            ? Number(customMarks[i])
            : uniformMarks;

        rawSlots.push({
          slotId: `${section.sectionId}_q${qNum}`,
          sectionId: section.sectionId,
          sectionName: section.sectionName,
          questionNumber: qNum,
          displayLabel: String(qNum),
          choiceGroupId: null,
          alternativeTag: null,
          selectionRule: rule,
          questionType: qTypes[i % qTypes.length],
          marks: roundMarks(slotMarks),
          questionFormatHint: section.questionFormatHint || '',
          answerStyleHint: section.answerStyleHint || '',
          // For answer_any_n, only the first `required` count toward answerable unit/marks targets
          countsTowardTotal: i < required,
        });
      }
    } else if (rule === SELECTION_RULES.EITHER_OR) {
      const groups =
        Array.isArray(section.choiceGroups) && section.choiceGroups.length > 0
          ? section.choiceGroups
          : Array.from(
              { length: Math.floor((Number(section.questionSlots) || 0) / 2) },
              (_, gi) => ({
                groupId: `${section.sectionId}_grp_${gi + 1}`,
                label: `Group ${gi + 1}`,
                alternativeCount: 2,
                requiredInGroup: 1,
                marksPerAnswer:
                  marksCfg.mode === 'custom' && Number.isFinite(Number(customMarks[gi]))
                    ? Number(customMarks[gi])
                    : uniformMarks,
              })
            );

      for (const grp of groups) {
        const qNum = nextQuestionNumber;
        nextQuestionNumber += 1;
        const groupMarks = roundMarks(Number(grp.marksPerAnswer ?? uniformMarks) || 0);
        const tags = ['a', 'b'];

        for (let ai = 0; ai < 2; ai += 1) {
          const tag = tags[ai];
          rawSlots.push({
            slotId: `${section.sectionId}_q${qNum}_${tag}`,
            sectionId: section.sectionId,
            sectionName: section.sectionName,
            questionNumber: qNum,
            displayLabel: `${qNum}(${tag})`,
            choiceGroupId: grp.groupId,
            alternativeTag: tag,
            selectionRule: rule,
            questionType: qTypes[(qNum + ai) % qTypes.length],
            marks: groupMarks,
            questionFormatHint: section.questionFormatHint || '',
            answerStyleHint: section.answerStyleHint || '',
            // Count marks ONLY ONCE per Either/Or group (never double-count!)
            countsTowardTotal: ai === 0,
            preferredUnitLabels: Array.isArray(grp.unitLabels) ? grp.unitLabels : [],
          });
        }
      }
    } else if (rule === SELECTION_RULES.GROUPED_CHOICE) {
      const groups = Array.isArray(section.choiceGroups) ? section.choiceGroups : [];
      for (const grp of groups) {
        const altCount = Number(grp.alternativeCount) || 2;
        const reqInGroup = Number(grp.requiredInGroup) || 1;
        const groupMarks = roundMarks(Number(grp.marksPerAnswer ?? uniformMarks) || 0);
        const qNum = nextQuestionNumber;
        nextQuestionNumber += 1;

        for (let ai = 0; ai < altCount; ai += 1) {
          const tag = String.fromCharCode(97 + ai);
          rawSlots.push({
            slotId: `${section.sectionId}_q${qNum}_${tag}`,
            sectionId: section.sectionId,
            sectionName: section.sectionName,
            questionNumber: qNum,
            displayLabel: `${qNum}(${tag})`,
            choiceGroupId: grp.groupId,
            alternativeTag: tag,
            selectionRule: rule,
            questionType: qTypes[(qNum + ai) % qTypes.length],
            marks: groupMarks,
            questionFormatHint: section.questionFormatHint || '',
            answerStyleHint: section.answerStyleHint || '',
            countsTowardTotal: ai < reqInGroup,
            preferredUnitLabels: Array.isArray(grp.unitLabels) ? grp.unitLabels : [],
          });
        }
      }
    }
  }

  // 2. Allocate Unit, Difficulty, and Bloom's level to the answerable (countsTowardTotal) slots
  const primarySlots = rawSlots.filter((s) => s.countsTowardTotal);
  const unitPool = buildUnitPool({
    patternUnitDistribution: pattern.unitDistribution,
    syllabusUnits,
    requiredSlots: primarySlots,
  });

  const difficultyPool = expandDistributionPool({
    distribution: pattern.difficultyDistribution,
    totalCount: primarySlots.length,
    totalMarks: validation.calculatedSummary.totalMarks,
    fallbackItems: ['easy', 'medium', 'hard'],
  });

  const bloomPool = expandDistributionPool({
    distribution: pattern.bloomDistribution,
    totalCount: primarySlots.length,
    totalMarks: validation.calculatedSummary.totalMarks,
    fallbackItems: BLOOM_LEVELS,
  });

  // Assign primary slots first, and pair Either/Or alternative (b) with same unit/difficulty/bloom or balanced syllabus unit
  const groupAssignedUnit = new Map();
  let primaryCursor = 0;

  const blueprint = rawSlots.map((slot) => {
    let unitLabel;
    let difficulty;
    let bloomLevel;

    if (slot.countsTowardTotal) {
      unitLabel =
        (slot.preferredUnitLabels?.length > 0 ? slot.preferredUnitLabels[0] : null) ||
        unitPool[primaryCursor] ||
        syllabusUnits[0]?.unitLabel ||
        'General';
      difficulty = DIFFICULTY_LEVELS.includes(difficultyPool[primaryCursor])
        ? difficultyPool[primaryCursor]
        : 'medium';
      bloomLevel = BLOOM_LEVELS.includes(bloomPool[primaryCursor])
        ? bloomPool[primaryCursor]
        : 'understand';
      if (slot.choiceGroupId) {
        groupAssignedUnit.set(slot.choiceGroupId, { unitLabel, difficulty, bloomLevel });
      }
      primaryCursor += 1;
    } else if (slot.choiceGroupId && groupAssignedUnit.has(slot.choiceGroupId)) {
      const sibling = groupAssignedUnit.get(slot.choiceGroupId);
      unitLabel =
        slot.preferredUnitLabels?.length > 1
          ? slot.preferredUnitLabels[1]
          : sibling.unitLabel;
      difficulty = sibling.difficulty;
      bloomLevel = sibling.bloomLevel;
    } else {
      const fallbackUnits =
        syllabusUnits.length > 0
          ? syllabusUnits.map((u) => u.unitLabel)
          : ['General'];
      unitLabel = fallbackUnits[slot.questionNumber % fallbackUnits.length];
      difficulty = DIFFICULTY_LEVELS[slot.questionNumber % DIFFICULTY_LEVELS.length];
      bloomLevel = BLOOM_LEVELS[slot.questionNumber % BLOOM_LEVELS.length];
    }

    const unitObj = unitLookup.get(String(unitLabel).trim().toLowerCase()) || null;
    const { topic, subtopics } = pickTopicForUnit(unitObj, topicCursors);

    return {
      slotId: slot.slotId,
      sectionId: slot.sectionId,
      sectionName: slot.sectionName,
      questionNumber: slot.questionNumber,
      displayLabel: slot.displayLabel,
      choiceGroupId: slot.choiceGroupId,
      alternativeTag: slot.alternativeTag,
      selectionRule: slot.selectionRule,
      questionType: slot.questionType,
      marks: slot.marks,
      unit: unitLabel,
      unitNumber: unitObj?.unitNumber ?? null,
      topic,
      subtopics,
      difficulty,
      bloomLevel,
      questionFormatHint: slot.questionFormatHint,
      answerStyleHint: slot.answerStyleHint,
      countsTowardTotal: slot.countsTowardTotal,
    };
  });

  // 3. Deterministic summary breakdown (using countsTowardTotal ONLY so optional/Either-Or marks aren't double-counted!)
  const unitAllocation = {};
  const difficultyAllocation = { easy: 0, medium: 0, hard: 0 };
  const bloomAllocation = {};
  const sectionAllocation = {};

  for (const slot of blueprint) {
    if (!sectionAllocation[slot.sectionId]) {
      sectionAllocation[slot.sectionId] = {
        sectionId: slot.sectionId,
        sectionName: slot.sectionName,
        selectionRule: slot.selectionRule,
        displayedQuestions: 0,
        requiredAnswers: 0,
        sectionMarks: 0,
      };
    }
    sectionAllocation[slot.sectionId].displayedQuestions += 1;

    if (!slot.countsTowardTotal) continue;

    sectionAllocation[slot.sectionId].requiredAnswers += 1;
    sectionAllocation[slot.sectionId].sectionMarks = roundMarks(
      sectionAllocation[slot.sectionId].sectionMarks + slot.marks
    );

    if (!unitAllocation[slot.unit]) {
      unitAllocation[slot.unit] = { unit: slot.unit, count: 0, marks: 0 };
    }
    unitAllocation[slot.unit].count += 1;
    unitAllocation[slot.unit].marks = roundMarks(unitAllocation[slot.unit].marks + slot.marks);

    difficultyAllocation[slot.difficulty] = (difficultyAllocation[slot.difficulty] || 0) + 1;
    bloomAllocation[slot.bloomLevel] = (bloomAllocation[slot.bloomLevel] || 0) + 1;
  }

  return {
    isValid: true,
    errors: [],
    warnings: validation.warnings,
    mode,
    blueprint,
    summary: {
      totalDisplayedQuestions: blueprint.length,
      totalRequiredAnswers: primarySlots.length,
      totalMarks: validation.calculatedSummary.totalMarks,
      answerableMarks: roundMarks(primarySlots.reduce((s, r) => s + r.marks, 0)),
      sections: Object.values(sectionAllocation),
      units: Object.values(unitAllocation),
      difficulty: difficultyAllocation,
      bloom: bloomAllocation,
    },
  };
}
