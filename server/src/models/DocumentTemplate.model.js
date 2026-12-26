import mongoose from 'mongoose';

const TEMPLATE_TYPES = [
  'traditional_university',
  'modern_academic',
  'minimal_exam',
  'custom_institution',
];

const documentTemplateSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    templateName: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true,
      maxlength: 140,
    },
    templateType: {
      type: String,
      enum: TEMPLATE_TYPES,
      default: 'traditional_university',
      required: true,
    },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    layoutConfiguration: {
      marginTop: { type: Number, default: 50, min: 20, max: 120 },
      marginBottom: { type: Number, default: 50, min: 20, max: 120 },
      marginLeft: { type: Number, default: 50, min: 20, max: 120 },
      marginRight: { type: Number, default: 50, min: 20, max: 120 },
      questionSpacing: { type: Number, default: 10, min: 2, max: 32 },
      sectionSpacing: { type: Number, default: 16, min: 6, max: 40 },
      pageBreakBetweenSections: { type: Boolean, default: false },
      showBorderBox: { type: Boolean, default: false },
      marksAlignment: { type: String, enum: ['right', 'inline'], default: 'right' },
    },
    typographyConfiguration: {
      fontFamily: { type: String, enum: ['Helvetica', 'Times', 'Courier'], default: 'Times' },
      fontSize: { type: Number, default: 10.5, min: 8, max: 14 },
      headingSize: { type: Number, default: 12, min: 10, max: 18 },
      lineSpacing: { type: Number, default: 1.25, min: 1, max: 2 },
      sectionHeadingStyle: {
        type: String,
        enum: ['uppercase_underline', 'bold_band', 'minimal_bold', 'centered_caps'],
        default: 'centered_caps',
      },
    },
    headerConfiguration: {
      style: { type: String, enum: ['classic', 'modern_banner', 'minimal'], default: 'classic' },
      institutionName: { type: String, default: '', trim: true, maxlength: 200 },
      subHeader: { type: String, default: '', trim: true, maxlength: 200 },
      showExamMetaTable: { type: Boolean, default: true },
      showDividerLine: { type: Boolean, default: true },
    },
    footerConfiguration: {
      style: { type: String, enum: ['simple', 'bordered', 'none'], default: 'simple' },
      leftText: { type: String, default: '', trim: true, maxlength: 160 },
      showPageNumbers: { type: Boolean, default: true },
      showConfidentialTagOnKey: { type: Boolean, default: true },
    },
    logoConfiguration: {
      logoUrl: { type: String, default: '', trim: true, maxlength: 500 },
      position: { type: String, enum: ['left', 'center', 'right', 'none'], default: 'left' },
      width: { type: Number, default: 56, min: 24, max: 140 },
    },
    isDefault: { type: Boolean, default: false },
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

documentTemplateSchema.index({ ownerId: 1, isDefault: 1 });
documentTemplateSchema.index({ ownerId: 1, updatedAt: -1 });

export const DocumentTemplate = mongoose.model('DocumentTemplate', documentTemplateSchema);
