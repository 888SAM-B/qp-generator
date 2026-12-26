import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  FileText,
  GraduationCap,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { dashboardApi } from '../../api/dashboard.api.js';
import { extractApiError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';

export function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await dashboardApi.getSummary();
        if (active) setSummary(data);
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load dashboard.').message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <PageSpinner label="Loading workspace overview..." />;
  }

  const metrics = summary?.metrics || {
    totalSubjects: 0,
    totalDocuments: 0,
    totalQuestionPapers: 0,
    totalDepartments: 0,
  };

  const statCards = [
    {
      label: 'Total Subjects',
      value: metrics.totalSubjects,
      sub: `${metrics.totalDepartments} department${metrics.totalDepartments === 1 ? '' : 's'}`,
      icon: BookOpen,
      tone: 'bg-brand-50 text-brand-800',
    },
    {
      label: 'Uploaded Documents',
      value: metrics.totalDocuments,
      sub: 'Syllabi & study materials stored in Cloudinary',
      icon: FileText,
      tone: 'bg-brand-50 text-brand-800',
    },
    {
      label: 'Generated Papers',
      value: metrics.totalQuestionPapers,
      sub: 'Question papers with separate answer keys',
      icon: GraduationCap,
      tone: 'bg-brand-50 text-brand-800',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Welcome back, {user?.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.institutionName
              ? `${user.institutionName}${user.department ? ` · ${user.department}` : ''}`
              : 'Organize your academic subjects and prepare examination papers.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/subjects">
            <Button variant="secondary">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Manage Subjects
            </Button>
          </Link>
          <Link to="/generate">
            <Button>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Quick Generate
            </Button>
          </Link>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {statCards.map(({ label, value, sub, icon: Icon, tone }) => (
          <Card key={label} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{value}</p>
                <p className="mt-1 text-xs text-slate-500">{sub}</p>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Subjects */}
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your Subjects</h2>
              <p className="text-xs text-slate-500">Recently updated courses in your workspace</p>
            </div>
            <Link
              to="/subjects"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {summary?.recentSubjects?.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {summary.recentSubjects.map((subject) => (
                <Link
                  key={subject.id}
                  to={`/subjects/${subject.id}`}
                  className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="brand">{subject.code}</Badge>
                      <span className="truncate text-sm font-medium text-slate-900">
                        {subject.name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {subject.department} · {subject.semester}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No subjects yet"
              description="Create your first subject to organize syllabi, study materials, and question papers."
              action={
                <Link to="/subjects">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    Add Subject
                  </Button>
                </Link>
              }
              className="border-slate-200 bg-slate-50/50 py-8"
            />
          )}
        </Card>

        {/* Recent Generation History */}
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Generation History</h2>
              <p className="text-xs text-slate-500">Latest question papers & answer keys</p>
            </div>
            <Link
              to="/papers"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {summary?.recentGenerationHistory?.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {summary.recentGenerationHistory.map((job) => (
                <Link
                  key={job.id}
                  to={job.paperId ? `/papers/${job.paperId}` : '/papers'}
                  className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {job.subjectCode && <Badge variant="brand">{job.subjectCode}</Badge>}
                      <span className="truncate text-sm font-medium text-slate-900">
                        {job.title || 'Generation Job'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 capitalize">
                      {job.mode?.replace('_', ' ')} · {job.status}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={GraduationCap}
              title="No papers generated yet"
              description="Start a Syllabus-Based, Study-Material-Based, or Combined generation workflow."
              action={
                <Link to="/generate">
                  <Button size="sm">
                    <Sparkles className="h-4 w-4" />
                    Generate Paper
                  </Button>
                </Link>
              }
              className="border-slate-200 bg-slate-50/50 py-8"
            />
          )}
        </Card>
      </div>

      {/* Recently Used Exam Patterns */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recently Used Examination Patterns
            </h2>
            <p className="text-xs text-slate-500">
              Reusable mark distributions, sections, and internal choice rules
            </p>
          </div>
          <Link
            to="/patterns"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
          >
            Manage <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {summary?.recentPatterns?.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {summary.recentPatterns.map((pat) => (
              <Link
                key={pat.id}
                to={`/patterns/${pat.id}/edit`}
                className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/80"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-900">
                      {pat.patternName}
                    </span>
                    <Badge variant={pat.validationStatus === 'valid' ? 'success' : 'danger'}>
                      {pat.validationStatus}
                    </Badge>
                    {pat.isTemplate && <Badge variant="neutral">Template</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {pat.subjectCode ? `${pat.subjectCode} · ` : ''}
                    {pat.sections?.length || 0} sections · {pat.calculatedTotalMarks} / {pat.maximumMarks} marks
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SlidersHorizontal}
            title="No examination patterns saved"
            description="Create a dynamic examination pattern with sections, marks validation, and Either/Or choice rules."
            action={
              <Link to="/patterns/new">
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  Create Pattern
                </Button>
              </Link>
            }
            className="border-slate-200 bg-slate-50/50 py-8"
          />
        )}
      </Card>
    </div>
  );
}
