import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { subjectsApi } from '../../api/subjects.api.js';
import { extractApiError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';
import { SubjectFormModal } from './SubjectFormModal.jsx';

export function SubjectsPage() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [meta, setMeta] = useState({ total: 0, filters: { departments: [], semesters: [] } });
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [sort, setSort] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [deletingSubject, setDeletingSubject] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadSubjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await subjectsApi.list({
        search: search.trim() || undefined,
        department: department || undefined,
        semester: semester || undefined,
        sort,
      });
      setSubjects(data.subjects);
      setMeta(data.meta);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load subjects.').message);
    } finally {
      setLoading(false);
    }
  }, [search, department, semester, sort]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSubjects();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadSubjects]);

  const handleSave = async (payload) => {
    setNotice('');
    if (editingSubject) {
      await subjectsApi.update(editingSubject.id, payload);
      setNotice(`Updated "${payload.name}".`);
    } else {
      await subjectsApi.create(payload);
      setNotice(`Created "${payload.name}".`);
    }
    await loadSubjects();
  };

  const handleConfirmDelete = async () => {
    if (!deletingSubject) return;
    setDeleteBusy(true);
    setError('');
    setNotice('');
    try {
      await subjectsApi.remove(deletingSubject.id);
      setNotice(`Deleted "${deletingSubject.name}".`);
      setDeletingSubject(null);
      await loadSubjects();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete subject.').message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const openCreate = () => {
    setEditingSubject(null);
    setFormOpen(true);
  };

  const openEdit = (subject) => {
    setEditingSubject(subject);
    setFormOpen(true);
  };

  const hasFilters = Boolean(search.trim() || department || semester);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Subjects</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage courses, syllabi, study materials, and question generation history per subject.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Subject
        </Button>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by subject name, code, or department..."
              aria-label="Search subjects"
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Filter by department"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
          >
            <option value="">All Departments</option>
            {meta.filters?.departments?.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              aria-label="Filter by semester"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              <option value="">All Semesters</option>
              {meta.filters?.semesters?.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort subjects"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              <option value="newest">Newest</option>
              <option value="name">Name</option>
              <option value="code">Code</option>
              <option value="oldest">Oldest</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Content */}
      {loading ? (
        <PageSpinner label="Loading subjects..." />
      ) : subjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={hasFilters ? 'No matching subjects found' : 'No subjects created yet'}
          description={
            hasFilters
              ? 'Try clearing your search or filters to see all subjects.'
              : 'Create your first subject to start organizing syllabi, lecture notes, and question papers.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setDepartment('');
                  setSemester('');
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Create Subject
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="text-xs text-slate-500">
            Showing {subjects.length} of {meta.total} subject{meta.total === 1 ? '' : 's'}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {subjects.map((subject) => (
              <Card key={subject.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="brand">{subject.code}</Badge>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(subject)}
                        aria-label={`Edit ${subject.name}`}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingSubject(subject)}
                        aria-label={`Delete ${subject.name}`}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-3 text-base font-semibold text-slate-900">{subject.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {subject.department} · {subject.semester}
                    {subject.credits !== null && subject.credits !== undefined
                      ? ` · ${subject.credits} cr`
                      : ''}
                  </p>
                  {subject.description && (
                    <p className="mt-2.5 line-clamp-2 text-sm text-slate-600">
                      {subject.description}
                    </p>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5">
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span>{subject.stats?.documentCount ?? 0} docs</span>
                    <span>{subject.stats?.paperCount ?? 0} papers</span>
                  </div>
                  <Link
                    to={`/subjects/${subject.id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
                  >
                    Open workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      <SubjectFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initialSubject={editingSubject}
        defaultValues={{
          department: user?.department || '',
          institutionName: user?.institutionName || '',
        }}
        onSave={handleSave}
      />

      <Modal
        open={Boolean(deletingSubject)}
        onClose={() => !deleteBusy && setDeletingSubject(null)}
        title="Delete Subject"
        description="This action cannot be undone."
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">
            {deletingSubject?.code} — {deletingSubject?.name}
          </span>
          ?
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button
            variant="secondary"
            onClick={() => setDeletingSubject(null)}
            disabled={deleteBusy}
          >
            Cancel
          </Button>
          <Button variant="danger" loading={deleteBusy} onClick={handleConfirmDelete}>
            Delete Subject
          </Button>
        </div>
      </Modal>
    </div>
  );
}
