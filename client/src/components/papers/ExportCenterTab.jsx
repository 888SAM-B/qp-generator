import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, KeyRound, Lock, RefreshCw } from 'lucide-react';
import { exportsApi } from '../../api/exports.api.js';
import { templatesApi } from '../../api/templates.api.js';
import { editorApi } from '../../api/editor.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../ui/Alert.jsx';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';

export function ExportCenterTab({ paper }) {
  const [templates, setTemplates] = useState([]);
  const [versions, setVersions] = useState([]);
  const [history, setHistory] = useState([]);
  const [templateId, setTemplateId] = useState('builtin_traditional_university');
  const [versionId, setVersionId] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [tplData, verData, histData] = await Promise.all([
        templatesApi.list(),
        editorApi.listVersions(paper.id),
        exportsApi.getHistory(paper.id),
      ]);
      const merged = [
        ...(tplData.customTemplates || []),
        ...(tplData.builtInTemplates || []),
      ];
      setTemplates(merged);
      const defaultTpl = merged.find((t) => t.isDefault) || merged[0];
      if (defaultTpl) setTemplateId((prev) => prev || defaultTpl.id);
      setVersions(verData || []);
      setHistory(histData || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load export settings.').message);
    }
  }, [paper.id]);

  useEffect(() => {
    load();
  }, [load]);

  const triggerExport = async (documentType, format) => {
    const key = `${documentType}:${format}`;
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      const payload = { templateId };
      if (versionId) payload.versionId = versionId;

      let rec;
      if (documentType === 'question_paper' && format === 'pdf') {
        rec = await exportsApi.exportQuestionPaperPdf(paper.id, payload);
      } else if (documentType === 'question_paper' && format === 'docx') {
        rec = await exportsApi.exportQuestionPaperDocx(paper.id, payload);
      } else if (documentType === 'answer_key' && format === 'pdf') {
        rec = await exportsApi.exportAnswerKeyPdf(paper.id, payload);
      } else {
        rec = await exportsApi.exportAnswerKeyDocx(paper.id, payload);
      }

      setNotice(`Generated ${rec.fileName} (${(rec.fileSize / 1024).toFixed(1)} KB).`);
      await load();
      if (rec.signedDownloadUrl) {
        window.open(rec.signedDownloadUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(extractApiError(err, 'Export failed. Check Cloudinary configuration.').message);
      await load();
    } finally {
      setBusyKey('');
    }
  };

  const handleFreshDownload = async (exportId) => {
    setBusyKey(`dl:${exportId}`);
    setError('');
    try {
      const data = await exportsApi.getDownloadLink(exportId);
      if (data.signedDownloadUrl) {
        window.open(data.signedDownloadUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not generate signed download link.').message);
    } finally {
      setBusyKey('');
    }
  };

  const isApproved = paper.generationStatus === 'faculty_approved';

  return (
    <div className="space-y-5">
      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {!isApproved && (
        <Alert variant="warning">
          This paper is currently <strong>{paper.generationStatus.replace(/_/g, ' ')}</strong>. You can preview exports now, but approve the paper in the Approval tab before releasing final examination copies.
        </Alert>
      )}

      <Card className="p-5 space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Document Template</label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.templateName} {t.isBuiltin ? '(Built-in)' : '(Custom)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Paper Version</label>
            <select
              value={versionId}
              onChange={(e) => setVersionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Latest Live Version (v{paper.version || 1})</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNumber} — {v.approvalStatus} — {v.changeDescription?.slice(0, 40)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Student-Facing Question Paper Card */}
        <Card className="p-5 border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-brand-800" />
              <h3 className="text-sm font-semibold text-slate-900">Student Question Paper</h3>
            </div>
            <Badge variant="brand">Student-Facing</Badge>
          </div>
          <p className="text-xs text-slate-500">
            Strictly isolated pipeline. Contains ONLY examination header, instructions, sections, questions, marks, and Either/Or formatting. Zero answers included.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              loading={busyKey === 'question_paper:pdf'}
              onClick={() => triggerExport('question_paper', 'pdf')}
            >
              <Download className="h-3.5 w-3.5" /> Export QP PDF
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={busyKey === 'question_paper:docx'}
              onClick={() => triggerExport('question_paper', 'docx')}
            >
              <Download className="h-3.5 w-3.5" /> Export QP DOCX
            </Button>
          </div>
        </Card>

        {/* Confidential Faculty Answer Key Card */}
        <Card className="p-5 border-amber-200 bg-amber-50/40 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-amber-700" />
              <h3 className="text-sm font-semibold text-slate-900">Faculty Answer Key</h3>
            </div>
            <Badge variant="warning">
              <Lock className="mr-1 inline h-3 w-3" /> Confidential
            </Badge>
          </div>
          <p className="text-xs text-slate-600">
            Independent private export stored under an authenticated Cloudinary folder. Downloads always use short-lived signed URLs. Includes answers, explanations, and marking schemes.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              loading={busyKey === 'answer_key:pdf'}
              onClick={() => triggerExport('answer_key', 'pdf')}
            >
              <Download className="h-3.5 w-3.5" /> Export Key PDF
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={busyKey === 'answer_key:docx'}
              onClick={() => triggerExport('answer_key', 'docx')}
            >
              <Download className="h-3.5 w-3.5" /> Export Key DOCX
            </Button>
          </div>
        </Card>
      </div>

      {/* Export History */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Export History ({history.length})</h3>
          <Button size="sm" variant="ghost" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400">No exports generated yet for this paper.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">File</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">Version</th>
                  <th className="py-2 pr-3 font-medium">Template</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Size</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{rec.fileName}</td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={rec.documentType === 'answer_key' ? 'warning' : 'brand'}>
                        {rec.documentType === 'answer_key' ? 'Answer Key' : 'Question Paper'} · {rec.format.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">v{rec.versionNumber}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{rec.templateName}</td>
                    <td className="py-2.5 pr-3">
                      <Badge
                        variant={
                          rec.generationStatus === 'completed'
                            ? 'success'
                            : rec.generationStatus === 'failed'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {rec.generationStatus}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {rec.fileSize ? `${(rec.fileSize / 1024).toFixed(1)} KB` : '—'}
                    </td>
                    <td className="py-2.5 text-right">
                      {rec.generationStatus === 'completed' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busyKey === `dl:${rec.id}`}
                          onClick={() => handleFreshDownload(rec.id)}
                        >
                          <Download className="h-3 w-3" /> Signed Link
                        </Button>
                      ) : (
                        <span className="text-[11px] text-red-600">{rec.errorMessage || 'Failed'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
