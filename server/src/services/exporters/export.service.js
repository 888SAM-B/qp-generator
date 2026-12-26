import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { Question } from '../../models/Question.model.js';
import { Answer } from '../../models/Answer.model.js';
import { DocumentTemplate } from '../../models/DocumentTemplate.model.js';
import { GeneratedDocument } from '../../models/GeneratedDocument.model.js';
import { QuestionPaperVersion } from '../../models/QuestionPaperVersion.model.js';
import {
  generateSignedDownloadUrl,
  isCloudinaryConfigured,
  uploadGeneratedBuffer,
} from '../storage/cloudinary.service.js';
import { fetchLogoBuffer, getDefaultTemplate } from './templateDefaults.js';
import { generateAnswerKeyPdf, generateQuestionPaperPdf } from './pdfExporter.service.js';
import { generateAnswerKeyDocx, generateQuestionPaperDocx } from './docxExporter.service.js';
import { ApiError } from '../../utils/ApiError.js';
import { env } from '../../config/env.js';

const MIME_MAP = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function makeSafeFilename({ paper, documentType, format, versionNumber }) {
  const base = `${paper.header?.subjectCode || 'QP'}-${paper.title || 'paper'}`
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const kind = documentType === 'answer_key' ? 'answer-key' : 'question-paper';
  return `${base}-${kind}-v${versionNumber}.${format}`;
}

async function resolveTemplate(ownerId, templateId) {
  if (templateId && /^[a-f0-9]{24}$/i.test(String(templateId))) {
    const custom = await DocumentTemplate.findOne({ _id: templateId, ownerId });
    if (custom) return { template: custom.toJSON(), templateDocId: custom._id };
  }
  const builtIn = getDefaultTemplate(templateId);
  return { template: builtIn, templateDocId: null };
}

function attachSignedUrl(recordJson) {
  if (!isCloudinaryConfigured() || !recordJson.cloudinaryPublicId) {
    return { ...recordJson, signedDownloadUrl: null };
  }
  try {
    const url = generateSignedDownloadUrl({
      publicId: recordJson.cloudinaryPublicId,
      resourceType: recordJson.cloudinaryResourceType || 'raw',
      deliveryType: recordJson.cloudinaryDeliveryType || 'authenticated',
      format: recordJson.cloudinaryFormat || recordJson.format,
      ttlSeconds: env.CLOUDINARY_SIGNED_URL_TTL_SECONDS,
      attachment: true,
    });
    return {
      ...recordJson,
      signedDownloadUrl: url,
      expiresInSeconds: env.CLOUDINARY_SIGNED_URL_TTL_SECONDS,
    };
  } catch {
    return { ...recordJson, signedDownloadUrl: null };
  }
}

/**
 * Generates a PDF or DOCX artifact for either Question Paper OR Answer Key using
 * strictly separated pipelines, uploads privately to Cloudinary, and records metadata in GeneratedDocument.
 */
