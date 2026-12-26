import mongoose from 'mongoose';

const questionPaperVersionSchema = new mongoose.Schema(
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
    versionNumber: { type: Number, required: true, min: 1 },
    previousVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaperVersion',
      default: null,
    },
    titleSnapshot: { type: String, default: '' },
    headerSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    totalMarksSnapshot: { type: Number, default: 0 },
    answerableMarksSnapshot: { type: Number, default: 0 },
    questionDataSnapshot: { type: [mongoose.Schema.Types.Mixed], default: [] },
    answerDataSnapshot: { type: [mongoose.Schema.Types.Mixed], default: [] },
    patternSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    validationSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    changeDescription: { type: String, default: 'Initial revision', maxlength: 500 },
    modifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvalStatus: {
      type: String,
      enum: ['DRAFT', 'GENERATED', 'NEEDS_REVIEW', 'VALIDATION_FAILED', 'APPROVED', 'ARCHIVED'],
      default: 'DRAFT',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.questionPaperId = String(ret.questionPaperId);
        ret.previousVersionId = ret.previousVersionId ? String(ret.previousVersionId) : null;
        ret.modifiedBy = String(ret.modifiedBy);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

questionPaperVersionSchema.index({ questionPaperId: 1, versionNumber: -1 }, { unique: true });

export const QuestionPaperVersion = mongoose.model('QuestionPaperVersion', questionPaperVersionSchema);
