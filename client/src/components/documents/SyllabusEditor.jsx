import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileDiff,
  GripVertical,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { Alert } from '../ui/Alert.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

export const SYLLABUS_STATUS_BADGE = {
  PROCESSING: { label: 'Processing', variant: 'brand' },
  NEEDS_REVIEW: { label: 'Needs Review', variant: 'warning' },
  APPROVED: { label: 'Approved', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
};

export function SyllabusStatusBadge({ status }) {
  if (!status) return null;
  const cfg = SYLLABUS_STATUS_BADGE[status] || { label: status, variant: 'neutral' };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function makeLocalTopicId() {
  return `topic_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyUnit(index = 0) {
  return {
    unitNumber: index + 1,
    unitLabel: `Unit ${index + 1}`,
    title: '',
    description: '',
    pageRefs: [],
    slideRefs: [],
    uncertain: false,
    needsReview: false,
    topics: [
      {
        topicId: makeLocalTopicId(),
        title: '',
        subtopics: [],
        pageRefs: [],
        slideRefs: [],
        facultyEdited: true,
      },
    ],
  };
}

export function SyllabusEditor({
  initialUnits = [],
  rawExtractedUnits = [],
  syllabusStatus = 'NEEDS_REVIEW',
  sourceType = 'upload',
  hasFacultyEdits = false,
  approvedAt = null,
  lastEditedAt = null,
  rawInputText = '',
  modeLabel = 'Review & Edit',
  saving = false,
  onSaveDraft,
  onSaveAndApprove,
}) {
  const [units, setUnits] = useState(() =>
    initialUnits.length > 0 ? JSON.parse(JSON.stringify(initialUnits)) : [createEmptyUnit(0)]
  );
  const [view, setView] = useState('edit'); // 'edit' | 'preview' | 'raw'
  const [error, setError] = useState('');
  const [deleteUnitIdx, setDeleteUnitIdx] = useState(null);
  const [subtopicDrafts, setSubtopicDrafts] = useState({});
  const dragUnitIdx = useRef(null);

  const updateUnit = (uIdx, patch) => {
    setUnits((prev) => prev.map((u, i) => (i === uIdx ? { ...u, ...patch } : u)));
  };

  const addUnit = () => {
    setUnits((prev) => [...prev, createEmptyUnit(prev.length)]);
  };

  const moveUnit = (uIdx, dir) => {
    setUnits((prev) => {
      const target = uIdx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[uIdx], next[target]] = [next[target], next[uIdx]];
      return next;
    });
  };

  const confirmDeleteUnit = () => {
    if (deleteUnitIdx === null) return;
    setUnits((prev) => prev.filter((_, i) => i !== deleteUnitIdx));
    setDeleteUnitIdx(null);
  };

  const addTopic = (uIdx) => {
    setUnits((prev) =>
      prev.map((u, i) =>
        i === uIdx
          ? {
              ...u,
              topics: [
                ...(u.topics || []),
                {
                  topicId: makeLocalTopicId(),
                  title: '',
                  subtopics: [],
                  pageRefs: [],
                  slideRefs: [],
                  facultyEdited: true,
                },
              ],
            }
          : u
      )
    );
  };

  const updateTopic = (uIdx, tIdx, patch) => {
    setUnits((prev) =>
      prev.map((u, i) =>
        i === uIdx
          ? {
              ...u,
              topics: (u.topics || []).map((t, j) =>
                j === tIdx ? { ...t, ...patch, facultyEdited: true } : t
              ),
            }
          : u
      )
    );
  };

  const deleteTopic = (uIdx, tIdx) => {
    setUnits((prev) =>
      prev.map((u, i) =>
        i === uIdx ? { ...u, topics: (u.topics || []).filter((_, j) => j !== tIdx) } : u
      )
    );
  };

  const moveTopic = (uIdx, tIdx, dir) => {
    setUnits((prev) =>
      prev.map((u, i) => {
        if (i !== uIdx) return u;
        const topics = [...(u.topics || [])];
        const target = tIdx + dir;
        if (target < 0 || target >= topics.length) return u;
        [topics[tIdx], topics[target]] = [topics[target], topics[tIdx]];
        return { ...u, topics };
      })
    );
  };

  const addSubtopic = (uIdx, tIdx) => {
    const key = `${uIdx}-${tIdx}`;
    const raw = (subtopicDrafts[key] || '').trim();
    if (!raw) return;
    const topic = units[uIdx]?.topics?.[tIdx];
    if (!topic) return;
    updateTopic(uIdx, tIdx, { subtopics: [...(topic.subtopics || []), raw] });
    setSubtopicDrafts((prev) => ({ ...prev, [key]: '' }));
  };

  const removeSubtopic = (uIdx, tIdx, sIdx) => {
    const topic = units[uIdx]?.topics?.[tIdx];
    if (!topic) return;
    updateTopic(uIdx, tIdx, {
      subtopics: (topic.subtopics || []).filter((_, k) => k !== sIdx),
    });
  };

  const prepareUnits = () => {
    if (units.length === 0) {
      setError('Add at least one unit before saving.');
      return null;
    }
    const cleaned = units.map((u, idx) => ({
      ...u,
      unitNumber: u.unitNumber ? Number(u.unitNumber) : idx + 1,
      unitLabel: String(u.unitLabel || '').trim(),
      title: String(u.title || '').trim(),
      description: String(u.description || '').trim(),
      topics: (u.topics || [])
        .map((t) => ({
          ...t,
          title: String(t.title || '').trim(),
          subtopics: (t.subtopics || []).map((s) => String(s).trim()).filter(Boolean),
        }))
        .filter((t) => t.title.length > 0),
    }));

    if (cleaned.some((u) => !u.unitLabel)) {
      setError('Every unit must have a label (e.g., Unit I or Module 1).');
      return null;
    }
    setError('');
    return cleaned;
  };

  const handleSave = async (approve) => {
    const cleaned = prepareUnits();
    if (!cleaned) return;
    try {
      if (approve) {
        await onSaveAndApprove?.(cleaned);
      } else {
        await onSaveDraft?.(cleaned);
      }
    } catch (err) {
      setError(err?.message || 'Unable to save syllabus.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Status & View Toolbar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <SyllabusStatusBadge status={syllabusStatus} />
            <Badge variant="neutral" className="capitalize">
              Source: {sourceType}
            </Badge>
            {hasFacultyEdits && <Badge variant="brand">Faculty Edited</Badge>}
            {approvedAt && (
              <span className="text-slate-500">
                Approved: {new Date(approvedAt).toLocaleString()}
              </span>
            )}
            {!approvedAt && lastEditedAt && (
              <span className="text-slate-500">
                Edited: {new Date(lastEditedAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setView('edit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                view === 'edit' ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" /> {modeLabel}
            </button>
            <button
              type="button"
              onClick={() => setView('preview')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                view === 'preview' ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </button>
            {(rawExtractedUnits.length > 0 || rawInputText) && (
              <button
                type="button"
                onClick={() => setView('raw')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  view === 'raw' ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileDiff className="h-3.5 w-3.5" /> Raw Extracted
              </button>
            )}
          </div>
        </div>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Edit Mode */}
      {view === 'edit' && (
        <div className="space-y-4">
          {units.map((unit, uIdx) => (
            <Card
              key={`unit-${uIdx}`}
              draggable
              onDragStart={() => {
                dragUnitIdx.current = uIdx;
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = dragUnitIdx.current;
                dragUnitIdx.current = null;
                if (from === null || from === uIdx) return;
                setUnits((prev) => {
                  const next = [...prev];
                  const [moved] = next.splice(from, 1);
                  next.splice(uIdx, 0, moved);
                  return next;
                });
              }}
              className="overflow-hidden border-slate-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 cursor-grab text-slate-400" />
                  <Badge variant={unit.uncertain ? 'warning' : 'brand'}>
                    {unit.unitLabel || `Unit ${uIdx + 1}`}
                  </Badge>
                  {unit.uncertain && (
                    <Badge variant="warning" className="gap-1">
                      <AlertTriangle className="h-3 w-3" /> Uncertain
                    </Badge>
                  )}
                  <span className="text-xs text-slate-500">
                    {(unit.topics || []).length} topic(s)
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={uIdx === 0}
                    onClick={() => moveUnit(uIdx, -1)}
                    title="Move unit up"
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={uIdx === units.length - 1}
                    onClick={() => moveUnit(uIdx, 1)}
                    title="Move unit down"
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteUnitIdx(uIdx)}
                    title="Delete unit"
                    className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-4 p-4">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Unit #
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={unit.unitNumber ?? ''}
                      onChange={(e) =>
                        updateUnit(uIdx, {
                          unitNumber: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Unit Label *
                    </label>
                    <input
                      type="text"
                      value={unit.unitLabel}
                      onChange={(e) =>
                        updateUnit(uIdx, { unitLabel: e.target.value, uncertain: false })
                      }
                      placeholder="Unit I"
                      className="block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Unit Title
                    </label>
                    <input
                      type="text"
                      value={unit.title || ''}
                      onChange={(e) => updateUnit(uIdx, { title: e.target.value })}
                      placeholder="e.g., Relational Database Fundamentals"
                      className="block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Unit Description (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={unit.description || ''}
                    onChange={(e) => updateUnit(uIdx, { description: e.target.value })}
                    placeholder="Brief overview or learning scope for this unit..."
                    className="block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>

                {/* Topics */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700">Topics & Subtopics</p>
                    <Button size="sm" variant="secondary" onClick={() => addTopic(uIdx)}>
                      <Plus className="h-3.5 w-3.5" /> Add Topic
                    </Button>
                  </div>

                  {(unit.topics || []).map((topic, tIdx) => {
                    const draftKey = `${uIdx}-${tIdx}`;
                    return (
                      <div
                        key={topic.topicId || draftKey}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={topic.title}
                            onChange={(e) => updateTopic(uIdx, tIdx, { title: e.target.value })}
                            placeholder="Topic title (e.g., Normalization)"
                            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                          <button
                            type="button"
                            disabled={tIdx === 0}
                            onClick={() => moveTopic(uIdx, tIdx, -1)}
                            title="Move topic up"
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={tIdx === unit.topics.length - 1}
                            onClick={() => moveTopic(uIdx, tIdx, 1)}
                            title="Move topic down"
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTopic(uIdx, tIdx)}
                            title="Delete topic"
                            className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Subtopics chips */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(topic.subtopics || []).map((sub, sIdx) => (
                            <span
                              key={`${draftKey}-sub-${sIdx}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700"
                            >
                              {sub}
                              <button
                                type="button"
                                onClick={() => removeSubtopic(uIdx, tIdx, sIdx)}
                                className="text-slate-400 hover:text-red-600"
                                aria-label={`Remove ${sub}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={subtopicDrafts[draftKey] || ''}
                              onChange={(e) =>
                                setSubtopicDrafts((prev) => ({
                                  ...prev,
                                  [draftKey]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addSubtopic(uIdx, tIdx);
                                }
                              }}
                              placeholder="+ Add subtopic"
                              className="w-36 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs focus:border-brand-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => addSubtopic(uIdx, tIdx)}
                              className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-300"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button variant="secondary" onClick={addUnit}>
              <Plus className="h-4 w-4" /> Add Unit
            </Button>

            <div className="flex flex-wrap gap-2">
              {onSaveDraft && (
                <Button variant="secondary" loading={saving} onClick={() => handleSave(false)}>
                  <Save className="h-4 w-4" />
                  Save Changes
                </Button>
              )}
              {onSaveAndApprove && (
                <Button loading={saving} onClick={() => handleSave(true)}>
                  <CheckCircle2 className="h-4 w-4" />
                  Save & Approve Syllabus
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Complete Syllabus Preview */}
      {view === 'preview' && (
        <Card className="p-6 space-y-5">
          <div className="border-b border-slate-200 pb-3">
            <h3 className="text-base font-semibold text-slate-900">Complete Syllabus Structure</h3>
            <p className="text-xs text-slate-500">
              {units.length} unit(s) · Used as the source of truth by Pattern Builder and Question Generation.
            </p>
          </div>
          {units.map((unit, idx) => (
            <div key={`prev-${idx}`} className="space-y-2 border-b border-slate-100 pb-4 last:border-b-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">{unit.unitLabel}</Badge>
                {unit.title && <h4 className="text-sm font-semibold text-slate-900">{unit.title}</h4>}
              </div>
              {unit.description && (
                <p className="text-sm text-slate-600">{unit.description}</p>
              )}
              {unit.topics?.length > 0 && (
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
                  {unit.topics.map((t, ti) => (
                    <li key={t.topicId || ti}>
                      <span className="font-medium">{t.title}</span>
                      {t.subtopics?.length > 0 && (
                        <p className="text-xs text-slate-500">{t.subtopics.join(', ')}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </Card>
      )}

      {/* Read-only Raw Extracted & Original Pasted Text Comparison */}
      {view === 'raw' && (
        <div className="space-y-4">
          <Alert variant="info" className="text-xs">
            Raw extracted data and original input text are preserved separately and are never overwritten when you edit or approve your syllabus.
          </Alert>
          {rawInputText && (
            <Card className="p-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Original Pasted Text
              </h4>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs text-slate-700">
                {rawInputText}
              </pre>
            </Card>
          )}
          {rawExtractedUnits.length > 0 && (
            <Card className="p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Raw Extracted Structure ({rawExtractedUnits.length} unit groups)
              </h4>
              {rawExtractedUnits.map((u, idx) => (
                <div key={`raw-${idx}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                    <span>{u.unitLabel}</span>
                    {u.title && <span>— {u.title}</span>}
                    {u.uncertain && <Badge variant="warning">Uncertain</Badge>}
                  </div>
                  {u.description && <p className="mt-1 text-slate-600">{u.description}</p>}
                  {u.topics?.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-slate-600">
                      {u.topics.map((t, ti) => (
                        <li key={ti}>
                          {t.title}
                          {t.subtopics?.length > 0 ? ` (${t.subtopics.join(', ')})` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {/* Confirm Delete Unit Modal */}
      <Modal
        open={deleteUnitIdx !== null}
        onClose={() => setDeleteUnitIdx(null)}
        title="Delete Unit"
        description="Confirm removing this unit and all its topics."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Remove <span className="font-semibold text-slate-900">{units[deleteUnitIdx]?.unitLabel}</span>?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteUnitIdx(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDeleteUnit}>
            Delete Unit
          </Button>
        </div>
      </Modal>
    </div>
  );
}
