import { Subject } from '../../models/Subject.model.js';
import { DocumentModel } from '../../models/Document.model.js';
import { ExaminationPattern } from '../../models/ExaminationPattern.model.js';
import { QuestionPaper } from '../../models/QuestionPaper.model.js';
import { GenerationJob } from '../../models/GenerationJob.model.js';

export async function getDashboardSummary(ownerId) {
  const [
    totalSubjects,
    totalDocuments,
    totalQuestionPapers,
    recentSubjects,
    departments,
    recentPatterns,
    recentJobs,
  ] = await Promise.all([
    Subject.countDocuments({ ownerId }),
    DocumentModel.countDocuments({ ownerId }),
    QuestionPaper.countDocuments({ ownerId }),
    Subject.find({ ownerId }).sort({ updatedAt: -1 }).limit(5),
    Subject.distinct('department', { ownerId }),
    ExaminationPattern.find({ ownerId })
      .sort({ lastUsedAt: -1, updatedAt: -1 })
      .limit(5),
    GenerationJob.find({ ownerId })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('subjectId', 'name code'),
  ]);

  return {
    metrics: {
      totalSubjects,
      totalDocuments,
      totalQuestionPapers,
      totalDepartments: departments.length,
    },
    recentSubjects: recentSubjects.map((s) => s.toJSON()),
    recentGenerationHistory: recentJobs.map((j) => {
      const json = j.toJSON();
      if (j.subjectId && typeof j.subjectId === 'object' && j.subjectId.code) {
        json.subjectCode = j.subjectId.code;
        json.subjectId = String(j.subjectId._id);
      }
      return json;
    }),
    recentPatterns: recentPatterns.map((p) => p.toJSON()),
    moduleAvailability: {
      subjects: true,
      documents: true,
      patterns: true,
      generation: true,
      questionBank: false,
    },
  };
}
