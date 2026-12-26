import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Download,
  FileText,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { documentsApi } from '../../api/documents.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';
import {
  ACTIVE_STATUSES,
  DocumentProcessingTimeline,
  ExtractionMethodBadge,
  formatFileSize,
} from '../../components/documents/DocumentStatusBadge.jsx';
import { DocumentUploadPanel } from '../../components/documents/DocumentUploadPanel.jsx';
import {
  SyllabusEditor,
  SyllabusStatusBadge,
} from '../../components/documents/SyllabusEditor.jsx';

export function DocumentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState('topics');

  const [topicsData, setTopicsData] = useState(null);
  const [contentData, setContentData] = useState({ chunks: [], meta: { total: 0, page: 1, totalPages: 1, units: [] } });
  const [chunkSearch, setChunkSearch] = useState('');
  const [chunkUnit, setChunkUnit] = useState('');
  const [chunkMethod, setChunkMethod] = useState('');
  const [chunkPage, setChunkPage] = useState(1);
  const [loadingContent, setLoadingContent] = useState(false);

  const [reprocessOpen, setReprocessOpen] = useState(false);
  const [overwriteApprovedOpen, setOverwriteApprovedOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadDocument = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await documentsApi.getById(id);
      setDoc(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load document details.').message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  const loadTopics = useCallback(async () => {
    try {
      const data = await documentsApi.getTopics(id);
      setTopicsData(data);
    } catch {
      // Handled via document status error
    }
  }, [id]);

  const loadChunks = useCallback(async () => {
    setLoadingContent(true);
    try {
      const res = await documentsApi.getContent(id, {
        search: chunkSearch.trim() || undefined,
        unit: chunkUnit || undefined,
        extractionMethod: chunkMethod || undefined,
        page: chunkPage,
        limit: 15,
      });
      setContentData({ chunks: res.chunks, meta: res.meta });
    } catch {
      // Ignore while processing
    } finally {
      setLoadingContent(false);
    }
  }, [id, chunkSearch, chunkUnit, chunkMethod, chunkPage]);

  useEffect(() => {
    loadDocument();
    loadTopics();
  }, [loadDocument, loadTopics]);

  useEffect(() => {
    if (activeTab === 'content' && doc?.processingStatus === 'COMPLETED') {
      loadChunks();
    }
  }, [activeTab, doc?.processingStatus, loadChunks]);

  const isProcessing = doc ? ACTIVE_STATUSES.has(doc.processingStatus) : false;

  useEffect(() => {
    if (!isProcessing) return undefined;
    const interval = setInterval(async () => {
      await loadDocument({ silent: true });
      await loadTopics();
    }, 2200);
    return () => clearInterval(interval);
  }, [isProcessing, loadDocument, loadTopics]);

  const handleReprocess = async (confirmOverwriteApproved = false) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await documentsApi.reprocess(doc.id, { confirmOverwriteApproved });
      setReprocessOpen(false);
      setOverwriteApprovedOpen(false);
      setNotice(
        doc.sourceType === 'paste'
          ? 'Syllabus re-extracted from pasted text.'
          : 'Document queued for reprocessing.'
      );
      await loadDocument({ silent: true });
      await loadTopics();
    } catch (err) {
      const apiErr = extractApiError(err, 'Failed to trigger reprocessing.');
      setReprocessOpen(false);
      if (apiErr.code === 'APPROVED_SYLLABUS_PROTECTED') {
        setOverwriteApprovedOpen(true);
      } else {
        setError(apiErr.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSyllabus = async (units, approve) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updatedTopics = await documentsApi.saveSyllabusEdits(doc.id, {
        units,
        approve,
      });
      setTopicsData(updatedTopics);
      setNotice(
        approve
          ? 'Syllabus corrections saved and approved as the source of truth.'
          : 'Syllabus draft corrections saved.'
      );
      await loadDocument({ silent: true });
    } catch (err) {
      const msg = extractApiError(err, 'Unable to save syllabus changes.').message;
      setError(msg);
      throw new Error(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await documentsApi.remove(doc.id);
      navigate('/documents', { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete document.').message);
      setDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <PageSpinner label="Loading document intelligence workspace..." />;
  }

  if (error && !doc) {
    return (
      <div className="space-y-4">
        <Link
          to="/documents"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Documents
        </Link>
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  const units = topicsData?.units || doc.extractedUnits || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={doc.subject ? `/subjects/${doc.subject.id}` : '/documents'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {doc.subject ? `Back to ${doc.subject.code}` : 'Back to Documents'}
        </Link>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {/* Header Card */}
      <Card className="p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={doc.documentType === 'syllabus' ? 'brand' : 'neutral'}>
                {doc.documentType === 'syllabus' ? 'Syllabus' : 'Study Material'}
              </Badge>
              {doc.documentType === 'syllabus' && (
                <>
                  <Badge variant={doc.isActive ? 'success' : 'neutral'}>
                    {doc.isActive ? 'Active Syllabus' : 'Inactive'}
                  </Badge>
                  <SyllabusStatusBadge status={topicsData?.syllabusStatus || doc.syllabusStatus} />
                </>
              )}
              <Badge variant="neutral" className="uppercase">
                {doc.sourceType === 'manual' ? 'Manual' : doc.sourceType === 'paste' ? 'Pasted Text' : doc.extension}
              </Badge>
              <ExtractionMethodBadge method={doc.extractionMethod} />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{doc.title}</h1>
            <p className="text-sm text-slate-500">
              {doc.originalFilename} · {formatFileSize(doc.fileSize)}
              {doc.subject ? ` · ${doc.subject.code} (${doc.subject.semester})` : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {doc.signedDownloadUrl && (
              <a href={doc.signedDownloadUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              </a>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={isProcessing}
              onClick={() => setReplaceOpen(true)}
            >
              <Upload className="h-3.5 w-3.5" />
              Replace File
            </Button>
            {doc.sourceType !== 'manual' && (
              <Button
                variant="secondary"
                size="sm"
                disabled={isProcessing}
                onClick={() => setReprocessOpen(true)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reprocess
              </Button>
            )}
            <Button
              variant="danger"
              size="sm"
              disabled={isProcessing}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>

        {/* Real status pipeline */}
        <div className="mt-5 border-t border-slate-100 pt-5">
          <DocumentProcessingTimeline
            status={doc.processingStatus}
            statusHistory={doc.statusHistory}
            stageMessage={doc.processingStageMessage}
            error={doc.processingError}
          />
        </div>

        {/* Summary stats */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {doc.extension === 'pptx' ? 'Slides' : 'Pages'}
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {doc.extension === 'pptx' ? doc.slideCount ?? '—' : doc.pageCount ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Units Detected</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{units.length}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Content Chunks</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {doc.extractionMeta?.chunkCount ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Words Extracted</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {doc.extractionMeta?.wordCount?.toLocaleString() ?? 0}
            </p>
          </div>
        </div>

        {doc.extractionMeta?.ocrApplied && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <span className="font-semibold">OCR Notice:</span>{' '}
            {doc.extractionMeta.ocrPagesProcessed} page(s) were extracted via Tesseract OCR
            {doc.extractionMeta.ocrAverageConfidence !== null
              ? ` (average confidence: ${doc.extractionMeta.ocrAverageConfidence}%)`
              : ''}
            . OCR-derived text should be reviewed for accuracy before generating assessments.
          </div>
        )}

        {Array.isArray(doc.warnings) && doc.warnings.length > 0 && (
          <Alert variant="warning" title="Processing warnings" className="mt-4 text-xs">
            <ul className="list-disc space-y-1 pl-4">
              {doc.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </Alert>
        )}
      </Card>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex gap-6" aria-label="Document views">
          <button
            type="button"
            onClick={() => setActiveTab('topics')}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === 'topics'
                ? 'border-brand-800 text-brand-800'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            {doc.documentType === 'syllabus'
              ? `Review & Edit Syllabus (${units.length})`
              : `Extracted Topics (${units.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('content')}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === 'content'
                ? 'border-brand-800 text-brand-800'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
            }`}
          >
            <Layers className="h-4 w-4" />
            Content Chunks ({doc.extractionMeta?.chunkCount ?? 0})
          </button>
        </nav>
      </div>

      {/* Extracted Topics Preview / Editable Syllabus Review */}
      {activeTab === 'topics' && doc.documentType === 'syllabus' && !isProcessing ? (
        <SyllabusEditor
          key={`${doc.id}-${topicsData?.approvedAt || ''}-${topicsData?.lastEditedAt || ''}-${units.length}`}
          initialUnits={units}
          rawExtractedUnits={topicsData?.extractedUnits || doc.extractedUnits || []}
          syllabusStatus={topicsData?.syllabusStatus || doc.syllabusStatus || 'NEEDS_REVIEW'}
          sourceType={topicsData?.sourceType || doc.sourceType || 'upload'}
          hasFacultyEdits={Boolean(topicsData?.hasFacultyEdits ?? doc.hasFacultyEdits)}
          approvedAt={topicsData?.approvedAt || doc.approvedAt}
          lastEditedAt={topicsData?.lastEditedAt || doc.lastEditedAt}
          rawInputText={topicsData?.rawInputText || doc.rawInputText || ''}
          saving={busy}
          onSaveDraft={(edited) => handleSaveSyllabus(edited, false)}
          onSaveAndApprove={(edited) => handleSaveSyllabus(edited, true)}
        />
      ) : activeTab === 'topics' && (
        <div className="space-y-4">
          {units.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={isProcessing ? 'Extraction in progress...' : 'No structured units identified'}
              description={
                isProcessing
                  ? 'Units and topics will appear automatically when processing finishes.'
                  : 'Use the Content Chunks tab to inspect extracted raw text.'
              }
            />
          ) : (
            units.map((unit, idx) => (
              <Card key={`${unit.unitLabel}-${idx}`} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={unit.uncertain ? 'warning' : 'brand'}>{unit.unitLabel}</Badge>
                      {unit.title && (
                        <h3 className="text-base font-semibold text-slate-900">{unit.title}</h3>
                      )}
                      {unit.needsReview && (
                        <Badge variant="warning" className="gap-1">
                          <AlertTriangle className="h-3 w-3" /> Needs review
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs text-slate-500">
                    {unit.pageRefs?.length > 0 && (
                      <span>Pages: {unit.pageRefs.join(', ')}</span>
                    )}
                    {unit.slideRefs?.length > 0 && (
                      <span>Slides: {unit.slideRefs.join(', ')}</span>
                    )}
                  </div>
                </div>

                {unit.topics?.length > 0 ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {unit.topics.map((topic) => (
                      <div
                        key={topic.topicId}
                        className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-slate-900">{topic.title}</p>
                          {topic.extractionMethod === 'ocr' && (
                            <Badge variant="warning">OCR</Badge>
                          )}
                        </div>
                        {topic.subtopics?.length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                            {topic.subtopics.map((sub, sIdx) => (
                              <li key={sIdx}>{sub}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    No sub-headings detected inside this unit. Inspect extracted chunks for full text.
                  </p>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {/* Extracted Content Preview */}
      {activeTab === 'content' && (
        <div className="space-y-4">
          <Card className="p-3.5">
            <div className="grid gap-3 md:grid-cols-4">
              <div className="relative md:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={chunkSearch}
                  onChange={(e) => {
                    setChunkSearch(e.target.value);
                    setChunkPage(1);
                  }}
                  placeholder="Search inside extracted chunks..."
                  className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
                />
              </div>

              <select
                value={chunkUnit}
                onChange={(e) => {
                  setChunkUnit(e.target.value);
                  setChunkPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
              >
                <option value="">All Units</option>
                {contentData.meta.units?.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>

              <select
                value={chunkMethod}
                onChange={(e) => {
                  setChunkMethod(e.target.value);
                  setChunkPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
              >
                <option value="">All Methods</option>
                <option value="native">Native Text</option>
                <option value="ocr">OCR-derived</option>
              </select>
            </div>
          </Card>

          {loadingContent ? (
            <PageSpinner label="Loading content chunks..." />
          ) : contentData.chunks.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No content chunks to display"
              description={
                doc.processingStatus === 'COMPLETED'
                  ? 'No chunks matched your current filter.'
                  : 'Content chunks will be available once extraction completes.'
              }
            />
          ) : (
            <div className="space-y-3">
              {contentData.chunks.map((chunk) => (
                <Card key={chunk.id} className="p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral">#{chunk.chunkIndex + 1}</Badge>
                      <Badge variant={chunk.uncertainUnit ? 'warning' : 'brand'}>
                        {chunk.unit}
                      </Badge>
                      {chunk.topic && (
                        <span className="font-medium text-slate-700">{chunk.topic}</span>
                      )}
                      {chunk.pageNumber && (
                        <span className="text-slate-500">· Page {chunk.pageNumber}</span>
                      )}
                      {chunk.slideNumber && (
                        <span className="text-slate-500">· Slide {chunk.slideNumber}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <ExtractionMethodBadge method={chunk.extractionMethod} />
                      {chunk.ocrConfidence !== null && (
                        <span className="text-amber-700">Conf: {chunk.ocrConfidence}%</span>
                      )}
                      <span className="text-slate-400">~{chunk.tokenEstimate} tok</span>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-700">
                    {chunk.content}
                  </pre>
                </Card>
              ))}

              {contentData.meta.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-sm">
                  <span className="text-slate-500">
                    Page {contentData.meta.page} of {contentData.meta.totalPages} ({contentData.meta.total} chunks)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={chunkPage <= 1}
                      onClick={() => setChunkPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={chunkPage >= contentData.meta.totalPages}
                      onClick={() => setChunkPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Replace File Modal */}
      <Modal
        open={replaceOpen}
        onClose={() => setReplaceOpen(false)}
        title="Replace Document File"
        description="Upload a new version to replace this document and re-run extraction."
        maxWidth="max-w-xl"
      >
        <DocumentUploadPanel
          fixedSubjectId={doc.subjectId}
          defaultDocumentType={doc.documentType}
          replaceDocumentId={doc.id}
          onUploaded={(newDoc) => {
            setReplaceOpen(false);
            navigate(`/documents/${newDoc.id}`, { replace: true });
          }}
        />
      </Modal>

      {/* Reprocess Modal */}
      <Modal
        open={reprocessOpen}
        onClose={() => !busy && setReprocessOpen(false)}
        title="Reprocess Document"
        description="Re-extracts text, OCR (where needed), topics, and content chunks."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to reprocess{' '}
          <span className="font-semibold text-slate-900">{doc.title}</span>? Existing chunks will be replaced.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setReprocessOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => handleReprocess(false)}>
            Reprocess Now
          </Button>
        </div>
      </Modal>

      {/* Protected Approved Syllabus Overwrite Modal */}
      <Modal
        open={overwriteApprovedOpen}
        onClose={() => !busy && setOverwriteApprovedOpen(false)}
        title="Faculty-Approved Syllabus Protected"
        description="Re-extracting with overwrite will replace your approved corrections."
        maxWidth="max-w-md"
      >
        <Alert variant="warning" className="mb-4 text-xs">
          This syllabus has saved faculty edits or approval. Proceeding with overwrite clears your approved structure and resets status to <strong>Needs Review</strong>.
        </Alert>
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setOverwriteApprovedOpen(false)}
            disabled={busy}
          >
            Keep Approved Syllabus
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => handleReprocess(true)}
          >
            Overwrite & Re-extract
          </Button>
        </div>
      </Modal>

      {/* Delete Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => !busy && setDeleteOpen(false)}
        title="Delete Document"
        description="Permanently deletes the cloud asset and all extracted content chunks."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">{doc.title}</span>? This cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={handleDelete}>
            Delete Permanently
          </Button>
        </div>
      </Modal>
    </div>
  );
}
