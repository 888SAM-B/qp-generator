import { Plus, Trash2 } from 'lucide-react';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS } from '../../constants/patterns.js';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';

function sumValues(entries = []) {
  return Math.round(entries.reduce((s, e) => s + (Number(e.value) || 0), 0) * 100) / 100;
}

export function UnitDistributionEditor({
  value = { mode: 'marks', entries: [] },
  onChange,
  syllabusUnits = [],
  expectedMarks = 0,
  expectedCount = 0,
  targets = null,
}) {
  const mode = value.mode || 'marks';
  const entries = value.entries || [];
  const total = sumValues(entries);
  const expected = mode === 'percentage' ? 100 : mode === 'count' ? expectedCount : expectedMarks;
  const mismatch = entries.length > 0 && total > 0 && Math.abs(total - expected) > 0.01;

  const setMode = (nextMode) => onChange({ ...value, mode: nextMode });

  const importFromSyllabus = () => {
    if (syllabusUnits.length === 0) return;
    const perUnit =
      mode === 'percentage'
        ? Math.floor((100 / syllabusUnits.length) * 10) / 10
        : mode === 'marks' && expectedMarks > 0
          ? Math.floor((expectedMarks / syllabusUnits.length) * 10) / 10
          : 0;

    onChange({
      mode,
      entries: syllabusUnits.map((u) => ({
        unitLabel: u.unitLabel,
        topics: u.topics || [],
        value: perUnit,
      })),
    });
  };

  const addUnit = () => {
    onChange({
      mode,
      entries: [...entries, { unitLabel: `Unit ${entries.length + 1}`, topics: [], value: 0 }],
    });
  };

  const updateEntry = (idx, patch) => {
    onChange({
      mode,
      entries: entries.map((e, i) => (i === idx ? { ...e, ...patch } : e)),
    });
  };

  const removeEntry = (idx) => {
    onChange({ mode, entries: entries.filter((_, i) => i !== idx) });
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Unit-wise Distribution</h3>
          <p className="text-xs text-slate-500">
            Allocate required marks, question count, or percentage per syllabus unit (internal choices counted once).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            aria-label="Unit distribution mode"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="marks">By Marks</option>
            <option value="percentage">By Percentage (%)</option>
            <option value="count">By Answer Count</option>
          </select>
          {syllabusUnits.length > 0 && (
            <Button size="sm" variant="secondary" onClick={importFromSyllabus}>
              Import Syllabus ({syllabusUnits.length})
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={addUnit}>
            <Plus className="h-3.5 w-3.5" /> Add Unit
          </Button>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
          Optional: No unit-wise constraints configured.{' '}
          {syllabusUnits.length > 0
            ? 'Click "Import Syllabus" to populate detected units from your active syllabus.'
            : 'Add units manually or process a syllabus document in Phase 2.'}
        </p>
      ) : (
        <div className="space-y-2">
          {entries.map((entry, idx) => (
            <div key={idx} className="grid grid-cols-12 items-center gap-2">
              <input
                type="text"
                value={entry.unitLabel}
                onChange={(e) => updateEntry(idx, { unitLabel: e.target.value })}
                placeholder="Unit I"
                className="col-span-7 rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-8"
              />
              <input
                type="number"
                step="0.5"
                min="0"
                value={entry.value}
                onChange={(e) => updateEntry(idx, { value: Number(e.target.value) })}
                className="col-span-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums sm:col-span-3"
              />
              <button
                type="button"
                onClick={() => removeEntry(idx)}
                aria-label="Remove unit"
                className="col-span-2 flex justify-center rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 sm:col-span-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
            <span className="text-slate-500">
              Total allocated: <strong className="tabular-nums text-slate-800">{total}</strong> /{' '}
              <span className="tabular-nums">{expected}</span>
              {mode === 'percentage' ? '%' : mode === 'count' ? ' answers' : ' marks'}
            </span>
            {mismatch && <Badge variant="danger">Sum mismatch</Badge>}
            {!mismatch && total > 0 && <Badge variant="success">Balanced</Badge>}
          </div>

          {targets?.targets?.length > 0 && mode === 'percentage' && (
            <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-slate-600">
              <span className="font-medium text-slate-500">Target marks:</span>
              {targets.targets.map((t) => (
                <Badge key={t.key} variant="neutral">
                  {t.label}: {t.targetValue}m
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function DifficultyDistributionEditor({
  value = { mode: 'percentage', entries: [] },
  onChange,
  expectedMarks = 0,
  expectedCount = 0,
  targets = null,
}) {
  const mode = value.mode || 'percentage';
  const entriesMap = new Map((value.entries || []).map((e) => [e.level, Number(e.value) || 0]));
  const total = sumValues(value.entries || []);
  const expected = mode === 'percentage' ? 100 : mode === 'count' ? expectedCount : expectedMarks;
  const mismatch = total > 0 && Math.abs(total - expected) > 0.01;

  const setLevel = (level, num) => {
    const next = DIFFICULTY_LEVELS.map(({ id }) => ({
      level: id,
      value: id === level ? Number(num) : entriesMap.get(id) ?? 0,
    }));
    onChange({ mode, entries: next });
  };

  const applyPreset = () => {
    onChange({
      mode: 'percentage',
      entries: [
        { level: 'easy', value: 30 },
        { level: 'medium', value: 50 },
        { level: 'hard', value: 20 },
      ],
    });
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Difficulty Distribution</h3>
          <p className="text-xs text-slate-500">Target split across Easy, Medium, and Hard questions.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => onChange({ ...value, mode: e.target.value })}
            aria-label="Difficulty distribution mode"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="percentage">By Percentage (%)</option>
            <option value="marks">By Marks</option>
            <option value="count">By Answer Count</option>
          </select>
          <Button size="sm" variant="secondary" onClick={applyPreset}>
            30 / 50 / 20 Preset
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {DIFFICULTY_LEVELS.map(({ id, label }) => (
          <div key={id} className="space-y-1">
            <label className="block text-xs font-medium text-slate-600">{label}</label>
            <input
              type="number"
              min="0"
              step="1"
              value={entriesMap.get(id) ?? 0}
              onChange={(e) => setLevel(id, e.target.value)}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
        <span className="text-slate-500">
          Target total: <strong className="tabular-nums text-slate-800">{total}</strong> /{' '}
          <span className="tabular-nums">{expected}</span>
          {mode === 'percentage' ? '%' : mode === 'count' ? ' answers' : ' marks'}
        </span>
        {total === 0 ? (
          <Badge variant="neutral">Optional</Badge>
        ) : mismatch ? (
          <Badge variant="danger">Sum mismatch</Badge>
        ) : (
          <Badge variant="success">Balanced</Badge>
        )}
      </div>

      {targets?.targets?.length > 0 && mode === 'percentage' && (
        <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
          <span className="font-medium text-slate-500">Target rounded marks:</span>
          {targets.targets.map((t) => (
            <Badge key={t.key} variant="brand" className="capitalize">
              {t.label}: {t.targetValue}m
            </Badge>
          ))}
        </div>
      )}
    </Card>
  );
}

export function BloomDistributionEditor({
  value = { mode: 'percentage', entries: [] },
  onChange,
  expectedMarks = 0,
  expectedCount = 0,
  targets = null,
}) {
  const mode = value.mode || 'percentage';
  const entriesMap = new Map((value.entries || []).map((e) => [e.level, Number(e.value) || 0]));
  const total = sumValues(value.entries || []);
  const expected = mode === 'percentage' ? 100 : mode === 'count' ? expectedCount : expectedMarks;
  const mismatch = total > 0 && Math.abs(total - expected) > 0.01;

  const setLevel = (level, num) => {
    const next = BLOOM_LEVELS.map(({ id }) => ({
      level: id,
      value: id === level ? Number(num) : entriesMap.get(id) ?? 0,
    }));
    onChange({ mode, entries: next });
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Bloom's Taxonomy Distribution</h3>
          <p className="text-xs text-slate-500">
            Optional cognitive-level targets passed directly to the Phase 4 blueprint generator.
          </p>
        </div>
        <select
          value={mode}
          onChange={(e) => onChange({ ...value, mode: e.target.value })}
          aria-label="Bloom distribution mode"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
        >
          <option value="percentage">By Percentage (%)</option>
          <option value="marks">By Marks</option>
          <option value="count">By Answer Count</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {BLOOM_LEVELS.map(({ id, label }) => (
          <div key={id} className="space-y-1">
            <label className="block text-xs font-medium text-slate-600">{label}</label>
            <input
              type="number"
              min="0"
              step="1"
              value={entriesMap.get(id) ?? 0}
              onChange={(e) => setLevel(id, e.target.value)}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
        <span className="text-slate-500">
          Target total: <strong className="tabular-nums text-slate-800">{total}</strong> /{' '}
          <span className="tabular-nums">{expected}</span>
          {mode === 'percentage' ? '%' : mode === 'count' ? ' answers' : ' marks'}
        </span>
        {total === 0 ? (
          <Badge variant="neutral">Optional</Badge>
        ) : mismatch ? (
          <Badge variant="danger">Sum mismatch</Badge>
        ) : (
          <Badge variant="success">Balanced</Badge>
        )}
      </div>

      {targets?.targets?.length > 0 && mode === 'percentage' && (
        <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
          {targets.targets
            .filter((t) => t.targetValue > 0)
            .map((t) => (
              <Badge key={t.key} variant="neutral" className="capitalize">
                {t.label}: {t.targetValue}m
              </Badge>
            ))}
        </div>
      )}
    </Card>
  );
}
