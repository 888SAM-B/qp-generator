import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Flag, ShieldCheck } from 'lucide-react';
import { editorApi } from '../../api/editor.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../ui/Alert.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';

export function ApprovalWorkflowTab({ paper, report, onChanged }) {
  const [approvals, setApprovals] = useState([]);
  const [comments, setComments] = useState('');
  const [ackWarnings, setAckWarnings] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const list = await editorApi.listApprovals(paper.id);
      setApprovals(list || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load approval history.').message);
    }
  }, [paper.id]);

  useEffect(() => {
    load();
  }, [load, paper.generationStatus]);

  const handleApprove = async () => {
    setBusy('approve');
    setError('');
    setNotice('');
    try {
      await editorApi.approvePaper(paper.id, {
        acknowledgeWarnings: ackWarnings,
        comments: comments.trim(),
      });
      setComments('');
      setNotice('Paper approved and recorded in the audit trail.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(extractApiError(err, 'Cannot approve paper.').message);
    } finally {
      setBusy('');
    }
  };

  const handleRequestReview = async () => {
    setBusy('review');
    setError('');
    setNotice('');
    try {
      await editorApi.requestReview(paper.id, comments.trim() || 'Flagged for faculty review.');
      setComments('');
      setNotice('Paper flagged for faculty review.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(extractApiError(err, 'Failed to flag paper for review.').message);
    } finally {
      setBusy('');
    }
  };

  const hasWarnings =
    (report?.contentWarnings?.length || 0) +
      (report?.unitIssues?.length || 0) +
      (report?.difficultyIssues?.length || 0) +
      (report?.bloomIssues?.length || 0) +
      (report?.answerIssues?.length || 0) >
    0;

  return (
    <div className="space-y-5">
      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand-800" />
            <h3 className="text-sm font-semibold text-slate-900">Faculty Approval Gate</h3>
          </div>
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
        </div>

        {!report?.isValid && (
          <Alert variant="error">
            Approval is blocked while structural or answer-key validation errors exist. Resolve all errors in the Validation Report tab first.
          </Alert>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Approval / Review Comments</label>
          <textarea
            rows={2}
            placeholder="Optional notes recorded in the immutable approval audit trail..."
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {hasWarnings && report?.isValid && (
          <label className="inline-flex items-center gap-2 text-xs text-amber-800">
            <input
              type="checkbox"
              checked={ackWarnings}
              onChange={(e) => setAckWarnings(e.target.checked)}
            />
            I have reviewed all non-blocking validation warnings and approve this paper anyway.
          </label>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            loading={busy === 'approve'}
            disabled={!report?.isValid || (hasWarnings && !ackWarnings) || paper.generationStatus === 'faculty_approved'}
            onClick={handleApprove}
          >
            <CheckCircle2 className="h-4 w-4" /> Approve Version v{paper.version || 1}
          </Button>
          <Button
            variant="secondary"
            loading={busy === 'review'}
            onClick={handleRequestReview}
          >
            <Flag className="h-4 w-4" /> Request Review
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Approval Audit Trail ({approvals.length})</h3>
        {approvals.length === 0 ? (
          <p className="text-xs text-slate-400">No approval events recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {approvals.map((rec) => (
              <div key={rec.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        rec.approvalStatus === 'APPROVED'
                          ? 'success'
                          : rec.approvalStatus === 'REVOKED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {rec.approvalStatus}
                    </Badge>
                    <span className="font-medium text-slate-900">v{rec.versionNumber}</span>
                    {rec.approvedByUser?.name && (
                      <span className="text-slate-500">by {rec.approvedByUser.name}</span>
                    )}
                  </div>
                  {rec.comments && <p className="text-slate-600">{rec.comments}</p>}
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(rec.approvedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
