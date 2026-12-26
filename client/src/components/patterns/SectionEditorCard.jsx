import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  QUESTION_TYPES,
  SELECTION_RULES,
  makeGroupId,
} from '../../constants/patterns.js';
import { Badge, Card } from '../ui/Card.jsx';
import { Button } from '../ui/Button.jsx';

export function SectionEditorCard({
  section,
  index,
  totalSections,
  breakdown,
  onChange,
  onMove,
  onDuplicate,
  onRequestDelete,
  dragHandlers = {},
}) {
  const [expanded, setExpanded] = useState(true);

  const toggleQuestionType = (typeId) => {
    const current = section.questionTypes || [];
    const next = current.includes(typeId)
      ? current.filter((t) => t !== typeId)
      : [...current, typeId];
    onChange({ ...section, questionTypes: next });
  };

  const handleRuleChange = (nextRule) => {
    let nextSlots = section.questionSlots;
    let nextRequired = section.requiredAnswers;
    let nextGroups = section.choiceGroups || [];
    let nextInstructions = section.instructions;

    if (nextRule === 'answer_all') {
      nextRequired = nextSlots;
      nextGroups = [];
      nextInstructions = 'Answer all questions.';
    } else if (nextRule === 'answer_any_n') {
      nextRequired = Math.max(1, Math.min(nextRequired || 1, nextSlots || 1));
      nextGroups = [];
      nextInstructions = `Answer any ${nextRequired} questions.`;
    } else if (nextRule === 'either_or') {
      const pairs = Math.max(1, Math.floor((nextSlots || 2) / 2));
      nextSlots = pairs * 2;
      nextRequired = pairs;
      nextInstructions = 'Answer either (a) or (b) from each question.';
      nextGroups = Array.from({ length: pairs }, (_, i) => ({
        groupId: nextGroups[i]?.groupId || makeGroupId(i + 1),
        label: nextGroups[i]?.label || `Group ${i + 1}`,
        alternativeCount: 2,
        requiredInGroup: 1,
        marksPerAnswer: section.marksConfiguration?.marksPerQuestion || 5,
        unitLabels: nextGroups[i]?.unitLabels || [],
      }));
    } else if (nextRule === 'grouped_choice') {
      nextInstructions = 'Answer the required number of questions from each group.';
      if (nextGroups.length === 0) {
        nextGroups = [
          {
            groupId: makeGroupId(1),
            label: 'Group 1',
            alternativeCount: 3,
            requiredInGroup: 2,
            marksPerAnswer: section.marksConfiguration?.marksPerQuestion || 5,
            unitLabels: [],
          },
        ];
      }
    }

    onChange({
      ...section,
      selectionRule: nextRule,
      questionSlots: nextSlots,
      requiredAnswers: nextRequired,
      choiceGroups: nextGroups,
      instructions: nextInstructions,
    });
  };

  const updateGroup = (gi, patch) => {
    const next = (section.choiceGroups || []).map((g, idx) =>
      idx === gi ? { ...g, ...patch } : g
    );
    onChange({
      ...section,
      choiceGroups: next,
      questionSlots: next.reduce((s, g) => s + (Number(g.alternativeCount) || 0), 0),
      requiredAnswers: next.reduce((s, g) => s + (Number(g.requiredInGroup) || 0), 0),
    });
  };

  const addGroup = () => {
    const nextIdx = (section.choiceGroups?.length || 0) + 1;
    const isEitherOr = section.selectionRule === 'either_or';
    const next = [
      ...(section.choiceGroups || []),
      {
        groupId: makeGroupId(nextIdx),
        label: isEitherOr ? `Choice Group ${nextIdx}` : `Group ${nextIdx}`,
        alternativeCount: isEitherOr ? 2 : 3,
        requiredInGroup: isEitherOr ? 1 : 2,
        marksPerAnswer: section.marksConfiguration?.marksPerQuestion || 5,
        unitLabels: [],
      },
    ];
    onChange({
      ...section,
      choiceGroups: next,
      questionSlots: next.reduce((s, g) => s + (Number(g.alternativeCount) || 0), 0),
      requiredAnswers: next.reduce((s, g) => s + (Number(g.requiredInGroup) || 0), 0),
    });
  };

  const removeGroup = (gi) => {
    const next = (section.choiceGroups || []).filter((_, idx) => idx !== gi);
    onChange({
      ...section,
      choiceGroups: next,
      questionSlots: next.reduce((s, g) => s + (Number(g.alternativeCount) || 0), 0),
      requiredAnswers: next.reduce((s, g) => s + (Number(g.requiredInGroup) || 0), 0),
    });
  };

  const updateMarksConfig = (patch) => {
    const nextCfg = { ...section.marksConfiguration, ...patch };
    let nextGroups = section.choiceGroups || [];
    if (patch.marksPerQuestion !== undefined && section.selectionRule === 'either_or' && nextCfg.mode === 'uniform') {
      nextGroups = nextGroups.map((g) => ({
        ...g,
        marksPerAnswer: Number(patch.marksPerQuestion) || 0,
      }));
    }
    onChange({ ...section, marksConfiguration: nextCfg, choiceGroups: nextGroups });
  };

  const sectionMarks = breakdown?.totalMarks ?? 0;

  return (
    <Card
      className="overflow-hidden border-slate-200"
      draggable
      {...dragHandlers}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="cursor-grab text-slate-400 hover:text-slate-600"
            title="Drag to reorder section"
          >
            <GripVertical className="h-4 w-4" />
          </span>
          <Badge variant="brand">{section.sectionName || `Section ${index + 1}`}</Badge>
          <span className="text-xs font-semibold tabular-nums text-slate-800">
            {sectionMarks} marks
          </span>
          <span className="hidden text-xs text-slate-500 sm:inline">
            ({breakdown?.displayedQuestions ?? section.questionSlots} shown ·{' '}
            {breakdown?.requiredAnswers ?? section.requiredAnswers} to answer)
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            title="Move section up"
            className="rounded p-1 text-slate-500 hover:bg-slate-200/60 disabled:opacity-30"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={index === totalSections - 1}
            onClick={() => onMove(index, 1)}
            title="Move section down"
            className="rounded p-1 text-slate-500 hover:bg-slate-200/60 disabled:opacity-30"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate section"
            className="rounded p-1 text-slate-500 hover:bg-slate-200/60"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRequestDelete}
            title="Delete section"
            className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Collapse' : 'Expand'}
            className="rounded p-1 text-slate-500 hover:bg-slate-200/60"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Section Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={section.sectionName}
                onChange={(e) => onChange({ ...section, sectionName: e.target.value })}
                placeholder="PART A"
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Selection Rule</label>
              <select
                value={section.selectionRule}
                onChange={(e) => handleRuleChange(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {SELECTION_RULES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Section Instructions</label>
            <input
              type="text"
              value={section.instructions}
              onChange={(e) => onChange({ ...section, instructions: e.target.value })}
              placeholder="Answer all questions."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {/* Question Types multi-select */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Question Type(s) <span className="text-red-600">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUESTION_TYPES.map(({ id, label }) => {
                const selected = (section.questionTypes || []).includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleQuestionType(id)}
                    className={[
                      'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                      selected
                        ? 'border-brand-800 bg-brand-50 text-brand-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Counts & Marks */}
          {section.selectionRule === 'answer_all' || section.selectionRule === 'answer_any_n' ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Total Question Slots
                </label>
                <input
                  type="number"
                  min="1"
                  value={section.questionSlots}
                  onChange={(e) => {
                    const slots = Number(e.target.value);
                    onChange({
                      ...section,
                      questionSlots: slots,
                      requiredAnswers:
                        section.selectionRule === 'answer_all' ? slots : section.requiredAnswers,
                    });
                  }}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>

              {section.selectionRule === 'answer_any_n' && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Questions to Answer (N)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={section.requiredAnswers}
                    onChange={(e) =>
                      onChange({ ...section, requiredAnswers: Number(e.target.value) })
                    }
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Marks Per Question
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={section.marksConfiguration?.marksPerQuestion ?? 0}
                  onChange={(e) => updateMarksConfig({ marksPerQuestion: Number(e.target.value) })}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          ) : (
            /* Either/Or & Grouped Choice Editor */
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    {section.selectionRule === 'either_or'
                      ? 'Either / Or Choice Groups'
                      : 'Custom Choice Groups'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Marks are counted once per required answer — alternatives are never double-counted.
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={addGroup}>
                  <Plus className="h-3 w-3" /> Add Group
                </Button>
              </div>

              <div className="space-y-2">
                {(section.choiceGroups || []).map((group, gi) => (
                  <div
                    key={group.groupId}
                    className="grid grid-cols-12 items-center gap-2 rounded-md border border-slate-200 bg-white p-2"
                  >
                    <input
                      type="text"
                      value={group.label}
                      onChange={(e) => updateGroup(gi, { label: e.target.value })}
                      placeholder="Group label"
                      className="col-span-4 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <div className="col-span-2">
                      <label className="block text-[10px] text-slate-400">Alts</label>
                      <input
                        type="number"
                        min="2"
                        disabled={section.selectionRule === 'either_or'}
                        value={group.alternativeCount}
                        onChange={(e) =>
                          updateGroup(gi, { alternativeCount: Number(e.target.value) })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs tabular-nums disabled:bg-slate-50"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] text-slate-400">Req</label>
                      <input
                        type="number"
                        min="1"
                        disabled={section.selectionRule === 'either_or'}
                        value={group.requiredInGroup}
                        onChange={(e) =>
                          updateGroup(gi, { requiredInGroup: Number(e.target.value) })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs tabular-nums disabled:bg-slate-50"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[10px] text-slate-400">Marks/Ans</label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={group.marksPerAnswer}
                        onChange={(e) =>
                          updateGroup(gi, { marksPerAnswer: Number(e.target.value) })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeGroup(gi)}
                      aria-label="Remove choice group"
                      className="col-span-1 flex justify-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Optional format & answer style guidance */}
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={section.questionFormatHint || ''}
              onChange={(e) => onChange({ ...section, questionFormatHint: e.target.value })}
              placeholder="Question format hint (optional)"
              className="block w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700"
            />
            <input
              type="text"
              value={section.answerStyleHint || ''}
              onChange={(e) => onChange({ ...section, answerStyleHint: e.target.value })}
              placeholder="Expected answer style hint (optional)"
              className="block w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700"
            />
          </div>
        </div>
      )}
    </Card>
  );
}
