import { useState } from 'react';
import { ClipboardPaste, FileUp, ListPlus } from 'lucide-react';
import { documentsApi } from '../../api/documents.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../ui/Alert.jsx';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/Card.jsx';
import { Modal } from '../ui/Modal.jsx';
import { DocumentUploadPanel } from './DocumentUploadPanel.jsx';
import { SyllabusEditor, createEmptyUnit } from './SyllabusEditor.jsx';

const MODES = [
  { id: 'upload', label: 'Upload PDF / DOCX', icon: FileUp },
  { id: 'paste', label: 'Paste Syllabus Text', icon: ClipboardPaste },
  { id: 'manual', label: 'Create Manually', icon: ListPlus },
];

export function SyllabusInputPanel({ subjectId, subjectName = '', onCreated }) {
  const [mode, setMode] = useState('upload');
  const [title, setTitle] = useState(subjectName ? `${subjectName} Syllabus` : '');
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmModal, setConfirmModal] = useState(null);

  const submitPaste = async ({ confirmReplaceActive = false, setActive = true } = {}) => {
    setError('');
    if (!title.trim()) {
      setError('Enter a syllabus title.');
      return;
    }
    if (rawText.trim().length < 10) {
      setError('Paste at least 10 characters of syllabus text.');
      return;
    }
    setBusy(true);
    try {
      const doc = await documentsApi.createPastedSyllabus({
        subjectId,
        title: title.trim(),
        rawText: rawText.trim(),
        confirmReplaceActive,
        setActive,
      });
      setRawText('');
      onCreated?.(doc);
    } catch (err) {
      const apiErr = extractApiError(err, 'Unable to parse pasted syllabus.');
      if (apiErr.code === 'ACTIVE_SYLLABUS_EXISTS') {
        setConfirmModal({
          type: 'paste',
          existing: apiErr.details?.existingActiveSyllabus,
        });
      } else {
        setError(apiErr.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitManual = async (units, { approveImmediately = false, confirmReplaceActive = false, setActive = true } = {}) => {
    setError('');
    if (!title.trim()) {
      setError('Enter a syllabus title before saving.');
      return;
    }
    setBusy(true);
    try {
      const doc = await documentsApi.createManualSyllabus({
        subjectId,
        title: title.trim(),
        units,
        approveImmediately,
        confirmReplaceActive,
        setActive,
      });
      onCreated?.(doc);
    } catch (err) {
      const apiErr = extractApiError(err, 'Unable to save manual syllabus.');
      if (apiErr.code === 'ACTIVE_SYLLABUS_EXISTS') {
        setConfirmModal({
          type: 'manual',
          units,
          approveImmediately,
          existing: apiErr.details?.existingActiveSyllabus,
        });
      } else {
        setError(apiErr.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Input Method Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setMode(id);
              setError('');
            }}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:flex-none ${
              mode === id
                ? 'bg-brand-50 text-brand-800'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {mode === 'upload' && (
        <DocumentUploadPanel
          fixedSubjectId={subjectId}
          defaultDocumentType="syllabus"
          onUploaded={(doc) => onCreated?.(doc)}
        />
      )}

      {mode === 'paste' && (
        <Card className="p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Paste Syllabus Text</h3>
            <p className="text-xs text-slate-500">
              Paste your syllabus directly. We automatically detect units, modules, chapters, descriptions, topics, and subtopics, then open them for review and approval.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Syllabus Title <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., CS301 Official Syllabus 2026"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Syllabus Content <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={11}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`UNIT I - Introduction to Databases\nOverview of database concepts and architectures.\n- Data Models: Hierarchical, Network, Relational\n- ER Diagrams (Entities, Attributes, Relationships)\n\nUNIT II - Normalization\nFunctional dependencies; 1NF; 2NF; 3NF; BCNF.`}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <p className="text-[11px] text-slate-400">
              Supports UNIT I / UNIT 1 / MODULE 1 / CHAPTER 1 / PART I, bullet lists, indented subtopics, colon lists, and semicolon/comma-separated topics.
            </p>
          </div>

          <div className="flex justify-end">
            <Button loading={busy} onClick={() => submitPaste()}>
              Parse & Review Syllabus
            </Button>
          </div>
        </Card>
      )}

      {mode === 'manual' && (
        <div className="space-y-4">
          <Card className="p-4">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Syllabus Title <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., CS301 Manual Syllabus"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </Card>

          <SyllabusEditor
            initialUnits={[createEmptyUnit(0)]}
            syllabusStatus="NEEDS_REVIEW"
            sourceType="manual"
            modeLabel="Build Manually"
            saving={busy}
            onSaveDraft={(units) => submitManual(units, { approveImmediately: false })}
            onSaveAndApprove={(units) => submitManual(units, { approveImmediately: true })}
          />
        </div>
      )}

      {/* Active Syllabus Conflict Confirmation */}
      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title="Active Syllabus Already Exists"
        description="A subject should maintain one active syllabus as its source of truth."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Replace{' '}
          <span className="font-semibold text-slate-900">
            {confirmModal?.existing?.title || confirmModal?.existing?.originalFilename}
          </span>{' '}
          as the active syllabus, or save this new one as inactive?
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmModal(null)}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const modal = confirmModal;
              setConfirmModal(null);
              if (modal.type === 'paste') submitPaste({ confirmReplaceActive: false, setActive: false });
              else submitManual(modal.units, { approveImmediately: modal.approveImmediately, confirmReplaceActive: false, setActive: false });
            }}
          >
            Save as Inactive
          </Button>
          <Button
            onClick={() => {
              const modal = confirmModal;
              setConfirmModal(null);
              if (modal.type === 'paste') submitPaste({ confirmReplaceActive: true, setActive: true });
              else submitManual(modal.units, { approveImmediately: modal.approveImmediately, confirmReplaceActive: true, setActive: true });
            }}
          >
            Replace Active Syllabus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
