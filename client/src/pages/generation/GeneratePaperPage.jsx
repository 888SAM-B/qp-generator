import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Layers,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { subjectsApi } from '../../api/subjects.api.js';
import { documentsApi } from '../../api/documents.api.js';
import { patternsApi } from '../../api/patterns.api.js';
import { generationApi } from '../../api/generation.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageSpinner } from '../../components/ui/EmptyState.jsx';

const STEPS = [
  { id: 1, label: 'Subject' },
  { id: 2, label: 'Mode' },
  { id: 3, label: 'Inputs' },
  { id: 4, label: 'Blueprint' },
  { id: 5, label: 'Generate' },
];

const MODE_OPTIONS = [
  {
    id: 'syllabus',
    title: 'Syllabus-Based',
    description:
      'Generate questions strictly within the faculty-approved syllabus units and topics. Answers are labeled syllabus-scoped (no uploaded textbook citations claimed).',
    icon: BookOpen,
  },
  {
    id: 'study_material',
    title: 'Study-Material-Based',
    description:
      'Retrieve relevant processed ContentChunks from uploaded PDF, DOCX, or PPTX materials and keep exact page/slide source references.',
    icon: FileText,
  },
  {
    id: 'combined',
    title: 'Syllabus + Study Material',
    description:
      'Approved syllabus defines the allowed scope; uploaded study materials provide supporting evidence. Flags uncovered syllabus topics.',
    icon: Layers,
  },
];

const JOB_STAGES = [
  { key: 'preparing_blueprint', label: 'Preparing blueprint' },
  { key: 'retrieving_content', label: 'Retrieving content' },
  { key: 'generating_questions', label: 'Generating questions' },
  { key: 'generating_answers', label: 'Generating answers' },
  { key: 'validating', label: 'Running validation' },
];

