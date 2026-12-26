import { useCallback, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  RefreshCw,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { documentsApi } from '../../api/documents.api.js';
import { extractApiError } from '../../api/client.js';
import { Button } from '../ui/Button.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Alert } from '../ui/Alert.jsx';
import { Modal } from '../ui/Modal.jsx';
import { DocumentStatusBadge, formatFileSize } from './DocumentStatusBadge.jsx';

const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.pptx'];
const MAX_CLIENT_BYTES = 25 * 1024 * 1024;

function getFileExtension(name = '') {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? `.${parts.pop()}` : '';
}

function makeQueueItem(file) {
  const ext = getFileExtension(file.name);
  const validExt = ACCEPTED_EXTENSIONS.includes(ext);
  const validSize = file.size > 0 && file.size <= MAX_CLIENT_BYTES;

  let clientError = '';
  if (!validExt) {
    clientError = 'Unsupported format. Upload PDF, DOCX, or PPTX files only.';
  } else if (file.size === 0) {
    clientError = 'File is empty (0 bytes).';
  } else if (!validSize) {
    clientError = 'File exceeds 25 MB limit.';
  }

  return {
    localId: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    file,
    ext: ext.replace('.', '').toUpperCase() || 'FILE',
    status: clientError ? 'failed' : 'ready',
    uploadProgress: 0,
    error: clientError,
    uploadedDoc: null,
  };
}

export function DocumentUploadPanel({
  subjects = [],
  fixedSubjectId = '',
  defaultDocumentType = 'syllabus',
  replaceDocumentId = '',
  onUploaded,
}) {
  const inputRef = useRef(null);
  const [subjectId, setSubjectId] = useState(fixedSubjectId || subjects[0]?.id || '');
  const [documentType, setDocumentType] = useState(defaultDocumentType);
  const [isDragging, setIsDragging] = useState(false);
  const [items, setItems] = useState([]);
  const [uploadingAll, setUploadingAll] = useState(false);
  const [confirmModal, setConfirmModal] = useState(null);

  const effectiveSubjectId = fixedSubjectId || subjectId || subjects[0]?.id || '';

  const updateItem = useCallback((localId, patch) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  }, []);

  const addFiles = useCallback((fileList) => {
    const newItems = Array.from(fileList || []).map(makeQueueItem);
    if (newItems.length > 0) {
      setItems((prev) => [...prev, ...newItems]);
    }
  }, []);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const uploadSingle = useCallback(
    async (item, { confirmReplaceActive = false, setActive = true } = {}) => {
      if (!effectiveSubjectId) {
        updateItem(item.localId, {
          status: 'failed',
          error: 'Please select a subject before uploading.',
        });
        return;
      }

      updateItem(item.localId, {
        status: 'uploading',
        uploadProgress: 0,
        error: '',
      });

      try {
        const doc = await documentsApi.upload({
          file: item.file,
          subjectId: effectiveSubjectId,
          documentType,
          confirmReplaceActive,
          setActive,
          replaceDocumentId: replaceDocumentId || undefined,
          onUploadProgress: (evt) => {
            if (evt.total) {
              const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
              updateItem(item.localId, { uploadProgress: pct });
            }
          },
        });

        updateItem(item.localId, {
          status: 'uploaded',
          uploadProgress: 100,
          uploadedDoc: doc,
          error: '',
        });
        onUploaded?.(doc);
      } catch (err) {
        const apiErr = extractApiError(err, 'Upload failed. Please retry.');
        if (apiErr.code === 'ACTIVE_SYLLABUS_EXISTS') {
          const existing = apiErr.details?.existingActiveSyllabus;
          updateItem(item.localId, { status: 'ready', uploadProgress: 0, error: '' });
          setConfirmModal({ item, existing });
          return;
        }

        updateItem(item.localId, {
          status: 'failed',
          uploadProgress: 0,
          error: apiErr.message,
        });
      }
    },
    [effectiveSubjectId, documentType, replaceDocumentId, updateItem, onUploaded]
  );

  const handleUploadAll = async () => {
    const readyItems = items.filter((it) => it.status === 'ready');
    if (readyItems.length === 0) return;
    setUploadingAll(true);
    try {
      for (const item of readyItems) {
        await uploadSingle(item);
      }
    } finally {
      setUploadingAll(false);
    }
  };

  const removeItem = (localId) => {
    setItems((prev) => prev.filter((it) => it.localId !== localId));
  };

  const readyCount = items.filter((it) => it.status === 'ready').length;

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        {!fixedSubjectId && (
          <div className="space-y-1.5">
            <label htmlFor="upload-subject" className="block text-sm font-medium text-slate-700">
              Subject <span className="text-red-600">*</span>
            </label>
            <select
              id="upload-subject"
              value={effectiveSubjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {subjects.length === 0 && <option value="">No subjects available</option>}
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name} ({s.semester})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="upload-doc-type" className="block text-sm font-medium text-slate-700">
            Document Category <span className="text-red-600">*</span>
          </label>
          <select
            id="upload-doc-type"
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value)}
            disabled={Boolean(replaceDocumentId)}
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50"
          >
            <option value="syllabus">Syllabus (Active course scope)</option>
            <option value="study_material">Study Material (Notes, textbooks, slides)</option>
          </select>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={[
          'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
          isDragging
            ? 'border-brand-600 bg-brand-50/70'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400',
        ].join(' ')}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-800 shadow-2xs ring-1 ring-slate-200">
          <UploadCloud className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-slate-900">
          Drag and drop academic documents here, or{' '}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-brand-800 underline hover:text-brand-900"
          >
            browse files
          </button>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Supports PDF (native & scanned), DOCX, and PPTX · Up to 25 MB per file · Stored privately in Cloudinary
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple={!replaceDocumentId}
          accept=".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>

      {/* Selected file queue */}
      {items.length > 0 && (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Upload Queue ({items.length})
            </p>
            {readyCount > 0 && (
              <Button size="sm" loading={uploadingAll} onClick={handleUploadAll} disabled={!effectiveSubjectId}>
                Upload {readyCount} File{readyCount === 1 ? '' : 's'}
              </Button>
            )}
          </div>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {items.map((item) => (
              <div key={item.localId} className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.file.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <Badge variant="neutral">{item.ext}</Badge>
                        <span>{formatFileSize(item.file.size)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {item.status === 'uploaded' && item.uploadedDoc && (
                      <DocumentStatusBadge status={item.uploadedDoc.processingStatus} />
                    )}
                    {item.status === 'uploading' && (
                      <span className="text-xs font-medium tabular-nums text-brand-800">
                        {item.uploadProgress}%
                      </span>
                    )}
                    {item.status === 'failed' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => uploadSingle(item)}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry
                        </Button>
                        <XCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
                      </>
                    )}
                    {item.status === 'uploaded' && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    )}
                    {item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.localId)}
                        aria-label={`Remove ${item.file.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Real network byte upload progress bar (only during HTTP upload) */}
                {item.status === 'uploading' && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-brand-800 transition-all duration-150"
                      style={{ width: `${item.uploadProgress}%` }}
                    />
                  </div>
                )}

                {item.error && (
                  <Alert variant="error" className="py-2 text-xs">
                    {item.error}
                  </Alert>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Syllabus Confirmation Modal */}
      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title="Active Syllabus Already Exists"
        description="A subject should have one clearly identifiable active syllabus."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          This subject already has an active syllabus:{' '}
          <span className="font-semibold text-slate-900">
            {confirmModal?.existing?.title || confirmModal?.existing?.originalFilename}
          </span>
          . Would you like to replace it as the active syllabus, or upload the new file as inactive?
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmModal(null)}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const target = confirmModal.item;
              setConfirmModal(null);
              uploadSingle(target, { confirmReplaceActive: false, setActive: false });
            }}
          >
            Upload as Inactive
          </Button>
          <Button
            onClick={() => {
              const target = confirmModal.item;
              setConfirmModal(null);
              uploadSingle(target, { confirmReplaceActive: true, setActive: true });
            }}
          >
            Replace Active Syllabus
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
