import { useCallback, useEffect, useState } from 'react';
import { Copy, LayoutTemplate, Pencil, Plus, Trash2 } from 'lucide-react';
import { templatesApi } from '../../api/templates.api.js';
import { extractApiError } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { PageSpinner } from '../../components/ui/EmptyState.jsx';

const EMPTY_FORM = {
  templateName: '',
  templateType: 'custom_institution',
  description: '',
  institutionName: '',
  subHeader: '',
  headerStyle: 'classic',
  showExamMetaTable: true,
  showDividerLine: true,
  footerStyle: 'simple',
  footerLeftText: '',
  showPageNumbers: true,
  showConfidentialTagOnKey: true,
  fontFamily: 'Times',
  fontSize: 10.5,
  headingSize: 13,
  lineSpacing: 1.25,
  sectionHeadingStyle: 'centered_caps',
  marginTop: 50,
  marginBottom: 50,
  marginLeft: 50,
  marginRight: 50,
  questionSpacing: 10,
  sectionSpacing: 18,
  pageBreakBetweenSections: false,
  showBorderBox: false,
  logoUrl: '',
  logoPosition: 'left',
  logoWidth: 56,
  isDefault: false,
};

function templateToForm(t) {
  return {
    templateName: t.templateName || '',
    templateType: t.templateType || 'custom_institution',
    description: t.description || '',
    institutionName: t.headerConfiguration?.institutionName || '',
    subHeader: t.headerConfiguration?.subHeader || '',
    headerStyle: t.headerConfiguration?.style || 'classic',
    showExamMetaTable: t.headerConfiguration?.showExamMetaTable ?? true,
    showDividerLine: t.headerConfiguration?.showDividerLine ?? true,
    footerStyle: t.footerConfiguration?.style || 'simple',
    footerLeftText: t.footerConfiguration?.leftText || '',
    showPageNumbers: t.footerConfiguration?.showPageNumbers ?? true,
    showConfidentialTagOnKey: t.footerConfiguration?.showConfidentialTagOnKey ?? true,
    fontFamily: t.typographyConfiguration?.fontFamily || 'Times',
    fontSize: t.typographyConfiguration?.fontSize ?? 10.5,
    headingSize: t.typographyConfiguration?.headingSize ?? 13,
    lineSpacing: t.typographyConfiguration?.lineSpacing ?? 1.25,
    sectionHeadingStyle: t.typographyConfiguration?.sectionHeadingStyle || 'centered_caps',
    marginTop: t.layoutConfiguration?.marginTop ?? 50,
    marginBottom: t.layoutConfiguration?.marginBottom ?? 50,
    marginLeft: t.layoutConfiguration?.marginLeft ?? 50,
    marginRight: t.layoutConfiguration?.marginRight ?? 50,
    questionSpacing: t.layoutConfiguration?.questionSpacing ?? 10,
    sectionSpacing: t.layoutConfiguration?.sectionSpacing ?? 18,
    pageBreakBetweenSections: Boolean(t.layoutConfiguration?.pageBreakBetweenSections),
    showBorderBox: Boolean(t.layoutConfiguration?.showBorderBox),
    logoUrl: t.logoConfiguration?.logoUrl || '',
    logoPosition: t.logoConfiguration?.position || 'left',
    logoWidth: t.logoConfiguration?.width ?? 56,
    isDefault: Boolean(t.isDefault),
  };
}

