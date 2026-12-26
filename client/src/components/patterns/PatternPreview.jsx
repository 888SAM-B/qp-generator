import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Badge, Card } from '../ui/Card.jsx';
import { formatDuration, getQuestionTypeLabel } from '../../constants/patterns.js';

export function PatternValidationPanel({ validation, validating }) {
  if (!validation && !validating) return null;

  const errors = validation?.errors || [];
  const warnings = validation?.warnings || [];
  const info = validation?.info || [];
  const isValid = Boolean(validation?.isValid);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Pattern Validation</h3>
        {validating ? (
          <Badge variant="neutral">Checking...</Badge>
        ) : isValid ? (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" /> Valid
          </Badge>
        ) : (
          <Badge variant="danger" className="gap-1">
            <AlertCircle className="h-3 w-3" /> {errors.length} Error{errors.length === 1 ? '' : 's'}
          </Badge>
        )}
      </div>

      {errors.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-semibold text-red-800">Blocking Errors</p>
          <ul className="space-y-1 text-xs text-red-700">
            {errors.map((e, i) => (
              <li key={`${e.code}-${i}`} className="flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-900">Warnings</p>
          <ul className="space-y-1 text-xs text-amber-800">
            {warnings.map((w, i) => (
              <li key={`${w.code}-${i}`} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {info.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-brand-100 bg-brand-50/70 p-3">
          <p className="text-xs font-semibold text-brand-900">Details</p>
          <ul className="space-y-1 text-xs text-brand-800">
            {info.map((item, i) => (
              <li key={`${item.code}-${i}`} className="flex items-start gap-1.5">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{item.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isValid && errors.length === 0 && warnings.length === 0 && (
        <p className="text-xs text-emerald-700">
          All deterministic checks passed. This pattern is ready to activate as a generation contract.
        </p>
      )}
    </Card>
  );
}

export function PatternLivePreview({ pattern, calculatedSummary }) {
  const sections = pattern.sections || [];
  const breakdowns = calculatedSummary?.sectionBreakdowns || [];
  const computedTotal = calculatedSummary?.totalMarks ?? 0;
  const maxMarks = Number(pattern.maximumMarks) || 0;
  const totalMismatch = maxMarks > 0 && Math.abs(computedTotal - maxMarks) > 0.01;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Live Marks Summary
          </span>
          <Badge variant={totalMismatch ? 'danger' : 'success'}>
            {computedTotal} / {maxMarks || '—'} Marks
          </Badge>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded bg-white/10 py-1.5">
            <p className="text-slate-300">Sections</p>
            <p className="font-semibold tabular-nums">{sections.length}</p>
          </div>
          <div className="rounded bg-white/10 py-1.5">
            <p className="text-slate-300">Displayed</p>
            <p className="font-semibold tabular-nums">
              {calculatedSummary?.totalDisplayedQuestions ?? 0}
            </p>
          </div>
          <div className="rounded bg-white/10 py-1.5">
            <p className="text-slate-300">To Answer</p>
            <p className="font-semibold tabular-nums">
              {calculatedSummary?.totalRequiredAnswers ?? 0}
            </p>
          </div>
        </div>
      </div>

      {/* Formal Exam Structure Preview */}
      <div className="p-5 font-serif text-slate-900">
        <div className="border-b-2 border-slate-900 pb-3 text-center">
          {pattern.institutionName && (
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-600">
              {pattern.institutionName}
            </p>
          )}
          <p className="mt-0.5 text-xs font-bold uppercase tracking-wide">
            {pattern.department || 'DEPARTMENT'}
          </p>
          <p className="mt-0.5 text-sm font-bold uppercase">
            {pattern.examinationTitle || 'EXAMINATION TITLE'}
          </p>
          {(pattern.subjectCode || pattern.subjectName) && (
            <p className="mt-1 text-xs text-slate-700">
              {[pattern.subjectCode, pattern.subjectName].filter(Boolean).join(' — ')}
              {pattern.semester ? ` · ${pattern.semester}` : ''}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between font-sans text-[11px] font-medium text-slate-700">
            <span>Duration: {formatDuration(pattern.durationMinutes)}</span>
            <span>Maximum Marks: {maxMarks || 0}</span>
          </div>
        </div>

        <div className="mt-4 space-y-3 font-sans">
          {sections.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              Add sections to preview paper structure.
            </p>
          ) : (
            sections.map((section, idx) => {
              const b = breakdowns[idx] || {};
              const formula =
                section.marksConfiguration?.mode === 'uniform' && b.requiredAnswers > 0
                  ? `${b.requiredAnswers} × ${section.marksConfiguration.marksPerQuestion} = ${b.totalMarks ?? 0}`
                  : `${b.totalMarks ?? 0} marks`;

              return (
                <div key={section.sectionId} className="border-b border-slate-100 pb-2.5 last:border-b-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-slate-900">
                      {section.sectionName || `Section ${idx + 1}`}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-slate-800">
                      {formula}
                    </span>
                  </div>
                  {section.instructions && (
                    <p className="mt-0.5 text-[11px] italic text-slate-600">
                      {section.instructions}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                    <span>
                      {(section.questionTypes || []).map(getQuestionTypeLabel).join(', ') || 'No type'}
                    </span>
                    {b.displayedQuestions > b.requiredAnswers && (
                      <span>
                        · ({b.displayedQuestions} alternatives shown, {b.requiredAnswers} answered)
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t-2 border-slate-900 pt-2.5 font-sans text-xs font-bold">
          <span>TOTAL</span>
          <span className="tabular-nums">{computedTotal} MARKS</span>
        </div>
        <p className="mt-2 text-center font-sans text-[10px] text-slate-400">
          Structural preview only · Actual questions are generated in Phase 4
        </p>
      </div>
    </Card>
  );
}
