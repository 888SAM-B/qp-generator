import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  FileText,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { documentsApi } from '../../api/documents.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../ui/Alert.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../ui/EmptyState.jsx';
import {
  ACTIVE_STATUSES,
  DocumentStatusBadge,
  ExtractionMethodBadge,
  formatFileSize,
} from './DocumentStatusBadge.jsx';
import { SyllabusStatusBadge } from './SyllabusEditor.jsx';

export function DocumentListSection({
  subjectId = '',
  fixedDocumentType = '',
  refreshTrigger = 0,
  onDocumentsChanged,
}) {
  const [documents, setDocuments] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [documentType, setDocumentType] = useState(fixedDocumentType);
  const [statusFilter, setStatusFilter] = useState('');

  const [reprocessTarget, setReprocessTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [activateTarget, setActivateTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadDocuments = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await documentsApi.list({
          subjectId: subjectId || undefined,
          documentType: fixedDocumentType || documentType || undefined,
          processingStatus: statusFilter || undefined,
          search: search.trim() || undefined,
          limit: 50,
        });
        setDocuments(res.documents);
        setMeta(res.meta);
      } catch (err) {
        if (!silent) {
          setError(extractApiError(err, 'Failed to load documents.').message);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [subjectId, fixedDocumentType, documentType, statusFilter, search]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDocuments();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadDocuments, refreshTrigger]);

  // Poll silently only while at least one document is actively processing
  const hasActiveJobs = documents.some((d) => ACTIVE_STATUSES.has(d.processingStatus));
  useEffect(() => {
    if (!hasActiveJobs) return undefined;
    const interval = setInterval(() => {
      loadDocuments({ silent: true });
    }, 2500);
    return () => clearInterval(interval);
  }, [hasActiveJobs, loadDocuments]);

  const handleConfirmReprocess = async () => {
    if (!reprocessTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await documentsApi.reprocess(reprocessTarget.id);
      setNotice(`Queued "${reprocessTarget.title}" for reprocessing.`);
      setReprocessTarget(null);
      await loadDocuments({ silent: true });
      onDocumentsChanged?.();
    } catch (err) {
      setError(extractApiError(err, 'Unable to reprocess document.').message);
      setReprocessTarget(null);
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
      const res = await documentsApi.remove(deleteTarget.id);
      setNotice(
        res.warning
          ? `Deleted "${deleteTarget.title}". Note: ${res.warning}`
          : `Deleted "${deleteTarget.title}" and its extracted chunks.`
      );
      setDeleteTarget(null);
      await loadDocuments({ silent: true });
      onDocumentsChanged?.();
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete document.').message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (doc, confirmReplaceActive = false) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await documentsApi.update(doc.id, {
        isActive: !doc.isActive,
        confirmReplaceActive,
      });
      setNotice(
        !doc.isActive
          ? `"${doc.title}" is now marked active.`
          : `"${doc.title}" marked inactive.`
      );
      setActivateTarget(null);
      await loadDocuments({ silent: true });
      onDocumentsChanged?.();
    } catch (err) {
      const apiErr = extractApiError(err, 'Unable to update document status.');
      if (apiErr.code === 'ACTIVE_SYLLABUS_EXISTS') {
        setActivateTarget({ doc, existing: apiErr.details?.existingActiveSyllabus });
      } else {
        setError(apiErr.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <Card className="p-3.5">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents by title or filename..."
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>

          {!fixedDocumentType && (
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              aria-label="Filter by document category"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              <option value="">All Categories</option>
              <option value="syllabus">Syllabus</option>
              <option value="study_material">Study Material</option>
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by processing status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="QUEUED">Queued</option>
            <option value="EXTRACTING">Extracting</option>
            <option value="OCR_PROCESSING">OCR Processing</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>
      </Card>

      {loading ? (
        <PageSpinner label="Loading documents..." />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents found"
          description="Upload PDF, DOCX, or PPTX files above to extract text, detect units and topics, and prepare content chunks."
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Showing {documents.length} of {meta.total} document{meta.total === 1 ? '' : 's'}
            {hasActiveJobs ? ' · Auto-refreshing active jobs' : ''}
          </p>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Document</th>
                    {!subjectId && <th className="px-4 py-3">Subject</th>}
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Extracted</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {documents.map((doc) => {
                    const isProcessing = ACTIVE_STATUSES.has(doc.processingStatus);
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5">
                          <Link
                            to={`/documents/${doc.id}`}
                            className="font-medium text-slate-900 hover:text-brand-800 hover:underline"
                          >
                            {doc.title}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="truncate max-w-[220px]">{doc.originalFilename}</span>
                            <span>· {doc.extension?.toUpperCase()}</span>
                            <span>· {formatFileSize(doc.fileSize)}</span>
                            {doc.documentType === 'syllabus' && doc.isActive && (
                              <Badge variant="success">Active Syllabus</Badge>
                            )}
                            {doc.documentType === 'syllabus' && !doc.isActive && (
                              <Badge variant="neutral">Inactive</Badge>
                            )}
                            {doc.documentType === 'syllabus' && doc.syllabusStatus && (
                              <SyllabusStatusBadge status={doc.syllabusStatus} />
                            )}
                          </div>
                        </td>

                        {!subjectId && (
                          <td className="px-4 py-3.5 text-xs text-slate-600">
                            {doc.subject ? (
                              <Link
                                to={`/subjects/${doc.subject.id}`}
                                className="hover:text-brand-800 hover:underline"
                              >
                                <span className="font-medium text-slate-800">
                                  {doc.subject.code}
                                </span>
                                <span className="block truncate max-w-[140px]">
                                  {doc.subject.name}
                                </span>
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                        )}

                        <td className="px-4 py-3.5">
                          <Badge variant={doc.documentType === 'syllabus' ? 'brand' : 'neutral'}>
                            {doc.documentType === 'syllabus' ? 'Syllabus' : 'Study Material'}
                          </Badge>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="space-y-1">
                            <DocumentStatusBadge status={doc.processingStatus} />
                            <ExtractionMethodBadge method={doc.extractionMethod} />
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          <div>{doc.extractionMeta?.chunkCount ?? 0} chunks</div>
                          <div>{doc.extractedUnits?.length ?? 0} units</div>
                          {doc.pageCount ? <div>{doc.pageCount} pages</div> : null}
                          {doc.slideCount ? <div>{doc.slideCount} slides</div> : null}
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              to={`/documents/${doc.id}`}
                              title="View details"
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-800"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            {doc.documentType === 'syllabus' && !doc.isActive && (
                              <button
                                type="button"
                                title="Set as active syllabus"
                                onClick={() => handleToggleActive(doc, false)}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                            )}
                            {doc.sourceType !== 'manual' && (
                              <button
                                type="button"
                                title="Reprocess document"
                                disabled={isProcessing}
                                onClick={() => setReprocessTarget(doc)}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                              >
                                <RefreshCw className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Delete document"
                              disabled={isProcessing}
                              onClick={() => setDeleteTarget(doc)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Reprocess Confirmation Modal */}
      <Modal
        open={Boolean(reprocessTarget)}
        onClose={() => !busy && setReprocessTarget(null)}
        title="Reprocess Document"
        description="Re-run text extraction, OCR (if needed), topic organization, and chunking."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          This will replace existing extracted units and content chunks for{' '}
          <span className="font-semibold text-slate-900">{reprocessTarget?.title}</span>.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setReprocessTarget(null)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={handleConfirmReprocess}>
            Reprocess Now
          </Button>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !busy && setDeleteTarget(null)}
        title="Delete Document"
        description="This removes the cloud file, document metadata, and all extracted content chunks."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to permanently delete{' '}
          <span className="font-semibold text-slate-900">{deleteTarget?.title}</span>?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={handleConfirmDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>

      {/* Activate Syllabus Confirmation Modal */}
      <Modal
        open={Boolean(activateTarget)}
        onClose={() => !busy && setActivateTarget(null)}
        title="Switch Active Syllabus"
        description="Only one syllabus can be active for a subject at a time."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Replace{' '}
          <span className="font-semibold text-slate-900">
            {activateTarget?.existing?.title}
          </span>{' '}
          with{' '}
          <span className="font-semibold text-slate-900">{activateTarget?.doc?.title}</span> as the
          active syllabus?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setActivateTarget(null)} disabled={busy}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={() => handleToggleActive(activateTarget.doc, true)}
          >
            Switch Active Syllabus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
