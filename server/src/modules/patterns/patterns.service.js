import { ExaminationPattern } from '../../models/ExaminationPattern.model.js';
import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ERROR_CODES } from '../../constants/roles.js';
import { PATTERN_VALIDATION_STATUS } from '../../constants/patterns.js';
import { validateExaminationPattern } from '../../services/validation/patternValidator.service.js';
import { ApiError } from '../../utils/ApiError.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function resolveSubjectAndSyllabusUnits(ownerId, subjectId, syllabusDocumentId) {
  let subject = null;
  let syllabusDoc = null;
  let syllabusUnits = [];

  if (subjectId) {
    subject = await Subject.findOne({ _id: subjectId, ownerId });
    if (!subject) {
      throw ApiError.notFound('Selected subject was not found or is inaccessible.');
    }

    if (syllabusDocumentId) {
      syllabusDoc = await DocumentModel.findOne({
        _id: syllabusDocumentId,
        ownerId,
        subjectId: subject._id,
        documentType: 'syllabus',
      }).select('approvedUnits extractedUnits syllabusStatus hasFacultyEdits processingStatus sourceType title');
    } else {
      syllabusDoc = await DocumentModel.findOne({
        ownerId,
        subjectId: subject._id,
        documentType: 'syllabus',
        isActive: true,
      }).select('approvedUnits extractedUnits syllabusStatus hasFacultyEdits processingStatus sourceType title');
    }

    // Faculty-approved / edited syllabus is ALWAYS the source of truth over raw extraction
    const effectiveUnits =
      syllabusDoc?.approvedUnits?.length > 0
        ? syllabusDoc.approvedUnits
        : syllabusDoc?.extractedUnits || [];

    if (effectiveUnits.length > 0) {
      syllabusUnits = effectiveUnits.map((u) => ({
        unitNumber: u.unitNumber ?? null,
        unitLabel: u.unitLabel,
        title: u.title || '',
        description: u.description || '',
        topics: (u.topics || []).map((t) => t.title),
      }));
    }
  }

  return { subject, syllabusDoc, syllabusUnits };
}

function mergeCalculatedSectionFields(sections = [], sectionBreakdowns = []) {
  const ordered = sections
    .map((sec, idx) => {
      const b = sectionBreakdowns[idx] || {
        displayedQuestions: 0,
        requiredAnswers: 0,
        totalMarks: 0,
        choiceGroupCount: 0,
      };
      return {
        ...sec,
        displayOrder: Number.isFinite(sec.displayOrder) ? sec.displayOrder : idx,
        calculatedMarks: {
          displayedQuestions: b.displayedQuestions,
          requiredAnswers: b.requiredAnswers,
          totalMarks: b.totalMarks,
          choiceGroupCount: b.choiceGroupCount,
        },
      };
    })
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((sec, idx) => ({ ...sec, displayOrder: idx }));

  return ordered;
}

export async function dryRunValidatePattern(ownerId, payload) {
  const { subject, syllabusDoc, syllabusUnits } = await resolveSubjectAndSyllabusUnits(
    ownerId,
    payload.subjectId,
    payload.syllabusDocumentId
  );

  const normalizedPayload = {
    ...payload,
    subjectName: payload.subjectName || subject?.name || '',
    subjectCode: payload.subjectCode || subject?.code || '',
    department: payload.department || subject?.department || '',
    semester: payload.semester || subject?.semester || '',
  };

  const result = validateExaminationPattern(normalizedPayload, { syllabusUnits });
  return {
    ...result,
    syllabusContext: {
      documentId: syllabusDoc ? String(syllabusDoc._id) : null,
      title: syllabusDoc?.title || null,
      processingStatus: syllabusDoc?.processingStatus || null,
      syllabusStatus: syllabusDoc?.syllabusStatus || null,
      sourceType: syllabusDoc?.sourceType || null,
      sourceOfTruth:
        syllabusDoc?.approvedUnits?.length > 0
          ? 'approved'
          : syllabusDoc?.extractedUnits?.length > 0
            ? 'extracted'
            : 'none',
      units: syllabusUnits,
    },
  };
}

