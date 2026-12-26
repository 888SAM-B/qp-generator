import {
  BLOOM_LEVELS,
  DIFFICULTY_LEVELS,
  PATTERN_VALIDATION_STATUS,
  QUESTION_TYPE_VALUES,
  SELECTION_RULES,
  SELECTION_RULE_VALUES,
} from '../../constants/patterns.js';
import {
  allocateByPercentage,
  calculatePatternMarks,
  roundMarks,
} from './marksCalculator.service.js';

const TOLERANCE = 0.01;

function addIssue(bucket, { code, field, sectionId = null, message }) {
  bucket.push({ code, field, sectionId, message });
}

function validateDistributionBlock({
  entries,
  mode,
  expectedMarks,
  expectedCount,
  label,
  fieldPrefix,
  sectionId = null,
  errors,
  warnings,
}) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }

  for (let i = 0; i < entries.length; i += 1) {
    const val = Number(entries[i].value ?? 0);
    if (!Number.isFinite(val) || val < 0) {
      addIssue(errors, {
        code: 'INVALID_DISTRIBUTION_VALUE',
        field: `${fieldPrefix}[${i}].value`,
        sectionId,
        message: `${label} value for "${entries[i].label || entries[i].key}" cannot be negative.`,
      });
    }
  }

  const sum = roundMarks(entries.reduce((acc, e) => acc + (Number(e.value) || 0), 0));
  if (sum === 0) {
    return null;
  }

  if (mode === 'percentage') {
    if (sum > 100 + TOLERANCE) {
      addIssue(errors, {
        code: 'DISTRIBUTION_EXCEEDS_100',
        field: fieldPrefix,
        sectionId,
        message: `${label} percentages sum to ${sum}%, which exceeds 100%.`,
      });
    } else if (Math.abs(sum - 100) > TOLERANCE) {
      addIssue(errors, {
        code: 'DISTRIBUTION_SUM_MISMATCH',
        field: fieldPrefix,
        sectionId,
        message: `${label} percentages must total 100% (currently ${sum}%).`,
      });
    } else if (expectedMarks > 0) {
      const targetAllocations = allocateByPercentage(
        expectedMarks,
        entries.map((e) => ({
          key: e.key || e.label,
          label: e.label || e.key,
          percentage: Number(e.value) || 0,
        })),
        { step: 1 }
      );

      const hasRoundingDiff = targetAllocations.some(
        (a) => Math.abs(a.targetValue - a.exactValue) > TOLERANCE
      );
      if (hasRoundingDiff) {
        addIssue(warnings, {
          code: 'DISTRIBUTION_ROUNDING_APPLIED',
          field: fieldPrefix,
          sectionId,
          message: `${label} percentage targets required rounding to match ${expectedMarks} whole marks.`,
        });
      }

      return { mode, sum, targets: targetAllocations };
    }
  } else if (mode === 'marks') {
    if (Math.abs(sum - expectedMarks) > TOLERANCE) {
      addIssue(errors, {
        code: 'DISTRIBUTION_MARKS_MISMATCH',
        field: fieldPrefix,
        sectionId,
        message: `${label} marks sum to ${sum}, which does not match expected ${expectedMarks} marks.`,
      });
    }
    return {
      mode,
      sum,
      targets: entries.map((e) => ({
        key: e.key || e.label,
        label: e.label || e.key,
        targetValue: roundMarks(Number(e.value) || 0),
        exactValue: roundMarks(Number(e.value) || 0),
      })),
    };
  } else if (mode === 'count') {
    const hasFraction = entries.some((e) => !Number.isInteger(Number(e.value) || 0));
    if (hasFraction) {
      addIssue(errors, {
        code: 'DISTRIBUTION_NON_INTEGER_COUNT',
        field: fieldPrefix,
        sectionId,
        message: `${label} question counts must be whole numbers.`,
      });
    }
    if (expectedCount > 0 && Math.abs(sum - expectedCount) > TOLERANCE) {
      addIssue(errors, {
        code: 'DISTRIBUTION_COUNT_MISMATCH',
        field: fieldPrefix,
        sectionId,
        message: `${label} question counts sum to ${sum}, which does not match required ${expectedCount} answers.`,
      });
    }
    return {
      mode,
      sum,
      targets: entries.map((e) => ({
        key: e.key || e.label,
        label: e.label || e.key,
        targetValue: Number(e.value) || 0,
        exactValue: Number(e.value) || 0,
      })),
    };
  }

  return null;
}

