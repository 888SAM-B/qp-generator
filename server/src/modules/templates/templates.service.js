import { DocumentTemplate } from '../../models/DocumentTemplate.model.js';
import { BUILTIN_TEMPLATES, getDefaultTemplate } from '../../services/exporters/templateDefaults.js';
import { ApiError } from '../../utils/ApiError.js';

export async function listTemplates(ownerId) {
  const custom = await DocumentTemplate.find({ ownerId }).sort({ isDefault: -1, updatedAt: -1 });
  return {
    builtInTemplates: BUILTIN_TEMPLATES,
    customTemplates: custom.map((t) => ({ ...t.toJSON(), isBuiltin: false })),
  };
}

export async function createTemplate(ownerId, body) {
  const base = getDefaultTemplate(body.templateType);

  if (body.isDefault) {
    await DocumentTemplate.updateMany({ ownerId }, { $set: { isDefault: false } });
  }

  const doc = await DocumentTemplate.create({
    ownerId,
    templateName: body.templateName,
    templateType: body.templateType || 'custom_institution',
    description: body.description || '',
    layoutConfiguration: { ...base.layoutConfiguration, ...(body.layoutConfiguration || {}) },
    typographyConfiguration: { ...base.typographyConfiguration, ...(body.typographyConfiguration || {}) },
    headerConfiguration: { ...base.headerConfiguration, ...(body.headerConfiguration || {}) },
    footerConfiguration: { ...base.footerConfiguration, ...(body.footerConfiguration || {}) },
    logoConfiguration: { ...base.logoConfiguration, ...(body.logoConfiguration || {}) },
    isDefault: Boolean(body.isDefault),
  });

  return { ...doc.toJSON(), isBuiltin: false };
}

export async function updateTemplate(ownerId, templateId, body) {
  const doc = await DocumentTemplate.findOne({ _id: templateId, ownerId });
  if (!doc) throw ApiError.notFound('Document template not found.');

  if (body.isDefault === true) {
    await DocumentTemplate.updateMany({ ownerId, _id: { $ne: doc._id } }, { $set: { isDefault: false } });
  }

  if (body.templateName !== undefined) doc.templateName = body.templateName;
  if (body.templateType !== undefined) doc.templateType = body.templateType;
  if (body.description !== undefined) doc.description = body.description;
  if (body.isDefault !== undefined) doc.isDefault = body.isDefault;

  if (body.layoutConfiguration) {
    doc.layoutConfiguration = {
      ...(doc.layoutConfiguration?.toObject?.() || doc.layoutConfiguration),
      ...body.layoutConfiguration,
    };
  }
  if (body.typographyConfiguration) {
    doc.typographyConfiguration = {
      ...(doc.typographyConfiguration?.toObject?.() || doc.typographyConfiguration),
      ...body.typographyConfiguration,
    };
  }
  if (body.headerConfiguration) {
    doc.headerConfiguration = {
      ...(doc.headerConfiguration?.toObject?.() || doc.headerConfiguration),
      ...body.headerConfiguration,
    };
  }
  if (body.footerConfiguration) {
    doc.footerConfiguration = {
      ...(doc.footerConfiguration?.toObject?.() || doc.footerConfiguration),
      ...body.footerConfiguration,
    };
  }
  if (body.logoConfiguration) {
    doc.logoConfiguration = {
      ...(doc.logoConfiguration?.toObject?.() || doc.logoConfiguration),
      ...body.logoConfiguration,
    };
  }

  await doc.save();
  return { ...doc.toJSON(), isBuiltin: false };
}

export async function deleteTemplate(ownerId, templateId) {
  const deleted = await DocumentTemplate.findOneAndDelete({ _id: templateId, ownerId });
  if (!deleted) throw ApiError.notFound('Document template not found.');
  return { deletedId: String(deleted._id) };
}
