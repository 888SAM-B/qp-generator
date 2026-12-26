import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookmarkPlus, CheckCircle2, Plus, Save } from 'lucide-react';
import { patternsApi } from '../../api/patterns.api.js';
import { subjectsApi } from '../../api/subjects.api.js';
import { documentsApi } from '../../api/documents.api.js';
import { extractApiError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  EXAM_TYPES,
  createEmptySection,
  createStandard75MarkSections,
  makeGroupId,
  makeSectionId,
} from '../../constants/patterns.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { PageSpinner } from '../../components/ui/EmptyState.jsx';
import { SectionEditorCard } from '../../components/patterns/SectionEditorCard.jsx';
import {
  BloomDistributionEditor,
  DifficultyDistributionEditor,
  UnitDistributionEditor,
} from '../../components/patterns/DistributionEditors.jsx';
import {
  PatternLivePreview,
  PatternValidationPanel,
} from '../../components/patterns/PatternPreview.jsx';

export function PatternBuilderPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState([]);
  const [syllabusUnits, setSyllabusUnits] = useState([]);
  const [syllabusTitle, setSyllabusTitle] = useState('');
  const [syllabusMeta, setSyllabusMeta] = useState({ id: null, status: null, sourceOfTruth: 'none' });

  const [pattern, setPattern] = useState(() => ({
    subjectId: '',
    syllabusDocumentId: null,
    patternName: '',
    examinationTitle: 'MODEL EXAMINATION',
    institutionName: user?.institutionName || '',
    department: user?.department || '',
    subjectName: '',
    subjectCode: '',
    semester: '',
    academicYear: '',
    examinationType: 'Model Examination',
    examinationDate: '',
    durationMinutes: 180,
    maximumMarks: 75,
    generalInstructions: [
      'Answer all questions as directed in each section.',
      'Draw neat diagrams wherever necessary.',
    ],
    sections: createStandard75MarkSections(),
    unitDistribution: { mode: 'marks', entries: [] },
    difficultyDistribution: {
      mode: 'percentage',
      entries: [
        { level: 'easy', value: 30 },
        { level: 'medium', value: 50 },
        { level: 'hard', value: 20 },
      ],
    },
    bloomDistribution: { mode: 'percentage', entries: [] },
    isTemplate: false,
  }));

  const [instructionsText, setInstructionsText] = useState(
    'Answer all questions as directed in each section.\nDraw neat diagrams wherever necessary.'
  );
  const [validation, setValidation] = useState(null);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteSectionIdx, setDeleteSectionIdx] = useState(null);
  const dragIdxRef = useRef(null);

  const loadSyllabusForSubject = useCallback(async (subjId) => {
    if (!subjId) {
      setSyllabusUnits([]);
      setSyllabusTitle('');
      return;
    }
    try {
      const res = await documentsApi.list({
        subjectId: subjId,
        documentType: 'syllabus',
        isActive: true,
        limit: 1,
      });
      const activeDoc = res.documents?.[0];
      if (!activeDoc) {
        setSyllabusUnits([]);
        setSyllabusTitle('');
        return;
      }
      setSyllabusTitle(activeDoc.title);
      const topics = await documentsApi.getTopics(activeDoc.id);
      setSyllabusUnits(topics.units || []);
      setSyllabusMeta({
        id: activeDoc.id,
        status: topics.syllabusStatus,
        sourceOfTruth: topics.sourceOfTruth,
      });
      setPattern((prev) => ({ ...prev, syllabusDocumentId: activeDoc.id }));
    } catch {
      setSyllabusUnits([]);
      setSyllabusTitle('');
      setSyllabusMeta({ id: null, status: null, sourceOfTruth: 'none' });
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        const subRes = await subjectsApi.list({ limit: 100, sort: 'name' });
        if (!active) return;
        setSubjects(subRes.subjects);

        if (isEdit) {
          const existing = await patternsApi.getById(id);
          if (!active) return;
          setPattern({
            ...existing,
            subjectId: existing.subjectId || '',
            examinationDate: existing.examinationDate
              ? String(existing.examinationDate).slice(0, 10)
              : '',
          });
          setInstructionsText((existing.generalInstructions || []).join('\n'));
          if (existing.subjectId) {
            await loadSyllabusForSubject(existing.subjectId);
          }
        } else if (subRes.subjects.length > 0) {
          const first = subRes.subjects[0];
          setPattern((prev) => ({
            ...prev,
            subjectId: first.id,
            subjectName: first.name,
            subjectCode: first.code,
            department: first.department || prev.department,
            semester: first.semester || '',
            institutionName: first.defaultInstitution || prev.institutionName,
          }));
          await loadSyllabusForSubject(first.id);
        }
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load pattern builder.').message);
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [id, isEdit, loadSyllabusForSubject]);

  // Debounced live backend validation (never relies on frontend calculations alone)
  useEffect(() => {
    if (loading) return undefined;
    const timer = setTimeout(async () => {
      setValidating(true);
      try {
        const payload = {
          ...pattern,
          generalInstructions: instructionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          subjectId: pattern.subjectId || null,
          examinationDate: pattern.examinationDate || null,
        };
        const res = await patternsApi.validate(payload);
        setValidation(res);
      } catch {
        // Keep last validation state on transient network glitch
      } finally {
        setValidating(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [pattern, instructionsText, loading]);

  const handleSubjectChange = (subjId) => {
    const subj = subjects.find((s) => s.id === subjId);
    setPattern((prev) => ({
      ...prev,
      subjectId: subjId,
      subjectName: subj?.name || '',
      subjectCode: subj?.code || '',
      department: subj?.department || prev.department,
      semester: subj?.semester || '',
      institutionName: subj?.defaultInstitution || prev.institutionName,
      syllabusDocumentId: null,
    }));
    loadSyllabusForSubject(subjId);
  };

  const updateSection = (idx, nextSection) => {
    setPattern((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? nextSection : s)),
    }));
  };

  const moveSection = (idx, direction) => {
    setPattern((prev) => {
      const next = [...prev.sections];
      const target = idx + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return {
        ...prev,
        sections: next.map((s, i) => ({ ...s, displayOrder: i })),
      };
    });
  };

  const duplicateSection = (idx) => {
    setPattern((prev) => {
      const src = prev.sections[idx];
      const clone = {
        ...JSON.parse(JSON.stringify(src)),
        sectionId: makeSectionId(),
        sectionName: `${src.sectionName} (Copy)`,
        choiceGroups: (src.choiceGroups || []).map((g, gi) => ({
          ...g,
          groupId: makeGroupId(gi + 1),
        })),
      };
      const next = [...prev.sections];
      next.splice(idx + 1, 0, clone);
      return {
        ...prev,
        sections: next.map((s, i) => ({ ...s, displayOrder: i })),
      };
    });
  };

  const confirmDeleteSection = () => {
    if (deleteSectionIdx === null) return;
    setPattern((prev) => ({
      ...prev,
      sections: prev.sections
        .filter((_, i) => i !== deleteSectionIdx)
        .map((s, i) => ({ ...s, displayOrder: i })),
    }));
    setDeleteSectionIdx(null);
  };

  const handleSave = async ({ asTemplate = false, activateAfter = false } = {}) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...pattern,
        isTemplate: asTemplate ? true : pattern.isTemplate,
        subjectId: asTemplate ? null : pattern.subjectId || null,
        examinationDate: pattern.examinationDate || null,
        generalInstructions: instructionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        sections: pattern.sections.map((s, idx) => ({ ...s, displayOrder: idx })),
      };

      const saved =
        isEdit && !asTemplate
          ? await patternsApi.update(id, payload)
          : await patternsApi.create(payload);

      if (activateAfter) {
        await patternsApi.activate(saved.id);
        setNotice('Examination pattern validated and activated.');
      } else if (asTemplate) {
        setNotice('Saved as reusable template.');
      } else {
        setNotice(
          saved.validationStatus === 'valid'
            ? 'Examination pattern saved and validated.'
            : 'Saved as draft. Resolve blocking validation errors before activating.'
        );
      }

      if (!isEdit || asTemplate) {
        navigate(`/patterns/${saved.id}/edit`, { replace: true });
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to save examination pattern.').message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <PageSpinner label="Loading examination pattern builder..." />;
  }

  const calc = validation?.calculatedSummary;
  const targets = validation?.distributionTargets;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Link
            to="/patterns"
            className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Examination Patterns
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {isEdit ? 'Edit Examination Pattern' : 'Create Examination Pattern'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure strict section rules, marks, internal choices, and syllabus distributions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            loading={saving}
            onClick={() => handleSave({ asTemplate: true })}
          >
            <BookmarkPlus className="h-4 w-4" />
            Save as Template
          </Button>
          <Button variant="secondary" loading={saving} onClick={() => handleSave()}>
            <Save className="h-4 w-4" />
            Save Pattern
          </Button>
          <Button
            loading={saving}
            disabled={!validation?.isValid || pattern.isTemplate}
            onClick={() => handleSave({ activateAfter: true })}
          >
            <CheckCircle2 className="h-4 w-4" />
            Validate & Activate
          </Button>
        </div>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Builder Column */}
        <div className="space-y-6 xl:col-span-8">
          {/* General Details */}
          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              General Examination Details
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Pattern Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={pattern.patternName}
                  onChange={(e) => setPattern({ ...pattern, patternName: e.target.value })}
                  placeholder="e.g., Semester Model Exam — 75 Marks"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Examination Title <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={pattern.examinationTitle}
                  onChange={(e) => setPattern({ ...pattern, examinationTitle: e.target.value })}
                  placeholder="MODEL EXAMINATION"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Subject</label>
                <select
                  value={pattern.subjectId}
                  onChange={(e) => handleSubjectChange(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Standalone Template (No Subject)</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} ({s.semester})
                    </option>
                  ))}
                </select>
                {syllabusTitle && (
                  <p className="mt-1 text-[11px]">
                    <span
                      className={
                        syllabusMeta.status === 'APPROVED'
                          ? 'text-emerald-700 font-medium'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {syllabusMeta.status === 'APPROVED'
                        ? 'Approved syllabus'
                        : 'Needs review (raw extraction)'}
                    </span>
                    <span className="text-slate-500">
                      : {syllabusTitle} ({syllabusUnits.length} unit(s))
                    </span>
                    {syllabusMeta.id && syllabusMeta.status !== 'APPROVED' && (
                      <Link
                        to={`/documents/${syllabusMeta.id}`}
                        className="ml-1.5 text-brand-800 underline"
                      >
                        Review & approve
                      </Link>
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Exam Type</label>
                <select
                  value={pattern.examinationType}
                  onChange={(e) => setPattern({ ...pattern, examinationType: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {EXAM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Institution Name</label>
                <input
                  type="text"
                  value={pattern.institutionName}
                  onChange={(e) => setPattern({ ...pattern, institutionName: e.target.value })}
                  placeholder="Institute / University Name"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Academic Year</label>
                <input
                  type="text"
                  value={pattern.academicYear}
                  onChange={(e) => setPattern({ ...pattern, academicYear: e.target.value })}
                  placeholder="2026-2027"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Department</label>
                <input
                  type="text"
                  value={pattern.department}
                  onChange={(e) => setPattern({ ...pattern, department: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Subject Code</label>
                <input
                  type="text"
                  value={pattern.subjectCode}
                  onChange={(e) => setPattern({ ...pattern, subjectCode: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Semester</label>
                <input
                  type="text"
                  value={pattern.semester}
                  onChange={(e) => setPattern({ ...pattern, semester: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Exam Date</label>
                <input
                  type="date"
                  value={pattern.examinationDate}
                  onChange={(e) => setPattern({ ...pattern, examinationDate: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Duration (Minutes) <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={pattern.durationMinutes}
                  onChange={(e) =>
                    setPattern({ ...pattern, durationMinutes: Number(e.target.value) })
                  }
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Maximum Marks <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={pattern.maximumMarks}
                  onChange={(e) =>
                    setPattern({ ...pattern, maximumMarks: Number(e.target.value) })
                  }
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                General Instructions (one per line)
              </label>
              <textarea
                rows={3}
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </Card>

          {/* Dynamic Sections */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Sections</h2>
                <p className="text-xs text-slate-500">
                  Drag cards or use arrows to reorder. Each section enforces its own selection rule.
                </p>
              </div>
              <Button
                size="sm"
                onClick={() =>
                  setPattern((prev) => ({
                    ...prev,
                    sections: [...prev.sections, createEmptySection(prev.sections.length)],
                  }))
                }
              >
                <Plus className="h-4 w-4" />
                Add Section
              </Button>
            </div>

            {pattern.sections.map((section, idx) => (
              <SectionEditorCard
                key={section.sectionId}
                section={section}
                index={idx}
                totalSections={pattern.sections.length}
                breakdown={calc?.sectionBreakdowns?.[idx]}
                onChange={(next) => updateSection(idx, next)}
                onMove={moveSection}
                onDuplicate={() => duplicateSection(idx)}
                onRequestDelete={() => setDeleteSectionIdx(idx)}
                dragHandlers={{
                  onDragStart: () => {
                    dragIdxRef.current = idx;
                  },
                  onDragOver: (e) => e.preventDefault(),
                  onDrop: () => {
                    const fromIdx = dragIdxRef.current;
                    dragIdxRef.current = null;
                    if (fromIdx === null || fromIdx === idx) return;
                    setPattern((prev) => {
                      const next = [...prev.sections];
                      const [moved] = next.splice(fromIdx, 1);
                      next.splice(idx, 0, moved);
                      return {
                        ...prev,
                        sections: next.map((s, i) => ({ ...s, displayOrder: i })),
                      };
                    });
                  },
                }}
              />
            ))}
          </div>

          {/* Distributions */}
          <UnitDistributionEditor
            value={pattern.unitDistribution}
            onChange={(unitDistribution) => setPattern({ ...pattern, unitDistribution })}
            syllabusUnits={syllabusUnits}
            expectedMarks={calc?.totalMarks || pattern.maximumMarks}
            expectedCount={calc?.totalRequiredAnswers || 0}
            targets={targets?.unit}
          />

          <DifficultyDistributionEditor
            value={pattern.difficultyDistribution}
            onChange={(difficultyDistribution) =>
              setPattern({ ...pattern, difficultyDistribution })
            }
            expectedMarks={calc?.totalMarks || pattern.maximumMarks}
            expectedCount={calc?.totalRequiredAnswers || 0}
            targets={targets?.difficulty}
          />

          <BloomDistributionEditor
            value={pattern.bloomDistribution}
            onChange={(bloomDistribution) => setPattern({ ...pattern, bloomDistribution })}
            expectedMarks={calc?.totalMarks || pattern.maximumMarks}
            expectedCount={calc?.totalRequiredAnswers || 0}
            targets={targets?.bloom}
          />
        </div>

        {/* Sticky Live Preview & Validation Column */}
        <div className="xl:col-span-4">
          <div className="sticky top-6 space-y-4">
            <PatternLivePreview pattern={pattern} calculatedSummary={calc} />
            <PatternValidationPanel validation={validation} validating={validating} />
          </div>
        </div>
      </div>

      {/* Delete Section Confirmation Modal */}
      <Modal
        open={deleteSectionIdx !== null}
        onClose={() => setDeleteSectionIdx(null)}
        title="Remove Section"
        description="Confirm removing this section from the examination pattern."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Remove{' '}
          <span className="font-semibold text-slate-900">
            {pattern.sections[deleteSectionIdx]?.sectionName || 'this section'}
          </span>
          ? Total marks will be recalculated automatically.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteSectionIdx(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDeleteSection}>
            Remove Section
          </Button>
        </div>
      </Modal>
    </div>
  );
}
