import mongoose from 'mongoose';

const approvalRecordSchema = new mongoose.Schema(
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
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvalStatus: {
      type: String,
      enum: ['APPROVED', 'NEEDS_REVIEW', 'REVOKED'],
      required: true,
    },
    comments: { type: String, default: '', trim: true, maxlength: 1000 },
    validationSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    approvedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.questionPaperId = String(ret.questionPaperId);
        ret.versionId = ret.versionId ? String(ret.versionId) : null;
        ret.approvedBy = String(ret.approvedBy);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

approvalRecordSchema.index({ questionPaperId: 1, approvedAt: -1 });

export const ApprovalRecord = mongoose.model('ApprovalRecord', approvalRecordSchema);
