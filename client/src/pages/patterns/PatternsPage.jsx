import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookmarkPlus,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { patternsApi } from '../../api/patterns.api.js';
import { subjectsApi } from '../../api/subjects.api.js';
import { extractApiError } from '../../api/client.js';
import { formatDuration } from '../../constants/patterns.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';

export function PatternsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('patterns');
  const [patterns, setPatterns] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reuseTarget, setReuseTarget] = useState(null);
  const [reuseSubjectId, setReuseSubjectId] = useState('');
  const [reuseName, setReuseName] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [patRes, tplRes, subRes] = await Promise.all([
        patternsApi.list({ isTemplate: false, search: search.trim() || undefined, limit: 50 }),
        patternsApi.listTemplates({ search: search.trim() || undefined, limit: 50 }),
        subjectsApi.list({ limit: 100, sort: 'name' }),
      ]);
      setPatterns(patRes.patterns);
      setTemplates(tplRes.templates);
      setSubjects(subRes.subjects);
      if (subRes.subjects.length > 0 && !reuseSubjectId) {
        setReuseSubjectId(subRes.subjects[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load examination patterns.').message);
    } finally {
      setLoading(false);
    }
  }, [search, reuseSubjectId]);

  useEffect(() => {
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleActivate = async (pattern) => {
    setError('');
    setNotice('');
    try {
      await patternsApi.activate(pattern.id);
      setNotice(`Activated "${pattern.patternName}".`);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Cannot activate pattern.').message);
    }
  };

  const handleSaveTemplate = async (pattern) => {
    setError('');
    setNotice('');
    try {
      await patternsApi.saveAsTemplate(pattern.id, {
        patternName: `${pattern.patternName} Template`,
      });
      setNotice(`Saved "${pattern.patternName}" as a reusable template.`);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to save template.').message);
    }
  };

  const handleConfirmReuse = async () => {
    if (!reuseTarget) return;
    setBusy(true);
    setError('');
    try {
      const created = await patternsApi.duplicate(reuseTarget.id, {
        subjectId: reuseSubjectId || null,
        patternName: reuseName.trim() || `${reuseTarget.patternName} (Copy)`,
        isTemplate: false,
      });
      setReuseTarget(null);
      navigate(`/patterns/${created.id}/edit`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to duplicate pattern.').message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await patternsApi.remove(deleteTarget.id);
      setNotice(`Deleted "${deleteTarget.patternName}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete pattern.').message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const items = tab === 'templates' ? templates : patterns;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Examination Patterns
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Build validated examination structures, marks rules, internal choices, and reusable templates.
          </p>
        </div>
        <Link to="/patterns/new">
          <Button>
            <Plus className="h-4 w-4" />
            Create Pattern
          </Button>
        </Link>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {/* Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2 rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('patterns')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'patterns' ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Patterns ({patterns.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === 'templates' ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Templates ({templates.length})
          </button>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patterns or subject codes..."
            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </div>
      </div>

      {loading ? (
        <PageSpinner label="Loading examination patterns..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={SlidersHorizontal}
          title={
            tab === 'templates'
              ? 'No reusable templates saved'
              : 'No examination patterns created yet'
          }
          description={
            tab === 'templates'
              ? 'Save any pattern as a template to reuse it across subjects and semesters.'
              : 'Create your first examination pattern with dynamic sections, Either/Or rules, and automatic marks validation.'
          }
          action={
            <Link to="/patterns/new">
              <Button>
                <Plus className="h-4 w-4" />
                Create Pattern
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((pattern) => (
            <Card key={pattern.id} className="flex flex-col justify-between p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={pattern.validationStatus === 'valid' ? 'success' : 'danger'}
                    >
                      {pattern.validationStatus === 'valid' ? 'Validated' : 'Invalid'}
                    </Badge>
                    {pattern.isActive && <Badge variant="brand">Active</Badge>}
                    {pattern.isTemplate && <Badge variant="neutral">Template</Badge>}
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-slate-800">
                    {pattern.calculatedTotalMarks} / {pattern.maximumMarks} marks
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {pattern.patternName}
                  </h3>
                  <p className="text-xs text-slate-500">{pattern.examinationTitle}</p>
                </div>

                <div className="text-xs text-slate-600 space-y-0.5">
                  {pattern.subject ? (
                    <p>
                      <strong className="text-slate-800">{pattern.subject.code}</strong> ·{' '}
                      {pattern.subject.name}
                    </p>
                  ) : (
                    <p className="text-slate-400">No subject linked (reusable template)</p>
                  )}
                  <p>
                    {pattern.sections?.length || 0} sections · {pattern.totalRequiredAnswers} required answers ·{' '}
                    {formatDuration(pattern.durationMinutes)}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <div className="flex items-center gap-1">
                  <Link
                    to={`/patterns/${pattern.id}/edit`}
                    title="Edit pattern"
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-800"
                  >
                    <Pencil className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    title={tab === 'templates' ? 'Use template for subject' : 'Duplicate / reuse'}
                    onClick={() => {
                      setReuseTarget(pattern);
                      setReuseName(`${pattern.patternName} (Copy)`);
                    }}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  {!pattern.isTemplate && (
                    <button
                      type="button"
                      title="Save as template"
                      onClick={() => handleSaveTemplate(pattern)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <BookmarkPlus className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Delete pattern"
                    onClick={() => setDeleteTarget(pattern)}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {!pattern.isTemplate && !pattern.isActive && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={pattern.validationStatus !== 'valid'}
                    onClick={() => handleActivate(pattern)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Activate
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Reuse / Duplicate Modal */}
      <Modal
        open={Boolean(reuseTarget)}
        onClose={() => !busy && setReuseTarget(null)}
        title={reuseTarget?.isTemplate ? 'Reuse Template' : 'Duplicate Pattern'}
        description="Unit distributions will be automatically revalidated against the selected subject's syllabus."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">New Pattern Name</label>
            <input
              type="text"
              value={reuseName}
              onChange={(e) => setReuseName(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Target Subject</label>
            <select
              value={reuseSubjectId}
              onChange={(e) => setReuseSubjectId(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">No subject (keep unlinked)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name} ({s.semester})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setReuseTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button loading={busy} onClick={handleConfirmReuse}>
              Create Copy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !busy && setDeleteTarget(null)}
        title="Delete Examination Pattern"
        description="This action cannot be undone."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">{deleteTarget?.patternName}</span>?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={handleConfirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