function formToPayload(f) {
  return {
    templateName: f.templateName.trim(),
    templateType: f.templateType,
    description: f.description.trim(),
    isDefault: f.isDefault,
    headerConfiguration: {
      style: f.headerStyle,
      institutionName: f.institutionName.trim(),
      subHeader: f.subHeader.trim(),
      showExamMetaTable: f.showExamMetaTable,
      showDividerLine: f.showDividerLine,
    },
    footerConfiguration: {
      style: f.footerStyle,
      leftText: f.footerLeftText.trim(),
      showPageNumbers: f.showPageNumbers,
      showConfidentialTagOnKey: f.showConfidentialTagOnKey,
    },
    typographyConfiguration: {
      fontFamily: f.fontFamily,
      fontSize: Number(f.fontSize),
      headingSize: Number(f.headingSize),
      lineSpacing: Number(f.lineSpacing),
      sectionHeadingStyle: f.sectionHeadingStyle,
    },
    layoutConfiguration: {
      marginTop: Number(f.marginTop),
      marginBottom: Number(f.marginBottom),
      marginLeft: Number(f.marginLeft),
      marginRight: Number(f.marginRight),
      questionSpacing: Number(f.questionSpacing),
      sectionSpacing: Number(f.sectionSpacing),
      pageBreakBetweenSections: f.pageBreakBetweenSections,
      showBorderBox: f.showBorderBox,
      marksAlignment: 'right',
    },
    logoConfiguration: {
      logoUrl: f.logoUrl.trim(),
      position: f.logoPosition,
      width: Number(f.logoWidth),
    },
  };
}

