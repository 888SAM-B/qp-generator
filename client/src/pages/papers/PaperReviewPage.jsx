import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  History,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { generationApi } from '../../api/generation.api.js';
import { editorApi } from '../../api/editor.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { PageSpinner } from '../../components/ui/EmptyState.jsx';
import { ExportCenterTab } from '../../components/papers/ExportCenterTab.jsx';
import { VersionHistoryTab } from '../../components/papers/VersionHistoryTab.jsx';
import { ApprovalWorkflowTab } from '../../components/papers/ApprovalWorkflowTab.jsx';

export function PaperReviewPage() {
  const { id } = useParams();
  const [tab, setTab] = useState('paper');
  const [paper, setPaper] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [answerKey, setAnswerKey] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  const [selectedQIds, setSelectedQIds] = useState([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSectionId, setBulkSectionId] = useState('');
  const [forceReplaceEdits, setForceReplaceEdits] = useState(false);

  const [headerModalOpen, setHeaderModalOpen] = useState(false);
  const [headerDraft, setHeaderDraft] = useState({ title: '', examinationTitle: '', generalInstructionsText: '' });

  const [editQ, setEditQ] = useState(null);
  const [qForm, setQForm] = useState({
    text: '',
    instructions: '',
    marks: 2,
    unit: 'Unit I',
    topic: '',
    sectionId: '',
    sectionName: '',
    choiceGroupId: '',
    alternativeTag: '',
    optionsText: '',
  });
  const [addQOpen, setAddQOpen] = useState(false);

  const [editA, setEditA] = useState(null);
  const [aForm, setAForm] = useState({
    correctAnswer: '',
    explanation: '',
    expectedPointsText: '',
    alternativesText: '',
    stepByStepSolution: '',
    codeLanguage: '',
    codeBody: '',
    codeOutput: '',
    markingScheme: [],
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, aRes] = await Promise.all([
        editorApi.getQuestionPaper(id),
        generationApi.getAnswerKey(id),
      ]);
      setPaper(pRes.paper);
      setQuestions(pRes.questions || []);
      setReport(pRes.paper.validationReport);
      setAnswerKey(aRes.answerKey);
      setAnswers(aRes.answers || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load question paper.').message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sections = [...new Map(questions.map((q) => [q.sectionName, { sectionId: q.sectionId, sectionName: q.sectionName }])).values()];

  const openEditQuestion = (q) => {
    setEditQ(q);
    setQForm({
      text: q.text || '',
      instructions: q.instructions || '',
      marks: q.marks ?? 2,
      unit: q.unit || 'Unit I',
      topic: q.topic || '',
      sectionId: q.sectionId || '',
      sectionName: q.sectionName || '',
      choiceGroupId: q.choiceGroupId || '',
      alternativeTag: q.alternativeTag || '',
      optionsText: (q.options || []).join('\n'),
    });
  };

  const handleSaveQuestion = async () => {
    if (!editQ) return;
    setBusyId(editQ.id);
    setError('');
    try {
      const payload = {
        text: qForm.text.trim(),
        instructions: qForm.instructions.trim(),
        marks: Number(qForm.marks),
        unit: qForm.unit.trim(),
        topic: qForm.topic.trim(),
        sectionId: qForm.sectionId.trim(),
        sectionName: qForm.sectionName.trim(),
        choiceGroupId: qForm.choiceGroupId.trim() || null,
        alternativeTag: qForm.alternativeTag.trim() || null,
      };
      if (editQ.questionType === 'mcq') {
        payload.options = qForm.optionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const res = await editorApi.updateQuestion(editQ.id, payload);
      setEditQ(null);
      setNotice(
        res.approvalRevoked
          ? 'Question updated. Approval was revoked — re-approve after reviewing.'
          : 'Question updated and saved as a new revision. Linked answer flagged if changed.'
      );
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update question.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleAddQuestion = async () => {
    setBusyId('add-q');
    setError('');
    try {
      const sec = sections.find((s) => s.sectionName === qForm.sectionName) || sections[0] || { sectionId: 'sec_a', sectionName: 'PART A' };
      await editorApi.addQuestion({
        paperId: id,
        sectionId: qForm.sectionId || sec.sectionId,
        sectionName: qForm.sectionName || sec.sectionName,
        text: qForm.text.trim(),
        instructions: qForm.instructions.trim(),
        marks: Number(qForm.marks) || 2,
        unit: qForm.unit.trim() || 'Unit I',
        topic: qForm.topic.trim(),
        choiceGroupId: qForm.choiceGroupId.trim() || null,
        alternativeTag: qForm.alternativeTag.trim() || null,
      });
      setAddQOpen(false);
      setNotice('New question added and total marks recalculated.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to add question.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteQuestion = async (q) => {
    if (!window.confirm(`Delete Q${q.displayLabel}? Total marks will be recalculated.`)) return;
    setBusyId(`del:${q.id}`);
    setError('');
    try {
      await editorApi.deleteQuestion(q.id);
      setNotice(`Deleted Q${q.displayLabel}.`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete question.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleMoveQuestion = async (q, direction) => {
    const newIndex = q.orderIndex + direction;
    if (newIndex < 0 || newIndex >= questions.length) return;
    setBusyId(`mv:${q.id}`);
    try {
      await editorApi.updateQuestion(q.id, { orderIndex: newIndex });
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to reorder question.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleRegenQuestion = async (qId) => {
    setBusyId(qId);
    setError('');
    try {
      const res = await editorApi.regenerateQuestion(qId, { forceReplaceFacultyEdits: forceReplaceEdits });
      setNotice(
        res.regeneratedCount > 0
          ? 'Question regenerated. Linked answer flagged for review.'
          : res.message
      );
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to regenerate question.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleBulkRegenerate = async () => {
    setBusyId('bulk');
    setError('');
    try {
      const payload = {
        paperId: id,
        forceReplaceFacultyEdits: forceReplaceEdits,
      };
      if (bulkSectionId) {
        payload.sectionId = bulkSectionId;
      } else {
        payload.questionIds = selectedQIds;
      }
      const res = await editorApi.bulkRegenerate(payload);
      setBulkModalOpen(false);
      setSelectedQIds([]);
      setBulkSectionId('');
      setNotice(
        `Regenerated ${res.regeneratedCount} question(s).${
          res.skippedFacultyEdited?.length
            ? ` Skipped ${res.skippedFacultyEdited.length} faculty-edited question(s).`
            : ''
        }`
      );
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Bulk regeneration failed.').message);
    } finally {
      setBusyId('');
    }
  };

  const openEditAnswer = (ans) => {
    setEditA(ans);
    setAForm({
      correctAnswer: ans.correctAnswer || '',
      explanation: ans.explanation || '',
      expectedPointsText: (ans.expectedAnswerPoints || []).join('\n'),
      alternativesText: (ans.alternativeAcceptableAnswers || []).join('\n'),
      stepByStepSolution: ans.stepByStepSolution || '',
      codeLanguage: ans.codeSolution?.language || '',
      codeBody: ans.codeSolution?.code || '',
      codeOutput: ans.codeSolution?.expectedOutput || '',
      markingScheme: (ans.markingScheme || []).map((m) => ({ criterion: m.criterion, marks: m.marks })),
    });
  };

  const handleSaveAnswer = async () => {
    if (!editA) return;
    setBusyId(editA.id);
    setError('');
    try {
      await editorApi.updateAnswer(editA.id, {
        correctAnswer: aForm.correctAnswer.trim(),
        explanation: aForm.explanation.trim(),
        expectedAnswerPoints: aForm.expectedPointsText.split('\n').map((s) => s.trim()).filter(Boolean),
        alternativeAcceptableAnswers: aForm.alternativesText.split('\n').map((s) => s.trim()).filter(Boolean),
        stepByStepSolution: aForm.stepByStepSolution.trim(),
        codeSolution: {
          language: aForm.codeLanguage.trim(),
          code: aForm.codeBody,
          expectedOutput: aForm.codeOutput,
        },
        markingScheme: aForm.markingScheme
          .filter((m) => m.criterion.trim())
          .map((m) => ({ criterion: m.criterion.trim(), marks: Number(m.marks) || 0 })),
      });
      setEditA(null);
      setNotice('Answer updated and saved as a new revision.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update answer.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleRegenAnswer = async (aId) => {
    setBusyId(aId);
    setError('');
    try {
      await editorApi.regenerateAnswer(aId);
      setNotice('Answer regenerated.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to regenerate answer.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleRegenAllAnswers = async () => {
    if (!window.confirm('Regenerate all non-edited answers? Faculty-edited answers will be preserved.')) {
      return;
    }
    setBusyId('regen-all-ans');
    setError('');
    try {
      const res = await editorApi.regenerateAllAnswers(id, { forceReplaceFacultyEdits: false });
      setNotice(
        `Regenerated ${res.regeneratedCount} answer(s).${
          res.skippedFacultyEdited?.length
            ? ` Preserved ${res.skippedFacultyEdited.length} faculty-edited answer(s).`
            : ''
        }`
      );
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to regenerate answer key.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleGenerateMissingAnswers = async () => {
    setBusyId('missing-answers');
    setError('');
    try {
      const res = await generationApi.generateMissingAnswers(id);
      setNotice(
        res.generatedCount > 0
          ? `Generated ${res.generatedCount} missing answer(s) and re-ran QA validation.`
          : 'All questions already have answer records.'
      );
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate missing answers.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleSaveHeader = async () => {
    setBusyId('header');
    setError('');
    try {
      await editorApi.updateQuestionPaper(id, {
        title: headerDraft.title.trim(),
        header: {
          examinationTitle: headerDraft.examinationTitle.trim(),
          generalInstructions: headerDraft.generalInstructionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
        changeDescription: 'Updated paper title and general instructions',
      });
      setHeaderModalOpen(false);
      setNotice('Paper header and instructions updated.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update paper header.').message);
    } finally {
      setBusyId('');
    }
  };

  if (loading) return <PageSpinner label="Loading paper workspace..." />;
  if (!paper) return <Alert variant="error">{error || 'Paper not found.'}</Alert>;

  const toggleSelectQ = (qId) =>
    setSelectedQIds((prev) => (prev.includes(qId) ? prev.filter((x) => x !== qId) : [...prev, qId]));

  return (
    <div className="space-y-6">
      <Link
        to="/papers"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Question Papers
      </Link>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {report?.answerIssues?.some((i) => i.code === 'MISSING_ANSWER') && (
        <Alert variant="warning" title="Missing Answer Key Entries Detected">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs">
              {report.answerIssues.filter((i) => i.code === 'MISSING_ANSWER').length} question(s) are missing answers ({answers.length}/{questions.length} generated). Generate only the missing answer(s) to pass validation.
            </span>
            <Button size="sm" loading={busyId === 'missing-answers'} onClick={handleGenerateMissingAnswers}>
              <RefreshCw className="h-3.5 w-3.5" /> Generate Missing Answers
            </Button>
          </div>
        </Alert>
      )}

      <Card className="p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  paper.generationStatus === 'faculty_approved'
                    ? 'success'
                    : paper.generationStatus === 'validation_failed'
                      ? 'danger'
                      : 'warning'
                }
                className="capitalize"
              >
                {paper.generationStatus.replace(/_/g, ' ')}
              </Badge>
              <Badge variant="brand" className="capitalize">
                {paper.evidenceMode.replace(/_/g, ' ')}
              </Badge>
              <Badge variant="neutral">v{paper.version || 1}</Badge>
              <Badge variant="neutral">{paper.answerableMarks} Answerable Marks</Badge>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{paper.title}</h1>
            <p className="text-xs text-slate-500">
              {paper.header?.subjectCode} · {paper.header?.department} · {paper.totalDisplayedQuestions} displayed · {paper.totalRequiredAnswers} required answers
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setHeaderDraft({
                  title: paper.title || '',
                  examinationTitle: paper.header?.examinationTitle || '',
                  generalInstructionsText: (paper.header?.generalInstructions || []).join('\n'),
                });
                setHeaderModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Details
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setTab('export')}>
              <Download className="h-3.5 w-3.5" /> Export PDF / DOCX
            </Button>
            <Button size="sm" onClick={() => setTab('approval')}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Approval
            </Button>
          </div>
        </div>
      </Card>

      <div className="overflow-x-auto border-b border-slate-200">
        <nav className="-mb-px flex gap-5 whitespace-nowrap">
          {[
            { id: 'paper', label: `Question Paper (${questions.length})`, icon: FileText },
            { id: 'answers', label: `Answer Key (${answers.length})`, icon: KeyRound },
            { id: 'validation', label: 'Validation', icon: ShieldCheck },
            { id: 'versions', label: 'Versions & Compare', icon: History },
            { id: 'export', label: 'Export Center', icon: Download },
            { id: 'approval', label: 'Approval', icon: CheckCircle2 },
          ].map(({ id: tabId, label, icon: Icon }) => (
            <button
              key={tabId}
              type="button"
              onClick={() => setTab(tabId)}
              className={`inline-flex items-center gap-1.5 border-b-2 pb-3 text-sm font-medium ${
                tab === tabId
                  ? 'border-brand-800 text-brand-800'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'paper' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Badge variant="brand">Student-Facing Editor</Badge>
              <span>No answer data is loaded or rendered on this tab.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedQIds.length > 0 && (
                <Button size="sm" variant="secondary" onClick={() => setBulkModalOpen(true)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate Selected ({selectedQIds.length})
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  const defaultSec = sections[0] || { sectionId: 'sec_a', sectionName: 'PART A' };
                  setQForm({
                    text: '',
                    instructions: '',
                    marks: 2,
                    unit: 'Unit I',
                    topic: '',
                    sectionId: defaultSec.sectionId,
                    sectionName: defaultSec.sectionName,
                    choiceGroupId: '',
                    alternativeTag: '',
                    optionsText: '',
                  });
                  setAddQOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Question
              </Button>
            </div>
          </div>

          {sections.map(({ sectionId, sectionName }) => {
            const secQs = questions.filter((q) => q.sectionName === sectionName);
            return (
              <Card key={sectionName} className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <h2 className="text-base font-semibold text-slate-900">{sectionName}</h2>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setBulkSectionId(sectionId);
                      setBulkModalOpen(true);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Regenerate Section
                  </Button>
                </div>
                <div className="divide-y divide-slate-100">
                  {secQs.map((q) => (
                    <div key={q.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={selectedQIds.includes(q.id)}
                            onChange={() => toggleSelectQ(q.id)}
                            aria-label={`Select Q${q.displayLabel}`}
                          />
                          <Badge variant="brand">Q{q.displayLabel}</Badge>
                          <Badge variant="neutral">{q.marks}m</Badge>
                          <Badge variant="neutral">{q.unit}</Badge>
                          <Badge variant="neutral" className="capitalize">{q.difficulty}</Badge>
                          <Badge variant="neutral" className="capitalize">{q.bloomLevel}</Badge>
                          {q.choiceGroupId && <Badge variant="brand">Choice: {q.choiceGroupId}</Badge>}
                          {q.facultyEdited && <Badge variant="warning">Edited</Badge>}
                          <Badge
                            variant={
                              q.reviewStatus === 'FACULTY_APPROVED'
                                ? 'success'
                                : q.reviewStatus === 'SOURCE_SUPPORTED'
                                  ? 'brand'
                                  : 'warning'
                            }
                          >
                            {q.reviewStatus}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button size="sm" variant="ghost" disabled={q.orderIndex === 0} onClick={() => handleMoveQuestion(q, -1)}>
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" disabled={q.orderIndex === questions.length - 1} onClick={() => handleMoveQuestion(q, 1)}>
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => openEditQuestion(q)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button size="sm" variant="ghost" loading={busyId === q.id} onClick={() => handleRegenQuestion(q.id)}>
                            <RefreshCw className="h-3.5 w-3.5" /> Regen
                          </Button>
                          <Button size="sm" variant="ghost" loading={busyId === `del:${q.id}`} onClick={() => handleDeleteQuestion(q)}>
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </div>
                      </div>
                      {q.instructions && <p className="text-xs italic text-slate-500">Instruction: {q.instructions}</p>}
                      <p className="text-sm text-slate-900 whitespace-pre-wrap">{q.text}</p>
                      {q.options?.length > 0 && (
                        <div className="grid gap-1.5 pl-4 text-sm text-slate-700 sm:grid-cols-2">
                          {q.options.map((opt, idx) => (
                            <p key={idx}>
                              <strong>{String.fromCharCode(65 + idx)}.</strong> {opt}
                            </p>
                          ))}
                        </div>
                      )}
                      {q.sourceReferences?.length > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Sources:{' '}
                          {q.sourceReferences
                            .map((r) => `${r.documentTitle}${r.pageNumber ? ` (p.${r.pageNumber})` : r.slideNumber ? ` (slide ${r.slideNumber})` : ''}`)
                            .join('; ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'answers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              <strong>Confidential Faculty Answer Key</strong> — status: {answerKey?.overallStatus || 'GENERATED'}
            </span>
            <Button size="sm" variant="secondary" loading={busyId === 'regen-all-ans'} onClick={handleRegenAllAnswers}>
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate Full Key
            </Button>
          </div>
          {answers.map((ans) => (
            <Card key={ans.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="brand">Q{ans.displayLabel}</Badge>
                  <Badge variant="neutral">{ans.allocatedMarks} marks</Badge>
                  {ans.facultyEdited && <Badge variant="warning">Edited</Badge>}
                  <Badge
                    variant={
                      ans.needsRegeneration
                        ? 'warning'
                        : ans.reviewStatus === 'FACULTY_APPROVED'
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {ans.needsRegeneration ? 'OUTDATED — REVIEW/REGEN' : ans.reviewStatus}
                  </Badge>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEditAnswer(ans)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" loading={busyId === ans.id} onClick={() => handleRegenAnswer(ans.id)}>
                    <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                  </Button>
                </div>
              </div>

              {ans.question?.text && <p className="text-xs italic text-slate-500">{ans.question.text}</p>}

              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-900">
                <p className="text-[11px] font-semibold uppercase text-slate-500 mb-1">Correct Answer</p>
                <p className="whitespace-pre-wrap">{ans.correctAnswer}</p>
              </div>

              {ans.explanation && <p className="text-sm text-slate-700 whitespace-pre-wrap">{ans.explanation}</p>}

              {ans.expectedAnswerPoints?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-700">Expected Key Points</p>
                  <ul className="list-disc pl-5 text-xs text-slate-600 space-y-0.5 mt-1">
                    {ans.expectedAnswerPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {ans.stepByStepSolution && (
                <div className="rounded bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-wrap">
                  <strong>Step-by-step Solution:</strong> {ans.stepByStepSolution}
                </div>
              )}

              {ans.codeSolution?.code && (
                <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                  {ans.codeSolution.code}
                </pre>
              )}

              {ans.markingScheme?.length > 0 && (
                <div className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">Marking Scheme: </span>
                  {ans.markingScheme.map((m) => `${m.criterion} (${m.marks}m)`).join(' · ')}
                </div>
              )}

              {ans.alternativeAcceptableAnswers?.length > 0 && (
                <p className="text-xs text-slate-600">
                  <strong>Alternatives:</strong> {ans.alternativeAcceptableAnswers.join('; ')}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'validation' && report && (
        <div className="space-y-4">
          <Alert variant={report.isValid ? 'success' : 'error'}>
            {report.isValid
              ? 'Structural and answer-key checks passed.'
              : 'Blocking validation errors detected. Resolve before approving.'}
          </Alert>
          {[
            { title: 'Structural Errors', items: report.structuralErrors, icon: AlertCircle },
            { title: 'Unit-wise Issues', items: report.unitIssues, icon: AlertTriangle },
            { title: 'Difficulty Issues', items: report.difficultyIssues, icon: AlertTriangle },
            { title: "Bloom's Issues", items: report.bloomIssues, icon: AlertTriangle },
            { title: 'Content & Duplicate Warnings', items: report.contentWarnings, icon: AlertTriangle },
            { title: 'Answer Key Issues', items: report.answerIssues, icon: AlertTriangle },
          ].map(({ title, items, icon: Icon }) => (
            <Card key={title} className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                <Badge variant={items?.length ? 'warning' : 'success'}>{items?.length || 0}</Badge>
              </div>
              {items?.length ? (
                <ul className="space-y-1 text-xs text-slate-700">
                  {items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>{item.message}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">No issues found.</p>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'versions' && <VersionHistoryTab paper={paper} onRestored={loadAll} />}
      {tab === 'export' && <ExportCenterTab paper={paper} />}
      {tab === 'approval' && <ApprovalWorkflowTab paper={paper} report={report} onChanged={loadAll} />}

      <Modal open={headerModalOpen} onClose={() => setHeaderModalOpen(false)} title="Edit Paper Header & Instructions" maxWidth="max-w-lg">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Paper Title</label>
            <input
              value={headerDraft.title}
              onChange={(e) => setHeaderDraft((d) => ({ ...d, title: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Examination Heading</label>
            <input
              value={headerDraft.examinationTitle}
              onChange={(e) => setHeaderDraft((d) => ({ ...d, examinationTitle: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">General Instructions (one per line)</label>
            <textarea
              rows={4}
              value={headerDraft.generalInstructionsText}
              onChange={(e) => setHeaderDraft((d) => ({ ...d, generalInstructionsText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setHeaderModalOpen(false)}>Cancel</Button>
            <Button loading={busyId === 'header'} onClick={handleSaveHeader}>Save Details</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editQ) || addQOpen}
        onClose={() => {
          setEditQ(null);
          setAddQOpen(false);
        }}
        title={editQ ? `Edit Q${editQ.displayLabel}` : 'Add New Question'}
        maxWidth="max-w-xl"
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Question Text *</label>
            <textarea
              rows={4}
              value={qForm.text}
              onChange={(e) => setQForm((f) => ({ ...f, text: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Question Instructions (optional)</label>
            <input
              value={qForm.instructions}
              onChange={(e) => setQForm((f) => ({ ...f, instructions: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Marks</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={qForm.marks}
                onChange={(e) => setQForm((f) => ({ ...f, marks: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Unit</label>
              <input
                value={qForm.unit}
                onChange={(e) => setQForm((f) => ({ ...f, unit: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
              <input
                value={qForm.sectionName}
                onChange={(e) => setQForm((f) => ({ ...f, sectionName: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Choice Group ID (Either/Or)</label>
              <input
                placeholder="e.g. g_11"
                value={qForm.choiceGroupId}
                onChange={(e) => setQForm((f) => ({ ...f, choiceGroupId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Alternative Tag (a / b)</label>
              <input
                placeholder="a"
                value={qForm.alternativeTag}
                onChange={(e) => setQForm((f) => ({ ...f, alternativeTag: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          {editQ?.questionType === 'mcq' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">MCQ Options (one per line)</label>
              <textarea
                rows={4}
                value={qForm.optionsText}
                onChange={(e) => setQForm((f) => ({ ...f, optionsText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setEditQ(null);
                setAddQOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={busyId === editQ?.id || busyId === 'add-q'}
              onClick={editQ ? handleSaveQuestion : handleAddQuestion}
            >
              {editQ ? 'Save Question' : 'Add Question'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(editA)} onClose={() => setEditA(null)} title={`Edit Answer for Q${editA?.displayLabel} (${editA?.allocatedMarks}m)`} maxWidth="max-w-2xl">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Correct Answer *</label>
            <textarea
              rows={3}
              value={aForm.correctAnswer}
              onChange={(e) => setAForm((f) => ({ ...f, correctAnswer: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Explanation</label>
            <textarea
              rows={2}
              value={aForm.explanation}
              onChange={(e) => setAForm((f) => ({ ...f, explanation: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Expected Points (one per line)</label>
              <textarea
                rows={3}
                value={aForm.expectedPointsText}
                onChange={(e) => setAForm((f) => ({ ...f, expectedPointsText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Alternative Acceptable Answers</label>
              <textarea
                rows={3}
                value={aForm.alternativesText}
                onChange={(e) => setAForm((f) => ({ ...f, alternativesText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Step-by-step Numerical Solution</label>
            <textarea
              rows={2}
              value={aForm.stepByStepSolution}
              onChange={(e) => setAForm((f) => ({ ...f, stepByStepSolution: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Marking Scheme (max total: {editA?.allocatedMarks}m)</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setAForm((f) => ({ ...f, markingScheme: [...f.markingScheme, { criterion: '', marks: 1 }] }))
                }
              >
                <Plus className="h-3 w-3" /> Add Row
              </Button>
            </div>
            {aForm.markingScheme.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  placeholder="Criterion"
                  value={row.criterion}
                  onChange={(e) =>
                    setAForm((f) => ({
                      ...f,
                      markingScheme: f.markingScheme.map((r, i) => (i === idx ? { ...r, criterion: e.target.value } : r)),
                    }))
                  }
                  className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={row.marks}
                  onChange={(e) =>
                    setAForm((f) => ({
                      ...f,
                      markingScheme: f.markingScheme.map((r, i) => (i === idx ? { ...r, marks: e.target.value } : r)),
                    }))
                  }
                  className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAForm((f) => ({ ...f, markingScheme: f.markingScheme.filter((_, i) => i !== idx) }))
                  }
                  className="text-red-600 px-1 text-xs"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditA(null)}>Cancel</Button>
            <Button loading={busyId === editA?.id} onClick={handleSaveAnswer}>Save Answer</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={bulkModalOpen}
        onClose={() => {
          setBulkModalOpen(false);
          setBulkSectionId('');
        }}
        title={bulkSectionId ? 'Regenerate Entire Section' : `Regenerate ${selectedQIds.length} Selected Question(s)`}
        description="Preserves question IDs, marks, units, difficulty, Bloom level, and choice-group relationships."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <label className="inline-flex items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={forceReplaceEdits}
              onChange={(e) => setForceReplaceEdits(e.target.checked)}
            />
            <span>
              Replace faculty-edited questions (leave unchecked to protect manual edits).
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setBulkModalOpen(false);
                setBulkSectionId('');
              }}
            >
              Cancel
            </Button>
            <Button loading={busyId === 'bulk'} onClick={handleBulkRegenerate}>
              Regenerate Now
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