export async function exportDocument({
  ownerId,
  paperId,
  documentType,
  format,
  templateId = null,
  versionId = null,
}) {
  const paperDoc = await QuestionPaper.findOne({ _id: paperId, ownerId });
  if (!paperDoc) {
    throw ApiError.notFound('Question paper not found.');
  }

  let paper = paperDoc.toJSON();
  let questions = [];
  let answers = [];
  let versionNumber = paperDoc.version || 1;
  let resolvedVersionId = paperDoc.currentVersionId || null;

  // Support exporting a previous immutable version snapshot
  if (versionId) {
    const ver = await QuestionPaperVersion.findOne({
      _id: versionId,
      questionPaperId: paperDoc._id,
      ownerId,
    });
    if (!ver) throw ApiError.notFound('Requested paper version was not found.');
    paper = {
      ...paper,
      title: ver.titleSnapshot || paper.title,
      header: ver.headerSnapshot || paper.header,
      patternSnapshot: ver.patternSnapshot || paper.patternSnapshot,
      totalMarks: ver.totalMarksSnapshot || paper.totalMarks,
      answerableMarks: ver.answerableMarksSnapshot || paper.answerableMarks,
    };
    questions = ver.questionDataSnapshot || [];
    answers = documentType === 'answer_key' ? ver.answerDataSnapshot || [] : [];
    versionNumber = ver.versionNumber;
    resolvedVersionId = ver._id;
  } else {
    questions = (await Question.find({ paperId: paperDoc._id, ownerId }).sort({ orderIndex: 1 })).map((q) => q.toJSON());
    // STRICT ISOLATION: never even query Answer collection when exporting student Question Paper!
    if (documentType === 'answer_key') {
      answers = (await Answer.find({ paperId: paperDoc._id, ownerId }).sort({ questionNumber: 1, displayLabel: 1 })).map((a) => a.toJSON());
    }
  }

  if (questions.length === 0) {
    throw ApiError.badRequest('Cannot export an empty question paper with zero questions.');
  }
  if (documentType === 'answer_key' && answers.length === 0) {
    throw ApiError.badRequest('Cannot export an answer key with zero generated answers.');
  }

  const { template, templateDocId } = await resolveTemplate(ownerId, templateId);
  const logoBuffer = template.logoConfiguration?.logoUrl
    ? await fetchLogoBuffer(template.logoConfiguration.logoUrl)
    : null;

  const fileName = makeSafeFilename({ paper, documentType, format, versionNumber });

  const record = await GeneratedDocument.create({
    ownerId,
    questionPaperId: paperDoc._id,
    versionId: resolvedVersionId,
    versionNumber,
    documentType,
    format,
    fileName,
    mimeType: MIME_MAP[format],
    templateId: templateDocId,
    templateName: template.templateName,
    generationStatus: 'generating',
  });

  try {
    let buffer;
    if (documentType === 'question_paper' && format === 'pdf') {
      buffer = await generateQuestionPaperPdf({ paper, questions, template, logoBuffer });
    } else if (documentType === 'question_paper' && format === 'docx') {
      buffer = await generateQuestionPaperDocx({ paper, questions, template, logoBuffer });
    } else if (documentType === 'answer_key' && format === 'pdf') {
      buffer = await generateAnswerKeyPdf({ paper, questions, answers, template, logoBuffer });
    } else {
      buffer = await generateAnswerKeyDocx({ paper, questions, answers, template, logoBuffer });
    }

    const uploaded = await uploadGeneratedBuffer({
      buffer,
      ownerId,
      paperId: paperDoc._id,
      kind: documentType,
      filename: fileName,
      extension: format,
    });

    record.cloudinaryPublicId = uploaded.publicId;
    record.cloudinaryResourceType = uploaded.resourceType;
    record.cloudinaryDeliveryType = uploaded.deliveryType;
    record.cloudinaryFormat = uploaded.format;
    record.secureAccessRef = uploaded.secureAccessRef;
    record.fileSize = uploaded.bytes;
    record.generationStatus = 'completed';
    await record.save();

    return attachSignedUrl(record.toJSON());
  } catch (err) {
    record.generationStatus = 'failed';
    record.errorMessage = err?.message || 'Export failed.';
    await record.save();
    throw err;
  }
}

export async function getExportStatus(ownerId, exportId) {
  const rec = await GeneratedDocument.findOne({ _id: exportId, ownerId });
  if (!rec) throw ApiError.notFound('Export record not found.');
  return attachSignedUrl(rec.toJSON());
}

export async function listExportHistory(ownerId, questionPaperId) {
  const paper = await QuestionPaper.findOne({ _id: questionPaperId, ownerId }).select('_id');
  if (!paper) throw ApiError.notFound('Question paper not found.');

  const records = await GeneratedDocument.find({ ownerId, questionPaperId })
    .sort({ createdAt: -1 })
    .limit(50);

  return records.map((r) => attachSignedUrl(r.toJSON()));
}