export function TemplatesPage() {
  const [builtIn, setBuiltIn] = useState([]);
  const [custom, setCustom] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await templatesApi.list();
      setBuiltIn(data.builtInTemplates || []);
      setCustom(data.customTemplates || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load document templates.').message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = (preset = null) => {
    setEditingId(null);
    if (preset) {
      setForm({ ...templateToForm(preset), templateName: `${preset.templateName} (Custom)` });
    } else {
      setForm(EMPTY_FORM);
    }
    setModalOpen(true);
  };

  const openEdit = (t) => {
    setEditingId(t.id);
    setForm(templateToForm(t));
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = formToPayload(form);
      if (editingId) {
        await templatesApi.update(editingId, payload);
        setNotice('Document template updated.');
      } else {
        await templatesApi.create(payload);
        setNotice('Custom document template created.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to save template.').message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await templatesApi.remove(deleteTarget.id);
      setDeleteTarget(null);
      setNotice('Custom template deleted.');
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete template.').message);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const update = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  if (loading) return <PageSpinner label="Loading document templates..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Document Templates
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure reusable PDF and DOCX formatting styles for question papers and answer keys. Visual styles never alter question content or marks.
          </p>
        </div>
        <Button onClick={() => openNew()}>
          <Plus className="h-4 w-4" />
          New Template
        </Button>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Built-In Presets</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {builtIn.map((t) => (
            <Card key={t.id} className="p-5 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <LayoutTemplate className="h-4 w-4 text-brand-800" />
                    <h3 className="text-sm font-semibold text-slate-900">{t.templateName}</h3>
                  </div>
                  <Badge variant="neutral">Built-in</Badge>
                </div>
                <p className="text-xs text-slate-500">{t.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                  <Badge variant="brand">{t.typographyConfiguration?.fontFamily} {t.typographyConfiguration?.fontSize}pt</Badge>
                  <Badge variant="neutral" className="capitalize">Header: {t.headerConfiguration?.style?.replace(/_/g, ' ')}</Badge>
                  {t.layoutConfiguration?.pageBreakBetweenSections && <Badge variant="neutral">Section Page Breaks</Badge>}
                  {t.layoutConfiguration?.showBorderBox && <Badge variant="neutral">Bordered</Badge>}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
                <Button size="sm" variant="secondary" onClick={() => openNew(t)}>
                  <Copy className="h-3.5 w-3.5" /> Customize Copy
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Your Custom Templates ({custom.length})</h2>
        {custom.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-500">
            No custom templates yet. Click <strong>New Template</strong> or customize any built-in preset above.
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {custom.map((t) => (
              <Card key={t.id} className="p-5 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{t.templateName}</h3>
                    <div className="flex items-center gap-1.5">
                      {t.isDefault && <Badge variant="success">Default</Badge>}
                      <Badge variant="brand" className="capitalize">{t.templateType?.replace(/_/g, ' ')}</Badge>
                    </div>
                  </div>
                  {t.description && <p className="text-xs text-slate-500">{t.description}</p>}
                  <p className="text-xs text-slate-600">
                    {t.headerConfiguration?.institutionName || 'Uses paper institution name'} ·{' '}
                    {t.typographyConfiguration?.fontFamily} {t.typographyConfiguration?.fontSize}pt
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(t)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(t)}>
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingId ? 'Edit Document Template' : 'Create Document Template'}
        description="Configure layout, typography, header, footer, and optional institution logo."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Template Name *</label>
              <input
                required
                value={form.templateName}
                onChange={(e) => update('templateName', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Base Format</label>
              <select
                value={form.templateType}
                onChange={(e) => update('templateType', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="traditional_university">Traditional University</option>
                <option value="modern_academic">Modern Academic</option>
                <option value="minimal_exam">Minimal Examination</option>
                <option value="custom_institution">Custom Institution</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <input
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Institution Override</label>
              <input
                placeholder="Leave blank to use paper header"
                value={form.institutionName}
                onChange={(e) => update('institutionName', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Header Style</label>
              <select
                value={form.headerStyle}
                onChange={(e) => update('headerStyle', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="classic">Classic Centered</option>
                <option value="modern_banner">Modern Banner</option>
                <option value="minimal">Minimal</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Font Family</label>
              <select
                value={form.fontFamily}
                onChange={(e) => update('fontFamily', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Times">Times</option>
                <option value="Helvetica">Helvetica</option>
                <option value="Courier">Courier</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Font Size</label>
              <input
                type="number"
                step="0.5"
                min={8}
                max={14}
                value={form.fontSize}
                onChange={(e) => update('fontSize', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Line Spacing</label>
              <input
                type="number"
                step="0.05"
                min={1}
                max={2}
                value={form.lineSpacing}
                onChange={(e) => update('lineSpacing', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Section Style</label>
              <select
                value={form.sectionHeadingStyle}
                onChange={(e) => update('sectionHeadingStyle', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="centered_caps">Centered Caps</option>
                <option value="bold_band">Shaded Band</option>
                <option value="uppercase_underline">Underline</option>
                <option value="minimal_bold">Minimal Bold</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            {['marginTop', 'marginBottom', 'marginLeft', 'marginRight'].map((k) => (
              <div key={k}>
                <label className="mb-1 block text-xs font-medium text-slate-700 capitalize">
                  {k.replace('margin', 'Margin ')}
                </label>
                <input
                  type="number"
                  min={20}
                  max={120}
                  value={form[k]}
                  onChange={(e) => update(k, e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Logo Image URL (PNG/JPEG HTTPS)</label>
              <input
                placeholder="https://example.edu/logo.png"
                value={form.logoUrl}
                onChange={(e) => update('logoUrl', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Logo Position</label>
              <select
                value={form.logoPosition}
                onChange={(e) => update('logoPosition', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
                <option value="none">None</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Footer Text</label>
              <input
                placeholder="e.g. Confidential Examination Material"
                value={form.footerLeftText}
                onChange={(e) => update('footerLeftText', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Footer Style</label>
              <select
                value={form.footerStyle}
                onChange={(e) => update('footerStyle', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="simple">Simple</option>
                <option value="bordered">Bordered</option>
                <option value="none">None</option>
              </select>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.showPageNumbers} onChange={(e) => update('showPageNumbers', e.target.checked)} />
              Show page numbers
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.pageBreakBetweenSections} onChange={(e) => update('pageBreakBetweenSections', e.target.checked)} />
              Page break between sections
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.showBorderBox} onChange={(e) => update('showBorderBox', e.target.checked)} />
              Bordered page box
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.showConfidentialTagOnKey} onChange={(e) => update('showConfidentialTagOnKey', e.target.checked)} />
              Confidential tag on key
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.isDefault} onChange={(e) => update('isDefault', e.target.checked)} />
              Set as default template
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editingId ? 'Save Changes' : 'Create Template'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Custom Template" maxWidth="max-w-md">
        <p className="text-sm text-slate-600">
          Delete <strong>{deleteTarget?.templateName}</strong>? Previously exported files remain unaffected.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="danger" loading={saving} onClick={handleDelete}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
