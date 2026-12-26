import mongoose from 'mongoose';
import {
  DOCUMENT_TYPE_VALUES,
  PROCESSING_STATUS,
  PROCESSING_STATUS_VALUES,
  UPLOAD_STATUS,
  EXTRACTION_STATUS,
  EXTRACTION_METHOD,
  SYLLABUS_SOURCE_TYPES,
  SYLLABUS_SOURCE_TYPE_VALUES,
  SYLLABUS_STATUS,
  SYLLABUS_STATUS_VALUES,
} from '../constants/roles.js';

const topicSchema = new mongoose.Schema(
  {
    topicId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    subtopics: { type: [String], default: [] },
    pageRefs: { type: [Number], default: [] },
    slideRefs: { type: [Number], default: [] },
    extractionMethod: {
      type: String,
      enum: Object.values(EXTRACTION_METHOD),
      default: EXTRACTION_METHOD.NATIVE,
    },
    uncertain: { type: Boolean, default: false },
    facultyEdited: { type: Boolean, default: false },
  },
  { _id: false }
);

const unitSchema = new mongoose.Schema(
  {
    unitNumber: { type: Number, default: null },
    unitLabel: { type: String, required: true, trim: true },
    title: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    pageRefs: { type: [Number], default: [] },
    slideRefs: { type: [Number], default: [] },
    uncertain: { type: Boolean, default: false },
    needsReview: { type: Boolean, default: false },
    topics: { type: [topicSchema], default: [] },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: PROCESSING_STATUS_VALUES, required: true },
    message: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Document title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    documentType: {
      type: String,
      enum: DOCUMENT_TYPE_VALUES,
      required: true,
      index: true,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
      maxlength: [255, 'Filename cannot exceed 255 characters'],
    },
    sourceType: {
      type: String,
      enum: SYLLABUS_SOURCE_TYPE_VALUES,
      default: SYLLABUS_SOURCE_TYPES.UPLOAD,
      index: true,
    },
    extension: {
      type: String,
      enum: ['pdf', 'docx', 'pptx', 'txt', 'manual'],
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 0,
    },
    checksumSha256: {
      type: String,
      default: '',
      index: true,
    },
    // Original pasted syllabus text preserved untouched for re-extraction & audit
    rawInputText: {
      type: String,
      default: '',
    },
    // Cloudinary private/authenticated asset reference (empty for pasted/manual syllabi)
    cloudinaryPublicId: {
      type: String,
      default: '',
    },
    cloudinaryResourceType: {
      type: String,
      default: 'raw',
    },
    cloudinaryDeliveryType: {
      type: String,
      default: 'authenticated',
    },
    cloudinaryFormat: {
      type: String,
      default: '',
    },
    cloudinaryFolder: {
      type: String,
      default: '',
    },
    cloudinaryVersion: {
      type: Number,
      default: null,
    },
    secureAccessRef: {
      type: String,
      default: '',
    },
    pageCount: {
      type: Number,
      default: null,
      min: 0,
    },
    slideCount: {
      type: Number,
      default: null,
      min: 0,
    },
    uploadStatus: {
      type: String,
      enum: Object.values(UPLOAD_STATUS),
      default: UPLOAD_STATUS.UPLOADED,
      required: true,
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUS_VALUES,
      default: PROCESSING_STATUS.QUEUED,
      required: true,
      index: true,
    },
    extractionStatus: {
      type: String,
      enum: Object.values(EXTRACTION_STATUS),
      default: EXTRACTION_STATUS.PENDING,
      required: true,
    },
    extractionMethod: {
      type: String,
      enum: Object.values(EXTRACTION_METHOD),
      default: EXTRACTION_METHOD.NONE,
    },
    processingStageMessage: {
      type: String,
      default: 'Queued for processing',
    },
    processingError: {
      code: { type: String, default: '' },
      message: { type: String, default: '' },
      at: { type: Date, default: null },
    },
    processingAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    processingStartedAt: {
      type: Date,
      default: null,
    },
    processingCompletedAt: {
      type: Date,
      default: null,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    extractionMeta: {
      charCount: { type: Number, default: 0 },
      wordCount: { type: Number, default: 0 },
      chunkCount: { type: Number, default: 0 },
      isScannedPdf: { type: Boolean, default: false },
      ocrApplied: { type: Boolean, default: false },
      ocrPagesProcessed: { type: Number, default: 0 },
      ocrFailedPages: { type: [Number], default: [] },
      ocrAverageConfidence: { type: Number, default: null },
      mixedNativeAndOcr: { type: Boolean, default: false },
      needsReview: { type: Boolean, default: false },
      pdfMetadata: {
        title: { type: String, default: '' },
        author: { type: String, default: '' },
        subject: { type: String, default: '' },
        creator: { type: String, default: '' },
      },
      extractorVersion: { type: String, default: '2.0.0' },
      processedAt: { type: Date, default: null },
    },
    // Raw extracted syllabus structure (preserved for audit / comparison)
    extractedUnits: {
      type: [unitSchema],
      default: [],
    },
    // Faculty-corrected & approved syllabus structure (source of truth for Phases 3 & 4)
    approvedUnits: {
      type: [unitSchema],
      default: [],
    },
    syllabusStatus: {
      type: String,
      enum: SYLLABUS_STATUS_VALUES,
      default: SYLLABUS_STATUS.PROCESSING,
      index: true,
    },
    hasFacultyEdits: {
      type: Boolean,
      default: false,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastEditedAt: {
      type: Date,
      default: null,
    },
    warnings: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.subjectId = String(ret.subjectId);
        delete ret._id;
        delete ret.__v;
        // Avoid returning raw unsigned storage ref; API generates signed URLs on demand
        delete ret.secureAccessRef;
        return ret;
      },
    },
  }
);

documentSchema.index({ ownerId: 1, subjectId: 1, documentType: 1, createdAt: -1 });
documentSchema.index({ ownerId: 1, processingStatus: 1 });
documentSchema.index({ ownerId: 1, subjectId: 1, documentType: 1, isActive: 1 });
documentSchema.index({ ownerId: 1, checksumSha256: 1, subjectId: 1 });

export const DocumentModel = mongoose.model('Document', documentSchema);
