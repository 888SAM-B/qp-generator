import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  ACTIVE_PROCESSING_STATUSES,
  DOCUMENT_TYPES,
  ERROR_CODES,
  EXTRACTION_METHOD,
  EXTRACTION_STATUS,
  PROCESSING_STATUS,
  SYLLABUS_SOURCE_TYPES,
  SYLLABUS_STATUS,
  UPLOAD_STATUS,
} from '../../constants/roles.js';
import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ContentChunk } from '../../models/ContentChunk.model.js';
import {
  deleteCloudinaryResource,
  generateSignedDownloadUrl,
  isCloudinaryConfigured,
  safeCleanupResource,
  uploadDocumentBuffer,
} from '../../services/storage/cloudinary.service.js';
import { computeSha256, validateUploadedFile } from '../../services/storage/fileValidation.service.js';
import {
  enqueueDocumentProcessing,
  isDocumentScheduled,
} from '../../services/document-intel/processingQueue.service.js';
import { syncSubjectDocumentStats } from '../../services/document-intel/processingPipeline.service.js';
import {
  makeTopicId,
  organizeDocumentContent,
  unitsToSections,
} from '../../services/document-intel/contentOrganizer.service.js';
import { buildContentChunks } from '../../services/document-intel/contentChunker.service.js';
import { ApiError } from '../../utils/ApiError.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDisplayTitle(explicitTitle, originalFilename) {
  if (explicitTitle && explicitTitle.trim()) return explicitTitle.trim();
  return originalFilename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || originalFilename;
}

async function assertSubjectOwnership(ownerId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }
  return subject;
}

function attachSignedUrl(docJson) {
  if (!isCloudinaryConfigured() || !docJson.cloudinaryPublicId) {
    return { ...docJson, signedDownloadUrl: null, signedDownloadExpiresInSeconds: null };
  }
  try {
    const signedDownloadUrl = generateSignedDownloadUrl({
      publicId: docJson.cloudinaryPublicId,
      resourceType: docJson.cloudinaryResourceType,
      deliveryType: docJson.cloudinaryDeliveryType,
      format: docJson.cloudinaryFormat,
      ttlSeconds: env.CLOUDINARY_SIGNED_URL_TTL_SECONDS,
      attachment: true,
    });
    return {
      ...docJson,
      signedDownloadUrl,
      signedDownloadExpiresInSeconds: env.CLOUDINARY_SIGNED_URL_TTL_SECONDS,
    };
  } catch (err) {
    logger.warn({ err, docId: docJson.id }, 'Could not generate signed download URL');
    return { ...docJson, signedDownloadUrl: null, signedDownloadExpiresInSeconds: null };
  }
}

