import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ApiError } from '../../utils/ApiError.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSort(sortKey) {
  switch (sortKey) {
    case 'oldest':
      return { createdAt: 1 };
    case 'name':
      return { name: 1 };
    case 'code':
      return { code: 1 };
    case 'newest':
    default:
      return { updatedAt: -1, createdAt: -1 };
  }
}

export async function listSubjects(ownerId, query) {
  const { search, department, semester, page, limit, sort } = query;
  const filter = { ownerId };

  if (department) {
    filter.department = new RegExp(`^${escapeRegex(department)}$`, 'i');
  }
  if (semester) {
    filter.semester = new RegExp(`^${escapeRegex(semester)}$`, 'i');
  }
  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: safeRegex }, { code: safeRegex }, { department: safeRegex }];
  }

  const skip = (page - 1) * limit;
  const [items, total, departments, semesters] = await Promise.all([
    Subject.find(filter).sort(buildSort(sort)).skip(skip).limit(limit),
    Subject.countDocuments(filter),
    Subject.distinct('department', { ownerId }),
    Subject.distinct('semester', { ownerId }),
  ]);

  return {
    subjects: items.map((s) => s.toJSON()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      filters: {
        departments: departments.sort(),
        semesters: semesters.sort(),
      },
    },
  };
}

export async function createSubject(ownerId, payload) {
  const duplicate = await Subject.findOne({
    ownerId,
    code: payload.code,
    semester: payload.semester,
  });

  if (duplicate) {
    throw ApiError.conflict(
      `Subject ${payload.code} already exists for semester "${payload.semester}".`
    );
  }

  const subject = await Subject.create({
    ownerId,
    name: payload.name,
    code: payload.code,
    department: payload.department,
    semester: payload.semester,
    credits: payload.credits ?? null,
    description: payload.description || '',
    defaultInstitution: payload.defaultInstitution || '',
  });

  return subject.toJSON();
}

export async function getSubjectById(ownerId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }
  return subject.toJSON();
}

export async function updateSubject(ownerId, subjectId, updates) {
  const subject = await Subject.findOne({ _id: subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }

  const nextCode = updates.code ?? subject.code;
  const nextSemester = updates.semester ?? subject.semester;

  if (nextCode !== subject.code || nextSemester !== subject.semester) {
    const duplicate = await Subject.findOne({
      _id: { $ne: subject._id },
      ownerId,
      code: nextCode,
      semester: nextSemester,
    });
    if (duplicate) {
      throw ApiError.conflict(
        `Subject ${nextCode} already exists for semester "${nextSemester}".`
      );
    }
  }

  const editableFields = [
    'name',
    'code',
    'department',
    'semester',
    'credits',
    'description',
    'defaultInstitution',
  ];

  for (const field of editableFields) {
    if (updates[field] !== undefined) {
      subject[field] = updates[field];
    }
  }

  await subject.save();
  return subject.toJSON();
}

export async function deleteSubject(ownerId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, ownerId });
  if (!subject) {
    throw ApiError.notFound('Subject not found.');
  }

  const attachedDocs = await DocumentModel.countDocuments({ subjectId: subject._id, ownerId });
  if (attachedDocs > 0) {
    throw ApiError.conflict(
      `Cannot delete subject with ${attachedDocs} attached document(s). Delete its documents first to avoid orphaned files.`
    );
  }

  await Subject.deleteOne({ _id: subject._id, ownerId });
  return subject.toJSON();
}
