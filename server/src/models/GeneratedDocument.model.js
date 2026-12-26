import mongoose from 'mongoose';

const generatedDocumentSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    questionPaperId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaper',
      required: true,
      index: true,
    },
    versionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaperVersion',
      default: null,
    },
    versionNumber: { type: Number, default: 1 },
    documentType: {
      type: String,
      enum: ['question_paper', 'answer_key'],
      required: true,
      index: true,
    },
    format: {
      type: String,
      enum: ['pdf', 'docx'],
      required: true,
    },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    cloudinaryPublicId: { type: String, default: '' },
    cloudinaryResourceType: { type: String, default: 'raw' },
    cloudinaryDeliveryType: { type: String, default: 'authenticated' },
    cloudinaryFormat: { type: String, default: '' },
    secureAccessRef: { type: String, default: '' },
    fileSize: { type: Number, default: 0, min: 0 },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentTemplate',
      default: null,
    },
    templateName: { type: String, default: 'Traditional University Format' },
    generationStatus: {
      type: String,
      enum: ['generating', 'completed', 'failed'],
      default: 'generating',
      index: true,
    },
    errorMessage: { type: String, default: '' },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.questionPaperId = String(ret.questionPaperId);
        ret.versionId = ret.versionId ? String(ret.versionId) : null;
        ret.templateId = ret.templateId ? String(ret.templateId) : null;
        delete ret._id;
        delete ret.__v;
        // Never expose raw unsigned URLs — always serve signed URLs after ownership check
        delete ret.secureAccessRef;
        return ret;
      },
    },
  }
);

generatedDocumentSchema.index({ questionPaperId: 1, versionNumber: -1, documentType: 1, format: 1 });
generatedDocumentSchema.index({ ownerId: 1, createdAt: -1 });

export const GeneratedDocument = mongoose.model('GeneratedDocument', generatedDocumentSchema);
