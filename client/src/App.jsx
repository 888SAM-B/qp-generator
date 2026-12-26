import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/routing/RouteGuards.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { RegisterPage } from './pages/auth/RegisterPage.jsx';
import { DashboardPage } from './pages/dashboard/DashboardPage.jsx';
import { SubjectsPage } from './pages/subjects/SubjectsPage.jsx';
import { SubjectDetailsPage } from './pages/subjects/SubjectDetailsPage.jsx';
import { SettingsPage } from './pages/settings/SettingsPage.jsx';
import { DocumentsPage } from './pages/documents/DocumentsPage.jsx';
import { DocumentDetailsPage } from './pages/documents/DocumentDetailsPage.jsx';
import { PatternsPage } from './pages/patterns/PatternsPage.jsx';
import { PatternBuilderPage } from './pages/patterns/PatternBuilderPage.jsx';
import { GeneratePaperPage } from './pages/generation/GeneratePaperPage.jsx';
import { PapersPage } from './pages/papers/PapersPage.jsx';
import { PaperReviewPage } from './pages/papers/PaperReviewPage.jsx';
import { TemplatesPage } from './pages/templates/TemplatesPage.jsx';
import { ComingSoonPage, NotFoundPage } from './pages/common/ComingSoonPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/subjects" element={<SubjectsPage />} />
          <Route path="/subjects/:id" element={<SubjectDetailsPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/documents/:id" element={<DocumentDetailsPage />} />
          <Route path="/patterns" element={<PatternsPage />} />
          <Route path="/patterns/new" element={<PatternBuilderPage />} />
          <Route path="/patterns/:id/edit" element={<PatternBuilderPage />} />
          <Route path="/generate" element={<GeneratePaperPage />} />
          <Route path="/papers" element={<PapersPage />} />
          <Route path="/papers/:id" element={<PaperReviewPage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route
            path="/question-bank"
            element={
              <ComingSoonPage
                title="Question Bank"
                phase="Phase 7"
                description="Search, filter, and reuse approved questions across subjects, units, types, and difficulty levels."
              />
            }
          />
          <Route
            path="/history"
            element={
              <ComingSoonPage
                title="Generation History"
                phase="Phase 7"
                description="Audit previous generation jobs, versioned papers, and export records with duplication support."
              />
            }
          />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;
