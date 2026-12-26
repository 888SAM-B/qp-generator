import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/routing/RouteGuards.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { RegisterPage } from './pages/auth/RegisterPage.jsx';
import { DashboardPage } from './pages/dashboard/DashboardPage.jsx';
import { SubjectsPage } from './pages/subjects/SubjectsPage.jsx';
import { SubjectDetailsPage } from './pages/subjects/SubjectDetailsPage.jsx';
import { SettingsPage } from './pages/settings/SettingsPage.jsx';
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
          <Route
            path="/documents"
            element={
              <ComingSoonPage
                title="Document Intelligence"
                phase="Phase 2"
                description="Private Cloudinary uploads and multi-format extraction (PDF, DOCX, PPTX) with scanned-PDF OCR detection and unit/topic structuring."
                plannedFeatures={[
                  'Magic-byte file validation and private Cloudinary asset storage',
                  'Native extraction via pdf-parse v2, mammoth, and officeparser',
                  'Automatic scanned PDF detection with Tesseract OCR fallback',
                  'Editable unit/topic syllabus tree and chunk-level page/slide references',
                ]}
              />
            }
          />
          <Route
            path="/patterns"
            element={
              <ComingSoonPage
                title="Examination Pattern Builder"
                phase="Phase 3"
                description="Configure strict section contracts including question types, marks calculation, Either/Or alternatives, unit splits, and Bloom's taxonomy targets."
                plannedFeatures={[
                  'Support for MCQ, Fill in Blanks, Short, Descriptive, Essay, Case-based, Programming & Numerical',
                  'Automatic server-side total marks calculation (including internal choices)',
                  'Unit, difficulty, and cognitive-level distribution validation',
                  'Reusable pattern templates across subjects',
                ]}
              />
            }
          />
          <Route
            path="/generate"
            element={
              <ComingSoonPage
                title="Generate Question Paper"
                phase="Phase 4"
                description="Choose Syllabus-Based or Study Material-Based generation, review the structured blueprint, and generate questions with separate answer keys via Gemini."
                plannedFeatures={[
                  'Syllabus-scoped vs. source-grounded evidence tracking',
                  'Editable question blueprint before calling Gemini',
                  'Batched structured JSON generation with bounded retries',
                  'Independent answer key engine with marking scheme cap enforcement',
                ]}
              />
            }
          />
          <Route
            path="/papers"
            element={
              <ComingSoonPage
                title="Question Papers & Exports"
                phase="Phase 4–6"
                description="Review, edit, validate, preview, and export student-facing Question Papers and separate Answer Keys in PDF and DOCX formats."
                plannedFeatures={[
                  'Faculty editor for questions, answers, ordering, and slot regeneration',
                  'Automated QA report (duplicates, marks, coverage, missing answers)',
                  'Completely separate export pipelines for Question Paper and Answer Key',
                ]}
              />
            }
          />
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