export async function createPattern(ownerId, payload) {
  const { subject, syllabusDoc, syllabusUnits } = await resolveSubjectAndSyllabusUnits(
    ownerId,
    payload.subjectId,
    payload.syllabusDocumentId
  );

  const mergedPayload = {
    ...payload,
    subjectName: payload.subjectName || subject?.name || '',
    subjectCode: (payload.subjectCode || subject?.code || '').toUpperCase(),
    department: payload.department || subject?.department || '',
    semester: payload.semester || subject?.semester || '',
    institutionName: payload.institutionName || subject?.defaultInstitution || '',
    syllabusDocumentId: syllabusDoc?._id || payload.syllabusDocumentId || null,
  };

  const validation = validateExaminationPattern(mergedPayload, { syllabusUnits });
  const enrichedSections = mergeCalculatedSectionFields(
    mergedPayload.sections,
    validation.calculatedSummary.sectionBreakdowns
  );

  const pattern = await ExaminationPattern.create({
    ...mergedPayload,
    ownerId,
    sections: enrichedSections,
    calculatedTotalMarks: validation.calculatedSummary.totalMarks,
    totalDisplayedQuestions: validation.calculatedSummary.totalDisplayedQuestions,
    totalRequiredAnswers: validation.calculatedSummary.totalRequiredAnswers,
    validationStatus: validation.status,
    validationResults: {
      isValid: validation.isValid,
      errors: validation.errors,
      warnings: validation.warnings,
      info: validation.info,
      distributionTargets: validation.distributionTargets,
      checkedAt: new Date(),
    },
    isActive: false,
    lastUsedAt: new Date(),
  });

  return pattern.toJSON();
}