export async function uploadDocument({ ownerId, file, body }) {
  const subject = await assertSubjectOwnership(ownerId, body.subjectId);

  const maxSizeBytes = (env.MAX_UPLOAD_FILE_SIZE_MB || 25) * 1024 * 1024;
  const validatedFile = await validateUploadedFile(file, { maxSizeBytes });

  let documentToReplace = null;
  if (body.replaceDocumentId) {
    documentToReplace = await DocumentModel.findOne({
      _id: body.replaceDocumentId,
      ownerId,
      subjectId: subject._id,
    });
    if (!documentToReplace) {
      throw ApiError.notFound('Document to replace was not found.');
    }
  }

  // Active syllabus safeguard: prevent silently activating duplicate syllabi
  const shouldBeActive = Boolean(body.setActive);
  let activeSyllabusToDeactivate = null;

  if (body.documentType === DOCUMENT_TYPES.SYLLABUS && shouldBeActive) {
    const excludeIds = documentToReplace ? [documentToReplace._id] : [];
    const existingActive = await DocumentModel.findOne({
      ownerId,
      subjectId: subject._id,
      documentType: DOCUMENT_TYPES.SYLLABUS,
      isActive: true,
      _id: { $nin: excludeIds },
    });

    if (existingActive) {
      if (!body.confirmReplaceActive) {
        throw new ApiError(
          409,
          `An active syllabus ("${existingActive.title}") already exists for ${subject.code}. Confirm replacement to activate the new syllabus, or upload it as inactive.`,
          ERROR_CODES.ACTIVE_SYLLABUS_EXISTS,
          {
            existingActiveSyllabus: {
              id: String(existingActive._id),
              title: existingActive.title,
              originalFilename: existingActive.originalFilename,
              uploadedAt: existingActive.createdAt,
            },
          }
        );
      }
      activeSyllabusToDeactivate = existingActive;
    }
  }

  // Upload privately to Cloudinary BEFORE creating DB record
  const uploadedAsset = await uploadDocumentBuffer({
    buffer: file.buffer,
    ownerId,
    subjectId: subject._id,
    documentType: body.documentType,
    originalFilename: validatedFile.originalFilename,
    extension: validatedFile.extension,
  });

  const title = buildDisplayTitle(body.title, validatedFile.originalFilename);

  let createdDoc;
  try {
    if (activeSyllabusToDeactivate) {
      activeSyllabusToDeactivate.isActive = false;
      await activeSyllabusToDeactivate.save();
    }

    createdDoc = await DocumentModel.create({
      ownerId,
      subjectId: subject._id,
      title,
      documentType: body.documentType,
      originalFilename: validatedFile.originalFilename,
      extension: validatedFile.extension,
      mimeType: validatedFile.mimeType,
      fileSize: validatedFile.fileSize,
      checksumSha256: validatedFile.checksumSha256,
      cloudinaryPublicId: uploadedAsset.publicId,
      cloudinaryResourceType: uploadedAsset.resourceType,
      cloudinaryDeliveryType: uploadedAsset.deliveryType,
      cloudinaryFormat: uploadedAsset.format,
      cloudinaryFolder: uploadedAsset.folder,
      cloudinaryVersion: uploadedAsset.version,
      secureAccessRef: uploadedAsset.secureAccessRef,
      uploadStatus: UPLOAD_STATUS.UPLOADED,
      processingStatus: PROCESSING_STATUS.QUEUED,
      extractionStatus: EXTRACTION_STATUS.PENDING,
      processingStageMessage: 'Uploaded and queued for text extraction',
      isActive: shouldBeActive,
      statusHistory: [
        { status: PROCESSING_STATUS.UPLOADED, message: 'Stored securely in Cloudinary', at: new Date() },
        { status: PROCESSING_STATUS.QUEUED, message: 'Queued for extraction pipeline', at: new Date() },
      ],
    });
  } catch (dbErr) {
    // Clean up newly uploaded Cloudinary asset if DB persistence fails
    await safeCleanupResource(uploadedAsset);
    if (activeSyllabusToDeactivate) {
      await DocumentModel.findByIdAndUpdate(activeSyllabusToDeactivate._id, {
        $set: { isActive: true },
      }).catch(() => {});
    }
    throw dbErr;
  }

  // If replacing an existing document, clean up the replaced record, chunks, and storage asset
  if (documentToReplace) {
    await ContentChunk.deleteMany({ documentId: documentToReplace._id, ownerId });
    await DocumentModel.deleteOne({ _id: documentToReplace._id, ownerId });
    await safeCleanupResource({
      publicId: documentToReplace.cloudinaryPublicId,
      resourceType: documentToReplace.cloudinaryResourceType,
      deliveryType: documentToReplace.cloudinaryDeliveryType,
    });
  }

  await syncSubjectDocumentStats(subject._id, ownerId);

  // Schedule asynchronous background extraction using in-memory buffer shortcut
  enqueueDocumentProcessing(createdDoc._id, { buffer: file.buffer });

  return attachSignedUrl(createdDoc.toJSON());
}

export async function listDocuments(ownerId, query) {
  const { subjectId, documentType, processingStatus, isActive, search, page, limit } = query;
  const filter = { ownerId };

  if (subjectId) filter.subjectId = subjectId;
  if (documentType) filter.documentType = documentType;
  if (processingStatus) filter.processingStatus = processingStatus;
  if (isActive !== undefined) filter.isActive = isActive;
  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: safeRegex }, { originalFilename: safeRegex }];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    DocumentModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('subjectId', 'name code department semester'),
    DocumentModel.countDocuments(filter),
  ]);

  const documents = items.map((doc) => {
    const raw = doc.toJSON();
    // Preserve populated subject summary when present
    if (doc.subjectId && typeof doc.subjectId === 'object' && doc.subjectId.code) {
      raw.subject = {
        id: String(doc.subjectId._id),
        name: doc.subjectId.name,
        code: doc.subjectId.code,
        department: doc.subjectId.department,
        semester: doc.subjectId.semester,
      };
      raw.subjectId = String(doc.subjectId._id);
    }
    return raw;
  });

  return {
    documents,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getDocumentById(ownerId, documentId) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId }).populate(
    'subjectId',
    'name code department semester'
  );
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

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

  return attachSignedUrl(json);
}

