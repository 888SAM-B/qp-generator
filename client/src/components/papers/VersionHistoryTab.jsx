import { useCallback, useEffect, useState } from 'react';
import { GitCompare, History, RotateCcw } from 'lucide-react';
import { editorApi } from '../../api/editor.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../ui/Alert.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

export function VersionHistoryTab({ paper, onRestored }) {
  const [versions, setVersions] = useState([]);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [diff, setDiff] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const list = await editorApi.listVersions(paper.id);
      setVersions(list || []);
      if (list?.length >= 2) {
        setFromId((prev) => prev || list[1].id);
        setToId((prev) => prev || list[0].id);
      } else if (list?.length === 1) {
        setToId(list[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load version history.').message);
    }
  }, [paper.id]);

  useEffect(() => {
    load();
  }, [load, paper.version]);

  const handleCompare = async () => {
    if (!fromId || !toId || fromId === toId) {
      setError('Select two different versions to compare.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await editorApi.compareVersions(paper.id, fromId, toId);
      setDiff(res);
    } catch (err) {
      setError(extractApiError(err, 'Failed to compare versions.').message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!restoreTarget) return;
    setBusy(true);
    setError('');
    try {
      await editorApi.restoreVersion(paper.id, restoreTarget.id, restoreReason);
      setRestoreTarget(null);
      setRestoreReason('');
      setNotice(`Restored Version ${restoreTarget.versionNumber} as a new revision. Re-approval is required.`);
      await load();
      onRestored?.();
    } catch (err) {
      setError(extractApiError(err, 'Failed to restore version.').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {/* Compare Two Versions */}
      {versions.length >= 2 && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-brand-800" />
            <h3 className="text-sm font-semibold text-slate-900">Compare Versions</h3>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block text-xs text-slate-500">From Version</label>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} · {v.approvalStatus}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block text-xs text-slate-500">To Version</label>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} · {v.approvalStatus}
                  </option>
                ))}
              </select>
            </div>
            <Button size="sm" loading={busy} onClick={handleCompare}>
              Compare
            </Button>
          </div>

          {diff && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <Badge variant="neutral">v{diff.from.versionNumber} → v{diff.to.versionNumber}</Badge>
                <Badge variant="brand">+{diff.summary.addedQuestions} added</Badge>
                <Badge variant="danger">-{diff.summary.removedQuestions} removed</Badge>
                <Badge variant="warning">{diff.summary.modifiedQuestions} modified Qs</Badge>
                <Badge variant="warning">{diff.summary.modifiedAnswers} modified As</Badge>
                <Badge variant="neutral">Marks Δ: {diff.summary.marksDelta > 0 ? '+' : ''}{diff.summary.marksDelta}</Badge>
              </div>
              {diff.details.modifiedQuestions.map((mq) => (
                <div key={mq.key} className="rounded bg-white p-2.5 border border-slate-200 space-y-1">
                  <p className="font-semibold text-slate-900">
                    Q{mq.displayLabel} <span className="font-normal text-slate-500">({mq.changes.join(', ')})</span>
                  </p>
                  <p className="text-red-700 line-through">{mq.before.text}</p>
                  <p className="text-emerald-700">{mq.after.text}</p>
                </div>
              ))}
              {diff.details.addedQuestions.map((aq) => (
                <p key={aq.key} className="text-emerald-700">
                  + Added Q{aq.displayLabel} ({aq.marks}m): {aq.text}
                </p>
              ))}
              {diff.details.removedQuestions.map((rq) => (
                <p key={rq.key} className="text-red-700">
                  - Removed Q{rq.displayLabel} ({rq.marks}m): {rq.text}
                </p>
              ))}
              {diff.summary.addedQuestions === 0 &&
                diff.summary.removedQuestions === 0 &&
                diff.summary.modifiedQuestions === 0 &&
                diff.summary.modifiedAnswers === 0 &&
                diff.summary.headerChanges.length === 0 && (
                  <p className="text-slate-500">No content differences detected between these revisions.</p>
                )}
            </div>
          )}
        </Card>
      )}

      {/* Version Timeline */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="h-4 w-4 text-brand-800" />
          <h3 className="text-sm font-semibold text-slate-900">Immutable Revision History ({versions.length})</h3>
        </div>
        {versions.length === 0 ? (
          <p className="text-xs text-slate-400">
            No saved revisions yet. An initial snapshot will be created automatically upon your next edit, approval, or restore.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">Version {v.versionNumber}</span>
                    {v.isCurrent && <Badge variant="brand">Current</Badge>}
                    <Badge
                      variant={
                        v.approvalStatus === 'APPROVED'
                          ? 'success'
                          : v.approvalStatus === 'VALIDATION_FAILED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {v.approvalStatus}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      {v.questionCount} Q · {v.answerCount} A · {v.answerableMarksSnapshot}m
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{v.changeDescription}</p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(v.createdAt).toLocaleString()} {v.modifiedByUser?.name ? `· ${v.modifiedByUser.name}` : ''}
                  </p>
                </div>
                {!v.isCurrent && (
                  <Button size="sm" variant="secondary" onClick={() => setRestoreTarget(v)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(restoreTarget)}
        onClose={() => !busy && setRestoreTarget(null)}
        title={`Restore Version ${restoreTarget?.versionNumber}`}
        description="Restoring is non-destructive: a brand-new revision will be created from this snapshot and re-approval will be required."
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <input
            placeholder="Optional reason for restoring..."
            value={restoreReason}
            onChange={(e) => setRestoreReason(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRestoreTarget(null)}>Cancel</Button>
            <Button loading={busy} onClick={handleRestore}>Restore as New Revision</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
