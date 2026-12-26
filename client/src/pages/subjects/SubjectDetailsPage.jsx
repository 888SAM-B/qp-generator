import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, FileText, GraduationCap, History, Pencil, Trash2 } from 'lucide-react';
import { subjectsApi } from '../../api/subjects.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';
import { SubjectFormModal } from './SubjectFormModal.jsx';
import { DocumentUploadPanel } from '../../components/documents/DocumentUploadPanel.jsx';
import { DocumentListSection } from '../../components/documents/DocumentListSection.jsx';
import { SyllabusInputPanel } from '../../components/documents/SyllabusInputPanel.jsx';

const TABS = [
  { id: 'syllabus', label: 'Syllabus', icon: BookOpen, phase: null },
  { id: 'materials', label: 'Study Materials', icon: FileText, phase: null },
  { id: 'history', label: 'Generation History', icon: History, phase: 'Phase 4' },
];

export function SubjectDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [subject, setSubject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('syllabus');
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [docRefresh, setDocRefresh] = useState(0);

  const loadSubject = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await subjectsApi.getById(id);
      setSubject(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load subject details.').message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadSubject();
  }, [loadSubject]);

  const handleUpdate = async (payload) => {
    const updated = await subjectsApi.update(subject.id, payload);
    setSubject(updated);
  };

  const handleDelete = async () => {
    setDeleteBusy(true);
    try {
      await subjectsApi.remove(subject.id);
      navigate('/subjects', { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete subject.').message);
      setDeleteOpen(false);
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) {
    return <PageSpinner label="Loading subject workspace..." />;
  }

  if (error || !subject) {
    return (
      <div className="space-y-4">
        <Link
          to="/subjects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Subjects
        </Link>
        <Alert variant="error">{error || 'Subject not found.'}</Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/subjects"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Subjects
      </Link>

      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">{subject.code}</Badge>
              <Badge variant="neutral">{subject.semester}</Badge>
              {subject.credits !== null && subject.credits !== undefined && (
                <Badge variant="neutral">{subject.credits} Credits</Badge>
              )}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {subject.name}
            </h1>
            <p className="text-sm text-slate-500">
              {subject.department}
              {subject.defaultInstitution ? ` · ${subject.defaultInstitution}` : ''}
            </p>
            {subject.description && (
              <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
                {subject.description}
              </p>
            )}
          </div>

          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-100 pt-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Syllabi</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {subject.stats?.syllabusCount ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Study Materials</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {subject.stats?.materialCount ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Generated Papers</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {subject.stats?.paperCount ?? 0}
            </p>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex gap-6" aria-label="Subject sections">
          {TABS.map(({ id: tabId, label, icon: Icon, phase }) => {
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={[
                  'inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors',
                  active
                    ? 'border-brand-800 text-brand-800'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700',
                ].join(' ')}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
                {phase && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                    {phase}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === 'syllabus' && (
        <div className="space-y-6">
          <SyllabusInputPanel
            subjectId={subject.id}
            subjectName={subject.name}
            onCreated={(createdDoc) => {
              setDocRefresh((n) => n + 1);
              loadSubject();
              if (createdDoc?.sourceType === 'paste' && createdDoc?.id) {
                navigate(`/documents/${createdDoc.id}`);
              }
            }}
          />
          <DocumentListSection
            subjectId={subject.id}
            fixedDocumentType="syllabus"
            refreshTrigger={docRefresh}
            onDocumentsChanged={() => {
              setDocRefresh((n) => n + 1);
              loadSubject();
            }}
          />
        </div>
      )}

      {activeTab === 'materials' && (
        <div className="space-y-6">
          <DocumentUploadPanel
            fixedSubjectId={subject.id}
            defaultDocumentType="study_material"
            onUploaded={() => {
              setDocRefresh((n) => n + 1);
              loadSubject();
            }}
          />
          <DocumentListSection
            subjectId={subject.id}
            fixedDocumentType="study_material"
            refreshTrigger={docRefresh}
            onDocumentsChanged={() => {
              setDocRefresh((n) => n + 1);
              loadSubject();
            }}
          />
        </div>
      )}

      {activeTab === 'history' && (
        <EmptyState
          icon={GraduationCap}
          title="Subject generation history (Phase 4)"
          description="All generated blueprints, question papers, answer keys, and exports associated with this subject will be tracked here."
        />
      )}

      <SubjectFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialSubject={subject}
        onSave={handleUpdate}
      />

      <Modal
        open={deleteOpen}
        onClose={() => !deleteBusy && setDeleteOpen(false)}
        title="Delete Subject"
        description="This action cannot be undone."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">
            {subject.code} — {subject.name}
          </span>
          ?
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleteBusy} onClick={handleDelete}>
            Delete Subject
          </Button>
        </div>
      </Modal>
    </div>
  );
}