export function GeneratePaperPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [subjects, setSubjects] = useState([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [mode, setMode] = useState('syllabus');

  const [syllabi, setSyllabi] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [patterns, setPatterns] = useState([]);

  const [selectedSyllabusId, setSelectedSyllabusId] = useState('');
  const [selectedSourceIds, setSelectedSourceIds] = useState([]);
  const [selectedPatternId, setSelectedPatternId] = useState('');
  const [paperTitle, setPaperTitle] = useState('');
  const [allowPartialCoverage, setAllowPartialCoverage] = useState(false);

  const [blueprintData, setBlueprintData] = useState(null);
  const [loadingBlueprint, setLoadingBlueprint] = useState(false);

  const [job, setJob] = useState(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        const res = await subjectsApi.list({ limit: 100, sort: 'name' });
        if (!active) return;
        setSubjects(res.subjects);
        if (res.subjects.length > 0) {
          setSelectedSubjectId(res.subjects[0].id);
        }
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load subjects.').message);
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const loadSubjectInputs = useCallback(async (subjId) => {
    if (!subjId) return;
    try {
      const [sylRes, matRes, patRes] = await Promise.all([
        documentsApi.list({ subjectId: subjId, documentType: 'syllabus', limit: 50 }),
        documentsApi.list({ subjectId: subjId, documentType: 'study_material', limit: 100 }),
        patternsApi.list({ subjectId: subjId, isTemplate: false, limit: 50 }),
      ]);
      setSyllabi(sylRes.documents || []);
      const activeApproved =
        sylRes.documents?.find((d) => d.isActive && d.syllabusStatus === 'APPROVED') ||
        sylRes.documents?.find((d) => d.syllabusStatus === 'APPROVED') ||
        sylRes.documents?.find((d) => d.isActive) ||
        sylRes.documents?.[0];
      setSelectedSyllabusId(activeApproved?.id || '');

      const completedMats = (matRes.documents || []).filter((d) => d.processingStatus === 'COMPLETED');
      setMaterials(completedMats);
      setSelectedSourceIds(completedMats.map((d) => d.id));

      setPatterns(patRes.patterns || []);
      const validPat = patRes.patterns?.find((p) => p.validationStatus === 'valid');
      setSelectedPatternId(validPat?.id || '');
    } catch (err) {
      setError(extractApiError(err, 'Failed to load subject resources.').message);
    }
  }, []);

  useEffect(() => {
    if (selectedSubjectId) {
      loadSubjectInputs(selectedSubjectId);
    }
  }, [selectedSubjectId, loadSubjectInputs]);

  // Poll job status while Step 5 is active
  useEffect(() => {
    if (!job || ['completed', 'partial', 'failed'].includes(job.status)) return undefined;
    const interval = setInterval(async () => {
      try {
        const updated = await generationApi.getJobStatus(job.id);
        setJob(updated);
      } catch {
        // Keep polling on transient error
      }
    }, 1800);
    return () => clearInterval(interval);
  }, [job]);

  const handleLoadBlueprint = async () => {
    setError('');
    setLoadingBlueprint(true);
    try {
      const data = await generationApi.previewBlueprint({
        subjectId: selectedSubjectId,
        patternId: selectedPatternId,
        mode,
        syllabusDocumentId: mode === 'study_material' ? null : selectedSyllabusId || null,
        sourceDocumentIds: mode === 'syllabus' ? [] : selectedSourceIds,
        title: paperTitle.trim() || undefined,
      });
      setBlueprintData(data);
      setStep(4);
    } catch (err) {
      setError(extractApiError(err, 'Failed to prepare blueprint.').message);
    } finally {
      setLoadingBlueprint(false);
    }
  };

  const handleStartGeneration = async () => {
    setError('');
    setStarting(true);
    try {
      const idempotencyKey = `gen_${selectedSubjectId}_${selectedPatternId}_${Date.now()}`;
      const res = await generationApi.start({
        subjectId: selectedSubjectId,
        patternId: selectedPatternId,
        mode,
        syllabusDocumentId: mode === 'study_material' ? null : selectedSyllabusId || null,
        sourceDocumentIds: mode === 'syllabus' ? [] : selectedSourceIds,
        title: paperTitle.trim() || undefined,
        idempotencyKey,
        allowPartialCoverage,
      });
      setJob(res.job);
      setStep(5);
    } catch (err) {
      setError(extractApiError(err, 'Could not start generation job.').message);
    } finally {
      setStarting(false);
    }
  };

  const toggleSourceDoc = (id) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (loading) return <PageSpinner label="Loading generation workspace..." />;

  const selectedSyllabus = syllabi.find((s) => s.id === selectedSyllabusId);
  const selectedPattern = patterns.find((p) => p.id === selectedPatternId);
  const canProceedInputs =
    Boolean(selectedPatternId && selectedPattern?.validationStatus === 'valid') &&
    (mode === 'study_material' || selectedSyllabus?.syllabusStatus === 'APPROVED') &&
    (mode === 'syllabus' || selectedSourceIds.length > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Generate Question Paper
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Derive a deterministic blueprint, generate questions and separate answer keys via Gemini, and run QA validation.
        </p>
      </div>

      {/* Stepper */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        {STEPS.map((s, idx) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <div key={s.id} className="flex items-center gap-2">
              <div
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  active
                    ? 'bg-brand-800 text-white'
                    : done
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                <span>{s.id}.</span>
                <span>{s.label}</span>
              </div>
              {idx < STEPS.length - 1 && <span className="text-slate-300">/</span>}
            </div>
          );
        })}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* STEP 1: Select Subject */}
      {step === 1 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Step 1: Select Subject</h2>
          {subjects.length === 0 ? (
            <Alert variant="warning">
              No subjects found. <Link to="/subjects" className="underline font-medium">Create a subject</Link> first.
            </Alert>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {subjects.map((subj) => {
                const selected = selectedSubjectId === subj.id;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => setSelectedSubjectId(subj.id)}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? 'border-brand-800 bg-brand-50/70 ring-1 ring-brand-800'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Badge variant="brand">{subj.code}</Badge>
                      <span className="text-xs text-slate-500">{subj.semester}</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">{subj.name}</p>
                    <p className="text-xs text-slate-500">{subj.department}</p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button disabled={!selectedSubjectId} onClick={() => setStep(2)}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 2: Select Generation Mode */}
      {step === 2 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Step 2: Select Generation Mode</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {MODE_OPTIONS.map(({ id, title, description, icon: Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`flex flex-col rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-brand-800 bg-brand-50/70 ring-1 ring-brand-800'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-white text-brand-800 ring-1 ring-slate-200">
                    <Icon className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{description}</p>
                </button>
              );
            })}
          </div>

          <div className="flex justify-between border-t border-slate-100 pt-4">
            <Button variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button onClick={() => setStep(3)}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 3: Select Inputs */}
      {step === 3 && (
        <Card className="p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">Step 3: Select Inputs</h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Question Paper Title (Optional)
            </label>
            <input
              type="text"
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              placeholder="Auto-derived from subject code and examination pattern if blank"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {(mode === 'syllabus' || mode === 'combined') && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Faculty-Approved Syllabus <span className="text-red-600">*</span>
              </label>
              {syllabi.length === 0 ? (
                <Alert variant="warning" className="text-xs">
                  No syllabus found for this subject.{' '}
                  <Link to={`/subjects/${selectedSubjectId}`} className="underline font-medium">
                    Upload, paste, or create one
                  </Link>{' '}
                  first.
                </Alert>
              ) : (
                <select
                  value={selectedSyllabusId}
                  onChange={(e) => setSelectedSyllabusId(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {syllabi.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} — [{s.syllabusStatus}]{s.isActive ? ' (Active)' : ''}
                    </option>
                  ))}
                </select>
              )}
              {selectedSyllabus && selectedSyllabus.syllabusStatus !== 'APPROVED' && (
                <Alert variant="warning" className="text-xs">
                  This syllabus is currently <strong>{selectedSyllabus.syllabusStatus}</strong>.{' '}
                  <Link to={`/documents/${selectedSyllabus.id}`} className="underline font-medium">
                    Review and approve it
                  </Link>{' '}
                  before generating questions.
                </Alert>
              )}
            </div>
          )}

          {(mode === 'study_material' || mode === 'combined') && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Processed Study Materials <span className="text-red-600">*</span>
              </label>
              {materials.length === 0 ? (
                <Alert variant="warning" className="text-xs">
                  No completed study material documents found.{' '}
                  <Link to={`/subjects/${selectedSubjectId}`} className="underline font-medium">
                    Upload and process study materials
                  </Link>{' '}
                  first.
                </Alert>
              ) : (
                <div className="space-y-2">
                  {materials.map((m) => (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedSourceIds.includes(m.id)}
                          onChange={() => toggleSourceDoc(m.id)}
                        />
                        <div>
                          <p className="text-sm font-medium text-slate-900">{m.title}</p>
                          <p className="text-xs text-slate-500">
                            {m.extension?.toUpperCase()} · {m.extractionMeta?.chunkCount || 0} chunks
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">Completed</Badge>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Validated Examination Pattern <span className="text-red-600">*</span>
            </label>
            {patterns.length === 0 ? (
              <Alert variant="warning" className="text-xs">
                No examination patterns created for this subject.{' '}
                <Link to="/patterns/new" className="underline font-medium">
                  Create a pattern
                </Link>{' '}
                first.
              </Alert>
            ) : (
              <select
                value={selectedPatternId}
                onChange={(e) => setSelectedPatternId(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select a pattern...</option>
                {patterns.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patternName} — {p.maximumMarks} marks [{p.validationStatus}]
                  </option>
                ))}
              </select>
            )}
            {selectedPattern && selectedPattern.validationStatus !== 'valid' && (
              <Alert variant="error" className="text-xs">
                This pattern has validation errors.{' '}
                <Link to={`/patterns/${selectedPattern.id}/edit`} className="underline font-medium">
                  Fix it in Pattern Builder
                </Link>
                .
              </Alert>
            )}
          </div>

          <div className="flex justify-between border-t border-slate-100 pt-4">
            <Button variant="secondary" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button
              loading={loadingBlueprint}
              disabled={!canProceedInputs}
              onClick={handleLoadBlueprint}
            >
              Review Blueprint <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 4: Review Blueprint */}
      {step === 4 && blueprintData && (
        <div className="space-y-4">
          {!blueprintData.aiConfigured && (
            <Alert variant="warning" title="Gemini API key not configured">
              Set <code>GEMINI_API_KEY</code> in <code>server/.env</code> before starting live AI generation. You can still inspect and verify your deterministic blueprint below.
            </Alert>
          )}

          {blueprintData.coverage && !blueprintData.coverage.sufficient && (
            <Alert variant="warning" title="Insufficient source coverage detected">
              <p className="text-xs">{blueprintData.coverage.note}</p>
              <label className="mt-2 flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={allowPartialCoverage}
                  onChange={(e) => setAllowPartialCoverage(e.target.checked)}
                />
                I understand and want to proceed with partial coverage warnings flagged for review.
              </label>
            </Alert>
          )}

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Step 4: Blueprint Review</h2>
                <p className="text-xs text-slate-500">
                  Deterministic allocation calculated by Node.js. AI cannot alter marks, sections, or choice rules.
                </p>
              </div>
              <div className="flex gap-2 text-xs">
                <Badge variant="brand">{blueprintData.summary.totalMarks} Answerable Marks</Badge>
                <Badge variant="neutral">
                  {blueprintData.summary.totalDisplayedQuestions} Shown ·{' '}
                  {blueprintData.summary.totalRequiredAnswers} Required
                </Badge>
              </div>
            </div>

            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-700 mb-1.5">Unit Allocation</p>
                {blueprintData.summary.units.map((u) => (
                  <div key={u.unit} className="flex justify-between">
                    <span>{u.unit}</span>
                    <span className="tabular-nums font-medium">{u.marks}m ({u.count})</span>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-700 mb-1.5">Difficulty Split</p>
                {Object.entries(blueprintData.summary.difficulty).map(([k, v]) => (
                  <div key={k} className="flex justify-between capitalize">
                    <span>{k}</span>
                    <span className="tabular-nums font-medium">{v} slot(s)</span>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-700 mb-1.5">Source Coverage</p>
                <p className="text-slate-600">{blueprintData.coverage?.note}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Q#</th>
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Topic</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Marks</th>
                    <th className="px-3 py-2">Difficulty</th>
                    <th className="px-3 py-2">Bloom's</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {blueprintData.blueprint.map((slot) => (
                    <tr key={slot.slotId}>
                      <td className="px-3 py-2 font-medium tabular-nums">
                        {slot.displayLabel}
                        {!slot.countsTowardTotal && (
                          <span className="ml-1 text-[10px] text-slate-400">(opt)</span>
                        )}
                      </td>
                      <td className="px-3 py-2">{slot.sectionName}</td>
                      <td className="px-3 py-2">{slot.unit}</td>
                      <td className="px-3 py-2 max-w-[180px] truncate">{slot.topic || '—'}</td>
                      <td className="px-3 py-2">{slot.questionType}</td>
                      <td className="px-3 py-2 tabular-nums">{slot.marks}</td>
                      <td className="px-3 py-2 capitalize">{slot.difficulty}</td>
                      <td className="px-3 py-2 capitalize">{slot.bloomLevel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4">
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                <Link to={`/patterns/${selectedPatternId}/edit`}>
                  <Button variant="secondary">Modify Pattern</Button>
                </Link>
              </div>
              <Button
                loading={starting}
                disabled={
                  !blueprintData.aiConfigured ||
                  (!blueprintData.coverage?.sufficient && !allowPartialCoverage)
                }
                onClick={handleStartGeneration}
              >
                <Sparkles className="h-4 w-4" />
                Generate Question Paper & Answer Key
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* STEP 5: Live Discrete Progress */}
      {step === 5 && job && (
        <Card className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Step 5: Generation Progress</h2>
              <p className="text-xs text-slate-500">{job.currentStage}</p>
            </div>
            <Badge
              variant={
                job.status === 'completed'
                  ? 'success'
                  : job.status === 'failed'
                    ? 'danger'
                    : 'brand'
              }
              className="capitalize"
            >
              {job.status.replace('_', ' ')}
            </Badge>
          </div>

          <div className="space-y-2">
            {JOB_STAGES.map((stage) => {
              const seen = (job.stageHistory || []).some((h) => h.stage === stage.key);
              const active = job.status === stage.key;
              return (
                <div
                  key={stage.key}
                  className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
                    active
                      ? 'border-brand-600 bg-brand-50 text-brand-900'
                      : seen
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  <span>{stage.label}</span>
                  {active ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : seen ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : null}
                </div>
              );
            })}
          </div>

          {job.status === 'failed' && job.errorDetails?.message && (
            <Alert variant="error" title="Generation Failed">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{job.errorDetails.message}</span>
              </div>
            </Alert>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            {job.status === 'failed' && job.retryCount < job.maxRetries && (
              <Button
                variant="secondary"
                onClick={async () => {
                  const retried = await generationApi.retryJob(job.id);
                  setJob(retried);
                }}
              >
                Retry Job
              </Button>
            )}
            {(job.status === 'completed' || job.status === 'partial') && job.paperId && (
              <Button onClick={() => navigate(`/papers/${job.paperId}`)}>
                Review Question Paper & Answer Key <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
