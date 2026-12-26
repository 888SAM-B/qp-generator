import { CheckCircle2, Clock, Loader2, XCircle, AlertTriangle } from 'lucide-react';
import { Badge } from '../ui/Card.jsx';

export const STATUS_CONFIG = {
  UPLOADING: { label: 'Uploading', variant: 'brand', icon: Loader2, spin: true },
  UPLOADED: { label: 'Uploaded', variant: 'brand', icon: Clock, spin: false },
  QUEUED: { label: 'Queued', variant: 'neutral', icon: Clock, spin: false },
  EXTRACTING: { label: 'Extracting Text', variant: 'brand', icon: Loader2, spin: true },
  OCR_PROCESSING: { label: 'Running OCR', variant: 'warning', icon: Loader2, spin: true },
  ORGANIZING: { label: 'Organizing Units', variant: 'brand', icon: Loader2, spin: true },
  CHUNKING: { label: 'Chunking Content', variant: 'brand', icon: Loader2, spin: true },
  COMPLETED: { label: 'Completed', variant: 'success', icon: CheckCircle2, spin: false },
  FAILED: { label: 'Failed', variant: 'danger', icon: XCircle, spin: false },
};

export const ACTIVE_STATUSES = new Set([
  'UPLOADING',
  'UPLOADED',
  'QUEUED',
  'EXTRACTING',
  'OCR_PROCESSING',
  'ORGANIZING',
  'CHUNKING',
]);

export function DocumentStatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.QUEUED;
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant} className="gap-1.5 whitespace-nowrap">
      <Icon className={`h-3 w-3 ${cfg.spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      {cfg.label}
    </Badge>
  );
}

export function ExtractionMethodBadge({ method }) {
  if (!method || method === 'none') return null;
  if (method === 'ocr') {
    return (
      <Badge variant="warning" className="gap-1 whitespace-nowrap">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        OCR-derived
      </Badge>
    );
  }
  if (method === 'hybrid') {
    return (
      <Badge variant="warning" className="gap-1 whitespace-nowrap">
        Hybrid (Native + OCR)
      </Badge>
    );
  }
  return <Badge variant="neutral">Native Text</Badge>;
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentProcessingTimeline({ status, statusHistory = [], stageMessage, error }) {
  const stages = [
    'UPLOADED',
    'QUEUED',
    'EXTRACTING',
    'OCR_PROCESSING',
    'ORGANIZING',
    'CHUNKING',
    'COMPLETED',
  ];

  const seenMap = new Map();
  for (const entry of statusHistory) {
    seenMap.set(entry.status, entry);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <DocumentStatusBadge status={status} />
        {stageMessage && <span className="text-xs text-slate-600">{stageMessage}</span>}
      </div>

      {status === 'FAILED' && error?.message && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <span className="font-semibold">{error.code ? `${error.code}: ` : ''}</span>
          {error.message}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 pt-1">
        {stages.map((step) => {
          const hist = seenMap.get(step);
          const isCurrent = status === step;
          const isSkippedOcr = step === 'OCR_PROCESSING' && !hist && status === 'COMPLETED';
          if (isSkippedOcr) return null;

          const tone = isCurrent
            ? step === 'FAILED'
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-brand-600 bg-brand-50 text-brand-900 font-medium'
            : hist
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-slate-50 text-slate-400';

          return (
            <span
              key={step}
              title={hist ? `${hist.message} (${new Date(hist.at).toLocaleTimeString()})` : step}
              className={`rounded-md border px-2 py-1 text-[11px] ${tone}`}
            >
              {STATUS_CONFIG[step]?.label || step}
            </span>
          );
        })}
      </div>
    </div>
  );
}
