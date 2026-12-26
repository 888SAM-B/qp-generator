import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { generationApi } from '../../api/generation.api.js';
import { editorApi } from '../../api/editor.api.js';
import { subjectsApi } from '../../api/subjects.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';

export function PapersPage() {
  const [papers, setPapers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0, totalPages: 1 });
  const [subjects, setSubjects] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState('');

  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        page,
        limit: 12,
        sortBy,
        sortDir: sortBy === 'title' ? 'asc' : 'desc',
        includeArchived: includeArchived ? 'true' : 'false',
      };
      if (search.trim()) params.q = search.trim();
      if (subjectId) params.subjectId = subjectId;
      if (status) params.status = status;
      if (dateFrom) params.dateFrom = dateFrom;
      if (dateTo) params.dateTo = dateTo;

      const [pRes, hRes, sRes] = await Promise.all([
        editorApi.listQuestionPapers(params),
        generationApi.listHistory({ limit: 8 }),
        subjectsApi.list({ limit: 100 }),
      ]);
      setPapers(pRes.papers || []);
      setMeta(pRes.meta || { page: 1, total: 0, totalPages: 1 });
      setJobs(hRes.jobs || []);
      setSubjects(sRes.subjects || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load question papers.').message);
    } finally {
      setLoading(false);
    }
  }, [page, search, subjectId, status, dateFrom, dateTo, sortBy, includeArchived]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDuplicate = async (paper) => {
    setBusyId(`dup:${paper.id}`);
    setError('');
    try {
      await editorApi.duplicatePaper(paper.id);
      setNotice(`Duplicated "${paper.title}".`);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to duplicate paper.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleToggleArchive = async (paper) => {
    setBusyId(`arch:${paper.id}`);
    setError('');
    try {
      await editorApi.updateQuestionPaper(paper.id, { isArchived: !paper.isArchived });
      setNotice(paper.isArchived ? `Restored "${paper.title}" from archive.` : `Archived "${paper.title}".`);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update archive status.').message);
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(`del:${deleteTarget.id}`);
    try {
      await editorApi.deletePaper(deleteTarget.id);
      setDeleteTarget(null);
      setNotice('Question paper deleted.');
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete question paper.').message);
      setDeleteTarget(null);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Question Papers Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage generated papers, edit questions and answer keys, track versions, approve, and export PDF/DOCX documents.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/templates">
            <Button variant="secondary">Doc Templates</Button>
          </Link>
          <Link to="/generate">
            <Button>
              <Plus className="h-4 w-4" />
              Generate Paper
            </Button>
          </Link>
        </div>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search title or subject code..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="faculty_approved">Approved</option>
            <option value="needs_review">Needs Review</option>
            <option value="validation_failed">Validation Failed</option>
            <option value="generated">Generated</option>
            <option value="archived">Archived</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="createdAt">Newest Created</option>
            <option value="updatedAt">Recently Modified</option>
            <option value="answerableMarks">Highest Marks</option>
            <option value="title">Title (A–Z)</option>
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 px-1">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => {
                setIncludeArchived(e.target.checked);
                setPage(1);
              }}
            />
            Show archived
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            />
          </div>
          {(search || subjectId || status || dateFrom || dateTo || includeArchived) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSubjectId('');
                setStatus('');
                setDateFrom('');
                setDateTo('');
                setIncludeArchived(false);
                setPage(1);
              }}
              className="text-brand-800 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </Card>

      {loading ? (
        <PageSpinner label="Loading question papers..." />
      ) : papers.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No matching question papers"
          description="Generate a new question paper or adjust your filter criteria."
          action={
            <Link to="/generate">
              <Button>Start Generation</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {papers.map((paper) => (
              <Card key={paper.id} className="flex flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge
                      variant={
                        paper.generationStatus === 'faculty_approved'
                          ? 'success'
                          : paper.generationStatus === 'validation_failed'
                            ? 'danger'
                            : paper.isArchived
                              ? 'neutral'
                              : 'warning'
                      }
                      className="capitalize"
                    >
                      {paper.generationStatus.replace(/_/g, ' ')}
                    </Badge>
                    <div className="flex items-center gap-1">
                      <Badge variant="neutral">v{paper.version || 1}</Badge>
                      <Badge variant="neutral" className="capitalize">
                        {paper.mode.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 line-clamp-2">{paper.title}</h3>
                  <p className="text-xs text-slate-500">
                    {paper.subject?.code ? `${paper.subject.code} · ` : ''}
                    {paper.answerableMarks} marks · {paper.totalRequiredAnswers} required answers
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Updated {new Date(paper.updatedAt || paper.createdAt).toLocaleDateString()}
                    {paper.header?.examinationDate
                      ? ` · Exam: ${new Date(paper.header.examinationDate).toLocaleDateString()}`
                      : ''}
                  </p>
                  {paper.exportCount > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {(paper.availableExports || []).slice(0, 4).map((tag) => (
                        <Badge key={tag} variant="brand" className="text-[10px]">
                          {tag.replace('question_paper:', 'QP ').replace('answer_key:', 'Key ').toUpperCase()}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    to={`/papers/${paper.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-800 hover:underline"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Open & Export
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Duplicate paper"
                      disabled={busyId === `dup:${paper.id}`}
                      onClick={() => handleDuplicate(paper)}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={paper.isArchived ? 'Restore from archive' : 'Archive paper'}
                      disabled={busyId === `arch:${paper.id}`}
                      onClick={() => handleToggleArchive(paper)}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {paper.isArchived ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Delete paper"
                      onClick={() => setDeleteTarget(paper)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} papers)
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {jobs.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Recent Generation Jobs</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {jobs.map((job) => (
              <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-medium text-slate-900">{job.title || job.subject?.code}</span>
                  <span className="ml-2 text-slate-500">{job.currentStage}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={job.status === 'completed' ? 'success' : job.status === 'failed' ? 'danger' : 'brand'}>
                    {job.status}
                  </Badge>
                  {job.status === 'failed' && job.retryCount < job.maxRetries && (
                    <button
                      type="button"
                      onClick={async () => {
                        await generationApi.retryJob(job.id);
                        await load();
                      }}
                      className="inline-flex items-center gap-1 text-brand-800 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !busyId && setDeleteTarget(null)}
        title="Delete Question Paper"
        description="Deletes the question paper, all questions, answer key, version history, and export records."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Delete <span className="font-semibold text-slate-900">{deleteTarget?.title}</span>?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={busyId === `del:${deleteTarget?.id}`} onClick={handleDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