export async function getDocumentStatus(ownerId, documentId) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId }).select(
    'title documentType uploadStatus processingStatus extractionStatus extractionMethod processingStageMessage processingError processingAttempts processingStartedAt processingCompletedAt statusHistory pageCount slideCount extractionMeta warnings updatedAt'
  );
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }
  return {
    id: String(doc._id),
    title: doc.title,
    documentType: doc.documentType,
    uploadStatus: doc.uploadStatus,
    processingStatus: doc.processingStatus,
    extractionStatus: doc.extractionStatus,
    extractionMethod: doc.extractionMethod,
    processingStageMessage: doc.processingStageMessage,
    processingError: doc.processingError,
    processingAttempts: doc.processingAttempts,
    processingStartedAt: doc.processingStartedAt,
    processingCompletedAt: doc.processingCompletedAt,
    statusHistory: doc.statusHistory,
    pageCount: doc.pageCount,
    slideCount: doc.slideCount,
    extractionMeta: doc.extractionMeta,
    warnings: doc.warnings,
    updatedAt: doc.updatedAt,
  };
}

function normalizeFacultyUnits(units = [], defaultMethod = EXTRACTION_METHOD.MANUAL) {
  return units.map((u, idx) => ({
    unitNumber: u.unitNumber !== undefined ? u.unitNumber : idx + 1,
    unitLabel: String(u.unitLabel || `Unit ${idx + 1}`).trim(),
    title: String(u.title || '').trim(),
    description: String(u.description || '').trim(),
    pageRefs: Array.isArray(u.pageRefs) ? u.pageRefs : [],
    slideRefs: Array.isArray(u.slideRefs) ? u.slideRefs : [],
    uncertain: false,
    needsReview: false,
    topics: (u.topics || []).map((t) => ({
      topicId: t.topicId || makeTopicId(),
      title: String(t.title || '').trim(),
      subtopics: Array.isArray(t.subtopics)
        ? t.subtopics.map((s) => String(s).trim()).filter(Boolean)
        : [],
      pageRefs: Array.isArray(t.pageRefs) ? t.pageRefs : [],
      slideRefs: Array.isArray(t.slideRefs) ? t.slideRefs : [],
      extractionMethod: t.extractionMethod || defaultMethod,
      uncertain: false,
      facultyEdited: true,
    })),
  }));
}

async function resolveActiveSyllabusGuard({ ownerId, subject, setActive, confirmReplaceActive, excludeIds = [] }) {
  if (!setActive) return null;
  const existingActive = await DocumentModel.findOne({
    ownerId,
    subjectId: subject._id,
    documentType: DOCUMENT_TYPES.SYLLABUS,
    isActive: true,
    _id: { $nin: excludeIds },
  });

  if (existingActive && !confirmReplaceActive) {
    throw new ApiError(
      409,
      `An active syllabus ("${existingActive.title}") already exists for ${subject.code}. Confirm replacement to activate the new syllabus, or save it as inactive.`,
      ERROR_CODES.ACTIVE_SYLLABUS_EXISTS,
      {
        existingActiveSyllabus: {
          id: String(existingActive._id),
          title: existingActive.title,
          originalFilename: existingActive.originalFilename,
          uploadedAt: existingActive.createdAt,
        },
      }
    );
  }
  return existingActive;
}

async function rebuildChunksFromUnits({ doc, units, extractionMethod }) {
  const sections = unitsToSections(units, extractionMethod);
  const chunks = buildContentChunks({
    sections,
    ownerId: doc.ownerId,
    subjectId: doc.subjectId,
    documentId: doc._id,
    documentType: doc.documentType,
  });

  await ContentChunk.deleteMany({ documentId: doc._id, ownerId: doc.ownerId });
  if (chunks.length > 0) {
    await ContentChunk.insertMany(chunks, { ordered: true });
  }
  return chunks.length;
}

