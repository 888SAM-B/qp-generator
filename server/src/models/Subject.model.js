import mongoose from 'mongoose';

const subjectStatsSchema = new mongoose.Schema(
  {
    documentCount: { type: Number, default: 0, min: 0 },
    syllabusCount: { type: Number, default: 0, min: 0 },
    materialCount: { type: Number, default: 0, min: 0 },
    paperCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const subjectSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
      minlength: [2, 'Subject name must be at least 2 characters'],
      maxlength: [160, 'Subject name cannot exceed 160 characters'],
    },
    code: {
      type: String,
      required: [true, 'Subject code is required'],
      uppercase: true,
      trim: true,
      minlength: [2, 'Subject code must be at least 2 characters'],
      maxlength: [32, 'Subject code cannot exceed 32 characters'],
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
      minlength: [2, 'Department must be at least 2 characters'],
      maxlength: [120, 'Department cannot exceed 120 characters'],
    },
    semester: {
      type: String,
      required: [true, 'Semester is required'],
      trim: true,
      minlength: [1, 'Semester is required'],
      maxlength: [40, 'Semester cannot exceed 40 characters'],
    },
    credits: {
      type: Number,
      min: [0, 'Credits cannot be negative'],
      max: [20, 'Credits cannot exceed 20'],
      default: null,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    defaultInstitution: {
      type: String,
      trim: true,
      maxlength: [160, 'Institution name cannot exceed 160 characters'],
      default: '',
    },
    stats: {
      type: subjectStatsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

subjectSchema.index({ ownerId: 1, code: 1, semester: 1 }, { unique: true });
subjectSchema.index({ ownerId: 1, updatedAt: -1 });
subjectSchema.index({ ownerId: 1, department: 1 });

export const Subject = mongoose.model('Subject', subjectSchema);
