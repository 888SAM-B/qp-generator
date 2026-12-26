import { Subject } from '../../models/Subject.model.js';

export async function getDashboardSummary(ownerId) {
  const [totalSubjects, recentSubjects, departments] = await Promise.all([
    Subject.countDocuments({ ownerId }),
    Subject.find({ ownerId }).sort({ updatedAt: -1 }).limit(5),
    Subject.distinct('department', { ownerId }),
  ]);

  // Document, ExaminationPattern, and QuestionPaper collections are introduced in Phases 2–4.
  return {
    metrics: {
      totalSubjects,
      totalDocuments: 0,
      totalQuestionPapers: 0,
      totalDepartments: departments.length,
    },
    recentSubjects: recentSubjects.map((s) => s.toJSON()),
    recentGenerationHistory: [],
    recentPatterns: [],
    moduleAvailability: {
      subjects: true,
      documents: false,
      patterns: false,
      generation: false,
      questionBank: false,
    },
  };
}