export async function createPastedSyllabus({ ownerId, body }) {
  const subject = await assertSubjectOwnership(ownerId, body.subjectId);
  const activeToDeactivate = await resolveActiveSyllabusGuard({
    ownerId,
    subject,
    setActive: body.setActive,
    confirmReplaceActive: body.confirmReplaceActive,
  });

  const rawText = String(body.rawText || '').trim();
  const organized = organizeDocumentContent([
    {
      pageNumber: 1,
      slideNumber: null,
      text: rawText,
      charCount: rawText.replace(/\s+/g, '').length,
      extractionMethod: EXTRACTION_METHOD.NATIVE,
      ocrConfidence: null,
    },
  ]);

  const warnings = [];
  if (organized.needsReview) {
    warnings.push(
      organized.hasIdentifiedUnits
        ? 'Some pasted content could not be assigned to a unit and is marked "Unassigned" for review.'
        : 'No standard unit headings (e.g., UNIT I, MODULE 1, CHAPTER 1) were detected. Please review and organize units below.'
    );
  }

  if (activeToDeactivate) {
    activeToDeactivate.isActive = false;
    await activeToDeactivate.save();
  }

  const now = new Date();
  const doc = await DocumentModel.create({
    ownerId,
    subjectId: subject._id,
    title: body.title.trim(),
    documentType: DOCUMENT_TYPES.SYLLABUS,
    sourceType: SYLLABUS_SOURCE_TYPES.PASTE,
    originalFilename: `${body.title.trim().replace(/[^a-zA-Z0-9-_ ]+/g, '').slice(0, 80) || 'pasted-syllabus'}.txt`,
    extension: 'txt',
    mimeType: 'text/plain',
    fileSize: Buffer.byteLength(rawText, 'utf8'),
    checksumSha256: computeSha256(Buffer.from(rawText, 'utf8')),
    rawInputText: rawText,
    cloudinaryPublicId: '',
    cloudinaryResourceType: 'raw',
    cloudinaryDeliveryType: 'authenticated',
    uploadStatus: UPLOAD_STATUS.UPLOADED,
    processingStatus: PROCESSING_STATUS.COMPLETED,
    extractionStatus: EXTRACTION_STATUS.COMPLETED,
    extractionMethod: EXTRACTION_METHOD.NATIVE,
    syllabusStatus: SYLLABUS_STATUS.NEEDS_REVIEW,
    hasFacultyEdits: false,
    processingStageMessage: 'Parsed pasted syllabus text — ready for review',
    processingAttempts: 1,
    processingStartedAt: now,
    processingCompletedAt: now,
    extractedUnits: organized.units,
    approvedUnits: [],
    warnings,
    isActive: Boolean(body.setActive),
    statusHistory: [
      { status: PROCESSING_STATUS.UPLOADED, message: 'Syllabus text submitted', at: now },
      { status: PROCESSING_STATUS.ORGANIZING, message: 'Parsed units, topics, and subtopics', at: now },
      { status: PROCESSING_STATUS.COMPLETED, message: 'Ready for faculty review and approval', at: now },
    ],
  });

  const chunks = buildContentChunks({
    sections: organized.sections,
    ownerId: doc.ownerId,
    subjectId: doc.subjectId,
    documentId: doc._id,
    documentType: doc.documentType,
  });
  if (chunks.length > 0) {
    await ContentChunk.insertMany(chunks, { ordered: true });
  }

  doc.extractionMeta = {
    charCount: rawText.replace(/\s+/g, '').length,
    wordCount: rawText.split(/\s+/).filter(Boolean).length,
    chunkCount: chunks.length,
    isScannedPdf: false,
    ocrApplied: false,
    ocrPagesProcessed: 0,
    ocrFailedPages: [],
    ocrAverageConfidence: null,
    mixedNativeAndOcr: false,
    needsReview: true,
    pdfMetadata: { title: '', author: '', subject: '', creator: '' },
    extractorVersion: '2.1.0',
    processedAt: now,
  };
  await doc.save();
  await syncSubjectDocumentStats(subject._id, ownerId);

  return doc.toJSON();
}

