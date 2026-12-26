import mongoose from 'mongoose';
import { REVIEW_STATUS, REVIEW_STATUS_VALUES } from '../constants/generation.js';

const answerKeySchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    paperId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaper',
      required: true,
      unique: true,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
    overallStatus: {
      type: String,
      enum: REVIEW_STATUS_VALUES,
      default: REVIEW_STATUS.GENERATED,
      index: true,
    },
    answerCount: { type: Number, default: 0 },
    approvedCount: { type: Number, default: 0 },
    approvedAt: { type: Date, default: null },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.paperId = String(ret.paperId);
        ret.subjectId = String(ret.subjectId);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const AnswerKey = mongoose.model('AnswerKey', answerKeySchema);