export async function listPatterns(ownerId, query) {
  const { subjectId, isTemplate, validationStatus, search, page, limit } = query;
  const filter = { ownerId };

  if (subjectId) filter.subjectId = subjectId;
  if (isTemplate !== undefined) filter.isTemplate = isTemplate;
  if (validationStatus) filter.validationStatus = validationStatus;
  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { patternName: safeRegex },
      { examinationTitle: safeRegex },
      { subjectCode: safeRegex },
      { subjectName: safeRegex },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ExaminationPattern.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('subjectId', 'name code department semester'),
    ExaminationPattern.countDocuments(filter),
  ]);

  const patterns = items.map((doc) => {
    const json = doc.toJSON();
    if (doc.subjectId && typeof doc.subjectId === 'object' && doc.subjectId.code) {
      json.subject = {
        id: String(doc.subjectId._id),
        name: doc.subjectId.name,
        code: doc.subjectId.code,
        department: doc.subjectId.department,
        semester: doc.subjectId.semester,
      };
      json.subjectId = String(doc.subjectId._id);
    }
    return json;
  });

  return {
    patterns,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listTemplates(ownerId, query = {}) {
  return listPatterns(ownerId, {
    ...query,
    isTemplate: true,
    page: query.page || 1,
    limit: query.limit || 50,
  });
}

export async function getPatternById(ownerId, patternId) {
  const doc = await ExaminationPattern.findOne({ _id: patternId, ownerId }).populate(
    'subjectId',
    'name code department semester defaultInstitution'
  );
  if (!doc) {
    throw ApiError.notFound('Examination pattern not found.');
  }

  const json = doc.toJSON();
  if (doc.subjectId && typeof doc.subjectId === 'object' && doc.subjectId.code) {
    json.subject = {
      id: String(doc.subjectId._id),
      name: doc.subjectId.name,
      code: doc.subjectId.code,
      department: doc.subjectId.department,
      semester: doc.subjectId.semester,
      defaultInstitution: doc.subjectId.defaultInstitution || '',
    };
    json.subjectId = String(doc.subjectId._id);
  }
  return json;
}

export async function updatePattern(ownerId, patternId, updates) {
  const doc = await ExaminationPattern.findOne({ _id: patternId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Examination pattern not found.');
  }

  const nextSubjectId = updates.subjectId !== undefined ? updates.subjectId : doc.subjectId;
  const nextSyllabusId =
    updates.syllabusDocumentId !== undefined ? updates.syllabusDocumentId : doc.syllabusDocumentId;

  const { subject, syllabusDoc, syllabusUnits } = await resolveSubjectAndSyllabusUnits(
    ownerId,
    nextSubjectId,
    nextSyllabusId
  );

  const merged = {
    ...doc.toObject(),
    ...updates,
    subjectId: nextSubjectId,
    syllabusDocumentId: syllabusDoc?._id || nextSyllabusId || null,
    subjectName: updates.subjectName ?? (updates.subjectId !== undefined ? subject?.name || '' : doc.subjectName),
    subjectCode: (updates.subjectCode ?? (updates.subjectId !== undefined ? subject?.code || '' : doc.subjectCode)).toUpperCase(),
    department: updates.department ?? (updates.subjectId !== undefined ? subject?.department || '' : doc.department),
    semester: updates.semester ?? (updates.subjectId !== undefined ? subject?.semester || '' : doc.semester),
  };

  const validation = validateExaminationPattern(merged, { syllabusUnits });
  const enrichedSections = mergeCalculatedSectionFields(
    merged.sections || [],
    validation.calculatedSummary.sectionBreakdowns
  );

  const editableFields = [
    'subjectId',
    'syllabusDocumentId',
    'patternName',
    'examinationTitle',
    'institutionName',
    'department',
    'subjectName',
    'subjectCode',
    'semester',
    'academicYear',
    'examinationType',
    'examinationDate',
    'durationMinutes',
    'maximumMarks',
    'generalInstructions',
    'unitDistribution',
    'difficultyDistribution',
    'bloomDistribution',
    'isTemplate',
  ];

  for (const field of editableFields) {
    if (merged[field] !== undefined) {
      doc[field] = merged[field];
    }
  }

  doc.sections = enrichedSections;
  doc.calculatedTotalMarks = validation.calculatedSummary.totalMarks;
  doc.totalDisplayedQuestions = validation.calculatedSummary.totalDisplayedQuestions;
  doc.totalRequiredAnswers = validation.calculatedSummary.totalRequiredAnswers;
  doc.validationStatus = validation.status;
  doc.validationResults = {
    isValid: validation.isValid,
    errors: validation.errors,
    warnings: validation.warnings,
    info: validation.info,
    distributionTargets: validation.distributionTargets,
    checkedAt: new Date(),
  };

  // Automatically deactivate if an edit introduced blocking validation errors
  if (!validation.isValid && doc.isActive) {
    doc.isActive = false;
  }
  doc.lastUsedAt = new Date();

  await doc.save();
  return getPatternById(ownerId, doc._id);
}

export async function deletePattern(ownerId, patternId) {
  const deleted = await ExaminationPattern.findOneAndDelete({ _id: patternId, ownerId });
  if (!deleted) {
    throw ApiError.notFound('Examination pattern not found.');
  }
  return { deletedId: String(deleted._id) };
}

export async function duplicatePattern(ownerId, patternId, options = {}) {
  const source = await ExaminationPattern.findOne({ _id: patternId, ownerId });
  if (!source) {
    throw ApiError.notFound('Examination pattern not found.');
  }

  const targetSubjectId =
    options.subjectId !== undefined ? options.subjectId : source.subjectId;
  const isTemplate =
    options.isTemplate !== undefined ? options.isTemplate : false;

  const { subject, syllabusDoc, syllabusUnits } = await resolveSubjectAndSyllabusUnits(
    ownerId,
    targetSubjectId,
    targetSubjectId && String(targetSubjectId) === String(source.subjectId)
      ? source.syllabusDocumentId
      : null
  );

  const src = source.toObject();
  const payload = {
    subjectId: targetSubjectId || null,
    syllabusDocumentId: syllabusDoc?._id || null,
    sourceTemplateId: source.isTemplate ? source._id : source.sourceTemplateId,
    patternName: options.patternName || `${source.patternName} (Copy)`,
    examinationTitle: src.examinationTitle,
    institutionName: subject?.defaultInstitution || src.institutionName,
    department: subject?.department || src.department,
    subjectName: subject?.name || src.subjectName,
    subjectCode: (subject?.code || src.subjectCode || '').toUpperCase(),
    semester: subject?.semester || src.semester,
    academicYear: src.academicYear,
    examinationType: src.examinationType,
    examinationDate: null,
    durationMinutes: src.durationMinutes,
    maximumMarks: src.maximumMarks,
    generalInstructions: src.generalInstructions,
    sections: src.sections,
    unitDistribution: src.unitDistribution,
    difficultyDistribution: src.difficultyDistribution,
    bloomDistribution: src.bloomDistribution,
    isTemplate,
  };

  // Always revalidate against the target subject's syllabus units
  const validation = validateExaminationPattern(payload, { syllabusUnits });
  const enrichedSections = mergeCalculatedSectionFields(
    payload.sections,
    validation.calculatedSummary.sectionBreakdowns
  );

  const created = await ExaminationPattern.create({
    ...payload,
    ownerId,
    sections: enrichedSections,
    calculatedTotalMarks: validation.calculatedSummary.totalMarks,
    totalDisplayedQuestions: validation.calculatedSummary.totalDisplayedQuestions,
    totalRequiredAnswers: validation.calculatedSummary.totalRequiredAnswers,
    validationStatus: validation.status,
    validationResults: {
      isValid: validation.isValid,
      errors: validation.errors,
      warnings: validation.warnings,
      info: validation.info,
      distributionTargets: validation.distributionTargets,
      checkedAt: new Date(),
    },
    isActive: false,
    lastUsedAt: new Date(),
  });

  return getPatternById(ownerId, created._id);
}

export async function saveAsTemplate(ownerId, patternId, options = {}) {
  return duplicatePattern(ownerId, patternId, {
    patternName: options.patternName,
    isTemplate: true,
    subjectId: null,
  });
}

export async function activatePattern(ownerId, patternId) {
  const doc = await ExaminationPattern.findOne({ _id: patternId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Examination pattern not found.');
  }

  // Always revalidate fresh on activation (never trust stale validationStatus!)
  const { syllabusUnits } = await resolveSubjectAndSyllabusUnits(
    ownerId,
    doc.subjectId,
    doc.syllabusDocumentId
  );

  const validation = validateExaminationPattern(doc.toObject(), { syllabusUnits });
  doc.calculatedTotalMarks = validation.calculatedSummary.totalMarks;
  doc.totalDisplayedQuestions = validation.calculatedSummary.totalDisplayedQuestions;
  doc.totalRequiredAnswers = validation.calculatedSummary.totalRequiredAnswers;
  doc.validationStatus = validation.status;
  doc.validationResults = {
    isValid: validation.isValid,
    errors: validation.errors,
    warnings: validation.warnings,
    info: validation.info,
    distributionTargets: validation.distributionTargets,
    checkedAt: new Date(),
  };

  if (!validation.isValid || validation.status !== PATTERN_VALIDATION_STATUS.VALID) {
    doc.isActive = false;
    await doc.save();
    throw new ApiError(
      400,
      'Cannot activate an invalid examination pattern. Resolve all blocking validation errors first.',
      ERROR_CODES.VALIDATION_ERROR,
      validation.errors
    );
  }

  doc.isActive = true;
  doc.lastUsedAt = new Date();
  await doc.save();

  return getPatternById(ownerId, doc._id);
}