export async function createManualSyllabus({ ownerId, body }) {
  const subject = await assertSubjectOwnership(ownerId, body.subjectId);
  const activeToDeactivate = await resolveActiveSyllabusGuard({
    ownerId,
    subject,
    setActive: body.setActive,
    confirmReplaceActive: body.confirmReplaceActive,
  });

  const normalizedUnits = normalizeFacultyUnits(body.units, EXTRACTION_METHOD.MANUAL);
  const now = new Date();
  const isApproved = Boolean(body.approveImmediately);

  if (activeToDeactivate) {
    activeToDeactivate.isActive = false;
    await activeToDeactivate.save();
  }

  const doc = await DocumentModel.create({
    ownerId,
    subjectId: subject._id,
    title: body.title.trim(),
    documentType: DOCUMENT_TYPES.SYLLABUS,
    sourceType: SYLLABUS_SOURCE_TYPES.MANUAL,
    originalFilename: 'manual-syllabus.json',
    extension: 'manual',
    mimeType: 'application/json',
    fileSize: Buffer.byteLength(JSON.stringify(normalizedUnits), 'utf8'),
    cloudinaryPublicId: '',
    cloudinaryResourceType: 'raw',
    cloudinaryDeliveryType: 'authenticated',
    uploadStatus: UPLOAD_STATUS.UPLOADED,
    processingStatus: PROCESSING_STATUS.COMPLETED,
    extractionStatus: EXTRACTION_STATUS.COMPLETED,
    extractionMethod: EXTRACTION_METHOD.MANUAL,
    syllabusStatus: isApproved ? SYLLABUS_STATUS.APPROVED : SYLLABUS_STATUS.NEEDS_REVIEW,
    hasFacultyEdits: true,
    approvedAt: isApproved ? now : null,
    approvedBy: isApproved ? ownerId : null,
    lastEditedAt: now,
    processingStageMessage: isApproved
      ? 'Manual syllabus created and approved'
      : 'Manual syllabus saved — ready for review/approval',
    processingAttempts: 1,
    processingStartedAt: now,
    processingCompletedAt: now,
    extractedUnits: [],
    approvedUnits: normalizedUnits,
    warnings: [],
    isActive: Boolean(body.setActive),
    statusHistory: [
      { status: PROCESSING_STATUS.COMPLETED, message: 'Created manually by faculty', at: now },
    ],
  });

  const chunkCount = await rebuildChunksFromUnits({
    doc,
    units: normalizedUnits,
    extractionMethod: EXTRACTION_METHOD.MANUAL,
  });

  const textJoined = unitsToSections(normalizedUnits, EXTRACTION_METHOD.MANUAL)
    .map((s) => s.content)
    .join('\n');

  doc.extractionMeta = {
    charCount: textJoined.replace(/\s+/g, '').length,
    wordCount: textJoined.split(/\s+/).filter(Boolean).length,
    chunkCount,
    isScannedPdf: false,
    ocrApplied: false,
    ocrPagesProcessed: 0,
    ocrFailedPages: [],
    ocrAverageConfidence: null,
    mixedNativeAndOcr: false,
    needsReview: !isApproved,
    pdfMetadata: { title: '', author: '', subject: '', creator: '' },
    extractorVersion: '2.1.0',
    processedAt: now,
  };
  await doc.save();
  await syncSubjectDocumentStats(subject._id, ownerId);

  return doc.toJSON();
}

