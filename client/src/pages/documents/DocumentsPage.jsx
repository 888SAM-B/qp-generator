import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus } from 'lucide-react';
import { subjectsApi } from '../../api/subjects.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState, PageSpinner } from '../../components/ui/EmptyState.jsx';
import { DocumentUploadPanel } from '../../components/documents/DocumentUploadPanel.jsx';
import { DocumentListSection } from '../../components/documents/DocumentListSection.jsx';

export function DocumentsPage() {
  const [subjects, setSubjects] = useState([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [error, setError] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const loadSubjects = useCallback(async () => {
    setLoadingSubjects(true);
    setError('');
    try {
      const res = await subjectsApi.list({ limit: 100, sort: 'name' });
      setSubjects(res.subjects);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load subjects.').message);
    } finally {
      setLoadingSubjects(false);
    }
  }, []);

  useEffect(() => {
    loadSubjects();
  }, [loadSubjects]);

  if (loadingSubjects) {
    return <PageSpinner label="Loading subjects and documents..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Document Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload syllabi and study materials (PDF, DOCX, PPTX) for private storage, text extraction, OCR, and chunking.
          </p>
        </div>
        <Link to="/subjects">
          <Button variant="secondary" size="sm">
            <Plus className="h-4 w-4" />
            Manage Subjects
          </Button>
        </Link>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {subjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Create a subject first"
          description="Every uploaded syllabus or study material must be associated with a subject."
          action={
            <Link to="/subjects">
              <Button>Go to Subjects</Button>
            </Link>
          }
        />
      ) : (
        <DocumentUploadPanel
          subjects={subjects}
          onUploaded={() => setRefreshTrigger((n) => n + 1)}
        />
      )}

      <div className="space-y-3 pt-2">
        <h2 className="text-base font-semibold text-slate-900">Uploaded Documents</h2>
        <DocumentListSection
          refreshTrigger={refreshTrigger}
          onDocumentsChanged={() => setRefreshTrigger((n) => n + 1)}
        />
      </div>
    </div>
  );
}