/**
 * Validates an entire ExaminationPattern deterministically on the backend.
 * Returns { isValid, status, errors, warnings, info, calculatedSummary, distributionTargets }.
 */
export function validateExaminationPattern(pattern = {}, { syllabusUnits = [] } = {}) {
  const errors = [];
  const warnings = [];
  const info = [];
  const distributionTargets = {
    unit: null,
    difficulty: null,
    bloom: null,
    sections: {},
  };

  // 1. General validation
  if (!pattern.patternName || String(pattern.patternName).trim().length < 2) {
    addIssue(errors, {
      code: 'REQUIRED_FIELD',
      field: 'patternName',
      message: 'Pattern name must be at least 2 characters.',
    });
  }

  if (!pattern.examinationTitle || String(pattern.examinationTitle).trim().length < 2) {
    addIssue(errors, {
      code: 'REQUIRED_FIELD',
      field: 'examinationTitle',
      message: 'Examination title is required.',
    });
  }

  if (!pattern.isTemplate && !pattern.subjectId) {
    addIssue(errors, {
      code: 'SUBJECT_REQUIRED',
      field: 'subjectId',
      message: 'Select a subject for this examination pattern (or save it as a standalone template).',
    });
  }

  const duration = Number(pattern.durationMinutes);
  if (!Number.isFinite(duration) || duration <= 0) {
    addIssue(errors, {
      code: 'INVALID_DURATION',
      field: 'durationMinutes',
      message: 'Examination duration must be greater than 0 minutes.',
    });
  }

  const maximumMarks = Number(pattern.maximumMarks);
  if (!Number.isFinite(maximumMarks) || maximumMarks <= 0) {
    addIssue(errors, {
      code: 'INVALID_MAX_MARKS',
      field: 'maximumMarks',
      message: 'Maximum marks must be greater than 0.',
    });
  }

  const sections = Array.isArray(pattern.sections) ? pattern.sections : [];
  if (sections.length === 0) {
    addIssue(errors, {
      code: 'SECTIONS_REQUIRED',
      field: 'sections',
      message: 'Add at least one section to the examination pattern.',
    });
  }

  // 2. Marks calculation
  const calculatedSummary = calculatePatternMarks(pattern);
  const seenSectionIds = new Set();
  const normalizedSyllabusUnits = new Set(
    syllabusUnits.map((u) => String(u.unitLabel || u).trim().toLowerCase()).filter(Boolean)
  );

  // 3. Per-section validation
  sections.forEach((section, index) => {
    const sid = section.sectionId || `section_${index + 1}`;
    const label = section.sectionName?.trim() || `Section ${index + 1}`;
    const breakdown = calculatedSummary.sectionBreakdowns[index];

    if (seenSectionIds.has(sid)) {
      addIssue(errors, {
        code: 'DUPLICATE_SECTION_ID',
        field: `sections[${index}].sectionId`,
        sectionId: sid,
        message: `Duplicate section identifier "${sid}".`,
      });
    }
    seenSectionIds.add(sid);

    if (!section.sectionName || String(section.sectionName).trim().length === 0) {
      addIssue(errors, {
        code: 'SECTION_NAME_REQUIRED',
        field: `sections[${index}].sectionName`,
        sectionId: sid,
        message: `Section ${index + 1} requires a section name (e.g., PART A).`,
      });
    }

    const qTypes = Array.isArray(section.questionTypes) ? section.questionTypes : [];
    if (qTypes.length === 0) {
      addIssue(errors, {
        code: 'QUESTION_TYPE_REQUIRED',
        field: `sections[${index}].questionTypes`,
        sectionId: sid,
        message: `${label}: Select at least one question type.`,
      });
    } else {
      const invalidTypes = qTypes.filter((t) => !QUESTION_TYPE_VALUES.includes(t));
      if (invalidTypes.length > 0) {
        addIssue(errors, {
          code: 'INVALID_QUESTION_TYPE',
          field: `sections[${index}].questionTypes`,
          sectionId: sid,
          message: `${label}: Unsupported question type(s): ${invalidTypes.join(', ')}.`,
        });
      }
    }

    const rule = section.selectionRule || SELECTION_RULES.ANSWER_ALL;
    if (!SELECTION_RULE_VALUES.includes(rule)) {
      addIssue(errors, {
        code: 'INVALID_SELECTION_RULE',
        field: `sections[${index}].selectionRule`,
        sectionId: sid,
        message: `${label}: Unsupported selection rule "${rule}".`,
      });
    }

    const marksCfg = section.marksConfiguration || {};
    const marksMode = marksCfg.mode === 'custom' ? 'custom' : 'uniform';
    const marksPerQuestion = Number(marksCfg.marksPerQuestion ?? 0);
    const perQuestionMarks = Array.isArray(marksCfg.perQuestionMarks)
      ? marksCfg.perQuestionMarks
      : [];

    if (marksMode === 'uniform') {
      if (!Number.isFinite(marksPerQuestion) || marksPerQuestion <= 0) {
        addIssue(errors, {
          code: 'INVALID_MARKS',
          field: `sections[${index}].marksConfiguration.marksPerQuestion`,
          sectionId: sid,
          message: `${label}: Marks per question must be greater than 0.`,
        });
      } else if (!Number.isInteger(marksPerQuestion)) {
        addIssue(warnings, {
          code: 'FRACTIONAL_MARKS',
          field: `sections[${index}].marksConfiguration.marksPerQuestion`,
          sectionId: sid,
          message: `${label}: Uses fractional marks (${marksPerQuestion} per question). Ensure grading rubrics support decimal scores.`,
        });
      }
    } else {
      const expectedCustomCount =
        rule === SELECTION_RULES.EITHER_OR
          ? (section.choiceGroups?.length || Math.floor(Number(section.questionSlots || 0) / 2))
          : Number(section.questionSlots || 0);

      if (perQuestionMarks.length < expectedCustomCount) {
        addIssue(errors, {
          code: 'CUSTOM_MARKS_MISSING',
          field: `sections[${index}].marksConfiguration.perQuestionMarks`,
          sectionId: sid,
          message: `${label}: Provide custom marks for all ${expectedCustomCount} question(s)/group(s).`,
        });
      }
      if (perQuestionMarks.some((m) => !Number.isFinite(Number(m)) || Number(m) <= 0)) {
        addIssue(errors, {
          code: 'INVALID_MARKS',
          field: `sections[${index}].marksConfiguration.perQuestionMarks`,
          sectionId: sid,
          message: `${label}: All custom marks must be greater than 0.`,
        });
      }
      if (rule === SELECTION_RULES.ANSWER_ANY_N) {
        const unique = new Set(perQuestionMarks.map((m) => Number(m)));
        if (unique.size > 1) {
          addIssue(warnings, {
            code: 'NON_UNIFORM_ANY_N',
            field: `sections[${index}].marksConfiguration.perQuestionMarks`,
            sectionId: sid,
            message: `${label}: "Answer Any N" has non-uniform custom marks; students could earn varying totals depending on which questions they choose.`,
          });
        }
      }
    }

    const slots = Number(section.questionSlots ?? 0);
    const reqAns = Number(section.requiredAnswers ?? 0);
    const choiceGroups = Array.isArray(section.choiceGroups) ? section.choiceGroups : [];

    if (rule !== SELECTION_RULES.GROUPED_CHOICE && rule !== SELECTION_RULES.EITHER_OR) {
      if (!Number.isInteger(slots) || slots <= 0) {
        addIssue(errors, {
          code: 'INVALID_QUESTION_COUNT',
          field: `sections[${index}].questionSlots`,
          sectionId: sid,
          message: `${label}: Total question slots must be at least 1.`,
        });
      }
    }

    if (rule === SELECTION_RULES.ANSWER_ANY_N) {
      if (!Number.isInteger(reqAns) || reqAns <= 0) {
        addIssue(errors, {
          code: 'INVALID_REQUIRED_ANSWERS',
          field: `sections[${index}].requiredAnswers`,
          sectionId: sid,
          message: `${label}: Number of questions to answer must be at least 1.`,
        });
      } else if (reqAns > slots) {
        addIssue(errors, {
          code: 'REQUIRED_EXCEEDS_SLOTS',
          field: `sections[${index}].requiredAnswers`,
          sectionId: sid,
          message: `${label}: Required answers (${reqAns}) cannot exceed total displayed questions (${slots}).`,
        });
      } else if (reqAns === slots) {
        addIssue(info, {
          code: 'ANY_N_EQUALS_ALL',
          field: `sections[${index}].selectionRule`,
          sectionId: sid,
          message: `${label}: Required answers equal displayed questions; this behaves like "Answer All".`,
        });
      }
    }

    if (rule === SELECTION_RULES.EITHER_OR) {
      if (choiceGroups.length > 0) {
        const seenGroups = new Set();
        choiceGroups.forEach((g, gi) => {
          const gid = g.groupId || `group_${gi + 1}`;
          if (seenGroups.has(gid)) {
            addIssue(errors, {
              code: 'DUPLICATE_GROUP_ID',
              field: `sections[${index}].choiceGroups[${gi}].groupId`,
              sectionId: sid,
              message: `${label}: Duplicate choice group ID "${gid}".`,
            });
          }
          seenGroups.add(gid);

          const altCount = Number(g.alternativeCount ?? 2);
          if (altCount !== 2) {
            addIssue(errors, {
              code: 'INVALID_EITHER_OR_GROUP',
              field: `sections[${index}].choiceGroups[${gi}].alternativeCount`,
              sectionId: sid,
              message: `${label} (${gid}): Either/Or groups must contain exactly 2 alternatives (a & b).`,
            });
          }
          const gMarks = Number(g.marksPerAnswer ?? marksPerQuestion ?? 0);
          if (!Number.isFinite(gMarks) || gMarks <= 0) {
            addIssue(errors, {
              code: 'INVALID_GROUP_MARKS',
              field: `sections[${index}].choiceGroups[${gi}].marksPerAnswer`,
              sectionId: sid,
              message: `${label} (${gid}): Marks per answer must be greater than 0.`,
            });
          }
        });
      } else {
        if (!Number.isInteger(slots) || slots < 2) {
          addIssue(errors, {
            code: 'INVALID_EITHER_OR_SLOTS',
            field: `sections[${index}].questionSlots`,
            sectionId: sid,
            message: `${label}: Either/Or requires at least 2 displayed alternatives (1 pair).`,
          });
        } else if (slots % 2 !== 0) {
          addIssue(errors, {
            code: 'ODD_EITHER_OR_SLOTS',
            field: `sections[${index}].questionSlots`,
            sectionId: sid,
            message: `${label}: Either/Or requires an even number of displayed alternatives (got ${slots}).`,
          });
        } else if (reqAns > 0 && reqAns !== slots / 2) {
          addIssue(errors, {
            code: 'EITHER_OR_COUNT_MISMATCH',
            field: `sections[${index}].requiredAnswers`,
            sectionId: sid,
            message: `${label}: With ${slots} Either/Or alternatives, required answers must be ${slots / 2} (not ${reqAns}).`,
          });
        }
      }
    }

    if (rule === SELECTION_RULES.GROUPED_CHOICE) {
      if (choiceGroups.length === 0) {
        addIssue(errors, {
          code: 'CHOICE_GROUPS_REQUIRED',
          field: `sections[${index}].choiceGroups`,
          sectionId: sid,
          message: `${label}: Add at least one choice group for "Grouped Choice" rule.`,
        });
      } else {
        const seenGroups = new Set();
        choiceGroups.forEach((g, gi) => {
          const gid = g.groupId || `group_${gi + 1}`;
          if (seenGroups.has(gid)) {
            addIssue(errors, {
              code: 'DUPLICATE_GROUP_ID',
              field: `sections[${index}].choiceGroups[${gi}].groupId`,
              sectionId: sid,
              message: `${label}: Duplicate choice group ID "${gid}".`,
            });
          }
          seenGroups.add(gid);

          const altCount = Number(g.alternativeCount ?? 0);
          const reqInGroup = Number(g.requiredInGroup ?? 0);
          const gMarks = Number(g.marksPerAnswer ?? marksPerQuestion ?? 0);

          if (!Number.isInteger(altCount) || altCount < 2) {
            addIssue(errors, {
              code: 'INVALID_GROUP_ALTERNATIVES',
              field: `sections[${index}].choiceGroups[${gi}].alternativeCount`,
              sectionId: sid,
              message: `${label} (${gid}): Each choice group must have at least 2 alternatives.`,
            });
          }
          if (!Number.isInteger(reqInGroup) || reqInGroup <= 0) {
            addIssue(errors, {
              code: 'INVALID_GROUP_REQUIRED',
              field: `sections[${index}].choiceGroups[${gi}].requiredInGroup`,
              sectionId: sid,
              message: `${label} (${gid}): Required answers in group must be at least 1.`,
            });
          } else if (reqInGroup > altCount) {
            addIssue(errors, {
              code: 'GROUP_REQUIRED_EXCEEDS_ALTERNATIVES',
              field: `sections[${index}].choiceGroups[${gi}].requiredInGroup`,
              sectionId: sid,
              message: `${label} (${gid}): Required answers (${reqInGroup}) cannot exceed alternatives (${altCount}).`,
            });
          }
          if (!Number.isFinite(gMarks) || gMarks <= 0) {
            addIssue(errors, {
              code: 'INVALID_GROUP_MARKS',
              field: `sections[${index}].choiceGroups[${gi}].marksPerAnswer`,
              sectionId: sid,
              message: `${label} (${gid}): Marks per answer must be greater than 0.`,
            });
          }
        });
      }
    }

    // Section-level distributions
    if (section.unitDistribution?.entries?.length > 0) {
      const secUnitResult = validateDistributionBlock({
        entries: section.unitDistribution.entries.map((e) => ({
          key: e.unitLabel,
          label: e.unitLabel,
          value: e.value,
        })),
        mode: section.unitDistribution.mode || 'marks',
        expectedMarks: breakdown.totalMarks,
        expectedCount: breakdown.requiredAnswers,
        label: `${label} unit distribution`,
        fieldPrefix: `sections[${index}].unitDistribution`,
        sectionId: sid,
        errors,
        warnings,
      });

      if (secUnitResult) {
        distributionTargets.sections[sid] = {
          ...(distributionTargets.sections[sid] || {}),
          unit: secUnitResult,
        };
      }

      if (normalizedSyllabusUnits.size > 0) {
        const unmatched = section.unitDistribution.entries
          .map((e) => e.unitLabel)
          .filter((name) => name && !normalizedSyllabusUnits.has(String(name).trim().toLowerCase()));
        if (unmatched.length > 0) {
          addIssue(warnings, {
            code: 'UNIT_NOT_IN_SYLLABUS',
            field: `sections[${index}].unitDistribution`,
            sectionId: sid,
            message: `${label}: Unit(s) not matched in active syllabus: ${unmatched.join(', ')}. Confirm unit names before generation.`,
          });
        }
      }
    }

    if (section.difficultyDistribution?.entries?.length > 0) {
      const secDiffResult = validateDistributionBlock({
        entries: section.difficultyDistribution.entries.map((e) => ({
          key: e.level,
          label: e.level,
          value: e.value,
        })),
        mode: section.difficultyDistribution.mode || 'percentage',
        expectedMarks: breakdown.totalMarks,
        expectedCount: breakdown.requiredAnswers,
        label: `${label} difficulty distribution`,
        fieldPrefix: `sections[${index}].difficultyDistribution`,
        sectionId: sid,
        errors,
        warnings,
      });
      if (secDiffResult) {
        distributionTargets.sections[sid] = {
          ...(distributionTargets.sections[sid] || {}),
          difficulty: secDiffResult,
        };
      }
    }

    if (section.bloomDistribution?.entries?.length > 0) {
      const secBloomResult = validateDistributionBlock({
        entries: section.bloomDistribution.entries.map((e) => ({
          key: e.level,
          label: e.level,
          value: e.value,
        })),
        mode: section.bloomDistribution.mode || 'percentage',
        expectedMarks: breakdown.totalMarks,
        expectedCount: breakdown.requiredAnswers,
        label: `${label} Bloom's distribution`,
        fieldPrefix: `sections[${index}].bloomDistribution`,
        sectionId: sid,
        errors,
        warnings,
      });
      if (secBloomResult) {
        distributionTargets.sections[sid] = {
          ...(distributionTargets.sections[sid] || {}),
          bloom: secBloomResult,
        };
      }
    }

    if (breakdown.displayedQuestions > breakdown.requiredAnswers) {
      addIssue(info, {
        code: 'INTERNAL_CHOICE_INFO',
        field: `sections[${index}]`,
        sectionId: sid,
        message: `${label}: ${breakdown.displayedQuestions} displayed alternatives → ${breakdown.requiredAnswers} required answers (${breakdown.totalMarks} marks).`,
      });
    }
  });

  // 4. Total examination marks consistency
  if (sections.length > 0 && Number.isFinite(maximumMarks) && maximumMarks > 0) {
    if (Math.abs(calculatedSummary.totalMarks - maximumMarks) > TOLERANCE) {
      addIssue(errors, {
        code: 'TOTAL_MARKS_MISMATCH',
        field: 'maximumMarks',
        message: `Calculated section total (${calculatedSummary.totalMarks} marks) does not match configured maximum marks (${maximumMarks}). Adjust section marks or maximum marks.`,
      });
    }
  }

  // 5. Overall paper-level distributions
  if (pattern.unitDistribution?.entries?.length > 0) {
    const unitResult = validateDistributionBlock({
      entries: pattern.unitDistribution.entries.map((e) => ({
        key: e.unitLabel,
        label: e.unitLabel,
        value: e.value,
      })),
      mode: pattern.unitDistribution.mode || 'marks',
      expectedMarks: calculatedSummary.totalMarks || maximumMarks,
      expectedCount: calculatedSummary.totalRequiredAnswers,
      label: 'Overall unit distribution',
      fieldPrefix: 'unitDistribution',
      errors,
      warnings,
    });
    distributionTargets.unit = unitResult;

    if (normalizedSyllabusUnits.size === 0) {
      addIssue(warnings, {
        code: 'SYLLABUS_UNITS_MISSING',
        field: 'unitDistribution',
        message: 'No extracted syllabus units found for this subject. Upload/process a syllabus or verify unit labels manually.',
      });
    } else {
      const unmatched = pattern.unitDistribution.entries
        .map((e) => e.unitLabel)
        .filter((name) => name && !normalizedSyllabusUnits.has(String(name).trim().toLowerCase()));
      if (unmatched.length > 0) {
        addIssue(warnings, {
          code: 'UNIT_NOT_IN_SYLLABUS',
          field: 'unitDistribution',
          message: `Unit(s) not matched in active syllabus: ${unmatched.join(', ')}. Revalidate when reusing templates across subjects.`,
        });
      }
    }
  }

  if (pattern.difficultyDistribution?.entries?.length > 0) {
    const invalidLevels = pattern.difficultyDistribution.entries.filter(
      (e) => !DIFFICULTY_LEVELS.includes(e.level)
    );
    if (invalidLevels.length > 0) {
      addIssue(errors, {
        code: 'INVALID_DIFFICULTY_LEVEL',
        field: 'difficultyDistribution',
        message: `Invalid difficulty level(s): ${invalidLevels.map((e) => e.level).join(', ')}.`,
      });
    } else {
      distributionTargets.difficulty = validateDistributionBlock({
        entries: pattern.difficultyDistribution.entries.map((e) => ({
          key: e.level,
          label: e.level,
          value: e.value,
        })),
        mode: pattern.difficultyDistribution.mode || 'percentage',
        expectedMarks: calculatedSummary.totalMarks || maximumMarks,
        expectedCount: calculatedSummary.totalRequiredAnswers,
        label: 'Difficulty distribution',
        fieldPrefix: 'difficultyDistribution',
        errors,
        warnings,
      });
    }
  }

  if (pattern.bloomDistribution?.entries?.length > 0) {
    const invalidBlooms = pattern.bloomDistribution.entries.filter(
      (e) => !BLOOM_LEVELS.includes(e.level)
    );
    if (invalidBlooms.length > 0) {
      addIssue(errors, {
        code: 'INVALID_BLOOM_LEVEL',
        field: 'bloomDistribution',
        message: `Invalid Bloom's level(s): ${invalidBlooms.map((e) => e.level).join(', ')}.`,
      });
    } else {
      distributionTargets.bloom = validateDistributionBlock({
        entries: pattern.bloomDistribution.entries.map((e) => ({
          key: e.level,
          label: e.level,
          value: e.value,
        })),
        mode: pattern.bloomDistribution.mode || 'percentage',
        expectedMarks: calculatedSummary.totalMarks || maximumMarks,
        expectedCount: calculatedSummary.totalRequiredAnswers,
        label: "Bloom's Taxonomy distribution",
        fieldPrefix: 'bloomDistribution',
        errors,
        warnings,
      });
    }
  }

  const isValid = errors.length === 0;
  return {
    isValid,
    status: isValid ? PATTERN_VALIDATION_STATUS.VALID : PATTERN_VALIDATION_STATUS.INVALID,
    errors,
    warnings,
    info,
    calculatedSummary,
    distributionTargets,
    checkedAt: new Date().toISOString(),
  };
}