export async function saveSyllabusEdits(ownerId, documentId, { units, approve = false, title }) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }
  if (doc.documentType !== DOCUMENT_TYPES.SYLLABUS) {
    throw ApiError.badRequest('Syllabus editing is only available for syllabus documents.');
  }

  const normalizedUnits = normalizeFacultyUnits(
    units,
    doc.sourceType === SYLLABUS_SOURCE_TYPES.MANUAL ? EXTRACTION_METHOD.MANUAL : EXTRACTION_METHOD.NATIVE
  );
  const now = new Date();

  if (title !== undefined) {
    doc.title = title;
  }

  // NEVER mutate doc.extractedUnits — raw extraction remains untouched for audit & comparison!
  doc.approvedUnits = normalizedUnits;
  doc.hasFacultyEdits = true;
  doc.lastEditedAt = now;

  if (approve) {
    doc.syllabusStatus = SYLLABUS_STATUS.APPROVED;
    doc.approvedAt = now;
    doc.approvedBy = ownerId;
    doc.extractionMeta.needsReview = false;
    doc.processingStageMessage = 'Faculty-approved syllabus ready for pattern building & generation';
  } else {
    doc.syllabusStatus = SYLLABUS_STATUS.NEEDS_REVIEW;
    doc.approvedAt = null;
    doc.approvedBy = null;
    doc.extractionMeta.needsReview = true;
  }

  // Keep chunks aligned with the faculty-corrected structure
  const chunkCount = await rebuildChunksFromUnits({
    doc,
    units: normalizedUnits,
    extractionMethod:
      doc.sourceType === SYLLABUS_SOURCE_TYPES.MANUAL ? EXTRACTION_METHOD.MANUAL : EXTRACTION_METHOD.NATIVE,
  });
  doc.extractionMeta.chunkCount = chunkCount;

  await doc.save();
  return getDocumentTopics(ownerId, doc._id);
}

export async function approveSyllabus(ownerId, documentId, payload = {}) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }
  if (doc.documentType !== DOCUMENT_TYPES.SYLLABUS) {
    throw ApiError.badRequest('Only syllabus documents can be approved.');
  }

  const sourceUnits =
    Array.isArray(payload.units) && payload.units.length > 0
      ? payload.units
      : doc.approvedUnits?.length > 0
        ? doc.approvedUnits
        : doc.extractedUnits || [];

  if (sourceUnits.length === 0) {
    throw ApiError.badRequest('Cannot approve an empty syllabus. Add at least one unit first.');
  }

  const now = new Date();
  const normalizedUnits =
    Array.isArray(payload.units) && payload.units.length > 0
      ? normalizeFacultyUnits(payload.units)
      : sourceUnits.map((u) => (typeof u.toObject === 'function' ? u.toObject() : u));

  doc.approvedUnits = normalizedUnits;
  doc.syllabusStatus = SYLLABUS_STATUS.APPROVED;
  doc.approvedAt = now;
  doc.approvedBy = ownerId;
  doc.extractionMeta.needsReview = false;
  if (Array.isArray(payload.units) && payload.units.length > 0) {
    doc.hasFacultyEdits = true;
    doc.lastEditedAt = now;
  }
  doc.processingStageMessage = 'Faculty-approved syllabus ready for pattern building & generation';

  const chunkCount = await rebuildChunksFromUnits({
    doc,
    units: normalizedUnits,
    extractionMethod:
      doc.sourceType === SYLLABUS_SOURCE_TYPES.MANUAL ? EXTRACTION_METHOD.MANUAL : EXTRACTION_METHOD.NATIVE,
  });
  doc.extractionMeta.chunkCount = chunkCount;
  await doc.save();

  return getDocumentTopics(ownerId, doc._id);
}

export async function getDocumentTopics(ownerId, documentId) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId }).select(
    'title documentType sourceType extractedUnits approvedUnits syllabusStatus hasFacultyEdits approvedAt lastEditedAt rawInputText extractionMethod extractionMeta warnings processingStatus'
  );
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

  const hasApproved = Array.isArray(doc.approvedUnits) && doc.approvedUnits.length > 0;
  const effectiveUnits = hasApproved ? doc.approvedUnits : doc.extractedUnits || [];

  return {
    documentId: String(doc._id),
    title: doc.title,
    documentType: doc.documentType,
    sourceType: doc.sourceType || SYLLABUS_SOURCE_TYPES.UPLOAD,
    processingStatus: doc.processingStatus,
    syllabusStatus: doc.syllabusStatus || SYLLABUS_STATUS.NEEDS_REVIEW,
    hasFacultyEdits: Boolean(doc.hasFacultyEdits),
    approvedAt: doc.approvedAt,
    lastEditedAt: doc.lastEditedAt,
    rawInputText: doc.rawInputText || '',
    extractionMethod: doc.extractionMethod,
    needsReview:
      doc.syllabusStatus !== SYLLABUS_STATUS.APPROVED && Boolean(doc.extractionMeta?.needsReview),
    ocrApplied: Boolean(doc.extractionMeta?.ocrApplied),
    // Effective units = approved/edited syllabus when present, else raw extracted
    sourceOfTruth: hasApproved ? 'approved' : 'extracted',
    units: effectiveUnits,
    extractedUnits: doc.extractedUnits || [],
    approvedUnits: doc.approvedUnits || [],
    warnings: doc.warnings || [],
  };
}

