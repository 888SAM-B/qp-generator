import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';

export function ComingSoonPage({ title, phase, description, plannedFeatures = [] }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Badge variant="brand">{phase}</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-800">
          <Layers className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">
          Scheduled for {phase} implementation
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{description}</p>

        {plannedFeatures.length > 0 && (
          <ul className="mt-5 space-y-2 border-t border-slate-100 pt-5 text-sm text-slate-600">
            {plannedFeatures.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-800" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-slate-100 pt-5">
          <Link to="/dashboard">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Button>
          </Link>
          <Link to="/subjects">
            <Button>Manage Subjects</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <p className="text-sm font-semibold text-brand-800">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Page not found</h1>
      <p className="mt-1 text-sm text-slate-500">
        The page you requested does not exist or has been moved.
      </p>
      <Link to="/dashboard" className="mt-6">
        <Button>Go to Dashboard</Button>
      </Link>
    </div>
  );
}
