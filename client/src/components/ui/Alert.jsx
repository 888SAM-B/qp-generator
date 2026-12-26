import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

const STYLES = {
  error: {
    container: 'border-red-200 bg-red-50 text-red-800',
    icon: AlertCircle,
  },
  success: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: AlertTriangle,
  },
  info: {
    container: 'border-brand-100 bg-brand-50 text-brand-900',
    icon: Info,
  },
};

export function Alert({ variant = 'info', title, children, className = '' }) {
  const style = STYLES[variant] || STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-lg border p-3.5 text-sm ${style.container} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-medium">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