export async function getDocumentContent(ownerId, documentId, query) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId }).select(
    'title documentType extractionMethod extractionMeta pageCount slideCount processingStatus'
  );
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

  const filter = { documentId: doc._id, ownerId };
  if (query.unit) {
    filter.unit = new RegExp(`^${escapeRegex(query.unit)}$`, 'i');
  }
  if (query.extractionMethod) {
    filter.extractionMethod = query.extractionMethod;
  }
  if (query.search) {
    const safeRegex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ content: safeRegex }, { topic: safeRegex }, { heading: safeRegex }];
  }

  const skip = (query.page - 1) * query.limit;
  const [chunks, total, availableUnits] = await Promise.all([
    ContentChunk.find(filter).sort({ chunkIndex: 1 }).skip(skip).limit(query.limit),
    ContentChunk.countDocuments(filter),
    ContentChunk.distinct('unit', { documentId: doc._id, ownerId }),
  ]);

  return {
    document: {
      id: String(doc._id),
      title: doc.title,
      documentType: doc.documentType,
      processingStatus: doc.processingStatus,
      extractionMethod: doc.extractionMethod,
      pageCount: doc.pageCount,
      slideCount: doc.slideCount,
      ocrApplied: Boolean(doc.extractionMeta?.ocrApplied),
    },
    chunks: chunks.map((c) => c.toJSON()),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      units: availableUnits.sort(),
    },
  };
}

export async function reprocessDocument(
  ownerId,
  documentId,
  { confirmOverwriteApproved = false, rawText } = {}
) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

  if (
    ACTIVE_PROCESSING_STATUSES.includes(doc.processingStatus) ||
    isDocumentScheduled(doc._id)
  ) {
    throw new ApiError(
      409,
      'This document is already queued or being processed.',
      ERROR_CODES.PROCESSING_IN_PROGRESS
    );
  }

  // Protect faculty-approved / faculty-edited syllabi from accidental overwrite
  const isProtected =
    doc.syllabusStatus === SYLLABUS_STATUS.APPROVED || doc.hasFacultyEdits === true;

  if (isProtected && !confirmOverwriteApproved) {
    throw new ApiError(
      409,
      'This syllabus has faculty edits or approval. Confirm overwrite before re-extracting, otherwise your approved corrections will be protected.',
      ERROR_CODES.APPROVED_SYLLABUS_PROTECTED,
      {
        syllabusStatus: doc.syllabusStatus,
        hasFacultyEdits: doc.hasFacultyEdits,
        approvedAt: doc.approvedAt,
        lastEditedAt: doc.lastEditedAt,
      }
    );
  }

  if (doc.sourceType === SYLLABUS_SOURCE_TYPES.MANUAL) {
    throw ApiError.badRequest(
      'Manual syllabi have no source file to re-extract. Edit units and topics directly in the syllabus editor.'
    );
  }

  // Handle pasted syllabus re-extraction synchronously from rawInputText
  if (doc.sourceType === SYLLABUS_SOURCE_TYPES.PASTE) {
    const nextText = rawText !== undefined ? String(rawText).trim() : doc.rawInputText;
    if (!nextText) {
      throw ApiError.badRequest('No pasted syllabus text available to re-extract.');
    }

    const organized = organizeDocumentContent([
      {
        pageNumber: 1,
        slideNumber: null,
        text: nextText,
        charCount: nextText.replace(/\s+/g, '').length,
        extractionMethod: EXTRACTION_METHOD.NATIVE,
        ocrConfidence: null,
      },
    ]);

    doc.rawInputText = nextText;
    doc.extractedUnits = organized.units;
    if (confirmOverwriteApproved) {
      doc.approvedUnits = [];
      doc.hasFacultyEdits = false;
      doc.approvedAt = null;
      doc.approvedBy = null;
      doc.syllabusStatus = SYLLABUS_STATUS.NEEDS_REVIEW;
    }

    const chunks = buildContentChunks({
      sections: organized.sections,
      ownerId: doc.ownerId,
      subjectId: doc.subjectId,
      documentId: doc._id,
      documentType: doc.documentType,
    });
    await ContentChunk.deleteMany({ documentId: doc._id, ownerId });
    if (chunks.length > 0) await ContentChunk.insertMany(chunks, { ordered: true });

    doc.extractionMeta.chunkCount = chunks.length;
    doc.extractionMeta.needsReview = true;
    doc.processingAttempts += 1;
    doc.processingStatus = PROCESSING_STATUS.COMPLETED;
    doc.processingStageMessage = 'Re-parsed pasted syllabus text — ready for review';
    doc.statusHistory.push({
      status: PROCESSING_STATUS.COMPLETED,
      message: 'Re-extracted from pasted syllabus text',
      at: new Date(),
    });
    await doc.save();
    return doc.toJSON();
  }

  doc.processingStatus = PROCESSING_STATUS.QUEUED;
  doc.extractionStatus = EXTRACTION_STATUS.PENDING;
  doc.processingStageMessage = 'Queued for reprocessing';
  doc.processingError = { code: '', message: '', at: null };
  doc.statusHistory.push({
    status: PROCESSING_STATUS.QUEUED,
    message: confirmOverwriteApproved
      ? 'Reprocessing requested (confirmed overwrite of approved syllabus)'
      : 'Reprocessing requested by faculty',
    at: new Date(),
  });
  await doc.save();

  enqueueDocumentProcessing(doc._id, {
    forceOverwriteApproved: Boolean(confirmOverwriteApproved),
  });
  return doc.toJSON();
}

export async function updateDocument(ownerId, documentId, updates) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

  if (updates.title !== undefined) {
    doc.title = updates.title;
  }

  if (updates.isActive !== undefined && updates.isActive !== doc.isActive) {
    if (updates.isActive === true && doc.documentType === DOCUMENT_TYPES.SYLLABUS) {
      const existingActive = await DocumentModel.findOne({
        ownerId,
        subjectId: doc.subjectId,
        documentType: DOCUMENT_TYPES.SYLLABUS,
        isActive: true,
        _id: { $ne: doc._id },
      });

      if (existingActive) {
        if (!updates.confirmReplaceActive) {
          throw new ApiError(
            409,
            `An active syllabus ("${existingActive.title}") already exists for this subject. Confirm replacement to switch the active syllabus.`,
            ERROR_CODES.ACTIVE_SYLLABUS_EXISTS,
            {
              existingActiveSyllabus: {
                id: String(existingActive._id),
                title: existingActive.title,
                originalFilename: existingActive.originalFilename,
              },
            }
          );
        }
        existingActive.isActive = false;
        await existingActive.save();
      }
    }
    doc.isActive = updates.isActive;
  }

  await doc.save();
  return attachSignedUrl(doc.toJSON());
}

export async function deleteDocument(ownerId, documentId) {
  const doc = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!doc) {
    throw ApiError.notFound('Document not found.');
  }

  if (ACTIVE_PROCESSING_STATUSES.includes(doc.processingStatus)) {
    throw new ApiError(
      409,
      'Cannot delete a document while extraction is actively running. Please wait until processing finishes.',
      ERROR_CODES.PROCESSING_IN_PROGRESS
    );
  }

  // Delete Cloudinary resource only when a cloud asset exists (pasted/manual syllabi have none)
  let storageDeleted = false;
  let storageWarning = null;

  if (doc.cloudinaryPublicId) {
    try {
      await deleteCloudinaryResource({
        publicId: doc.cloudinaryPublicId,
        resourceType: doc.cloudinaryResourceType,
        deliveryType: doc.cloudinaryDeliveryType,
      });
      storageDeleted = true;
    } catch (err) {
      if (err?.code === ERROR_CODES.STORAGE_NOT_CONFIGURED) {
        storageWarning = 'Cloudinary credentials were not configured; only database records were removed.';
      } else {
        throw err;
      }
    }
  }

  await ContentChunk.deleteMany({ documentId: doc._id, ownerId });
  await DocumentModel.deleteOne({ _id: doc._id, ownerId });
  await syncSubjectDocumentStats(doc.subjectId, ownerId);

  return {
    deletedId: String(doc._id),
    storageDeleted,
    warning: storageWarning,
  };
}
