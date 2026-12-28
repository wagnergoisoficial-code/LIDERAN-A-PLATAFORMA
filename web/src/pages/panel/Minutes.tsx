import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import MoreMenu from '../../components/MoreMenu';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { tr, trx, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

// Documentos guardados antes do livro de atas continuam acessíveis
const OTHER_KINDS: Record<string, string> = {
  recomendacao: tr('Carta de recomendação'), transferencia: tr('Carta de transferência'),
  batismo: tr('Certificado de batismo'), ficha: tr('Ficha de membro'), outro: tr('Outro'),
};
const EMPTY = { title: '', date: '', notes: '' };
const today = () => new Date().toLocaleDateString('en-CA');
const dateOnly = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(LOCALE, { timeZone: 'UTC' }) : '—');
const at = (d: Doc) => new Date(d.date || d.createdAt).getTime();

interface Doc { id: string; kind: string; title: string; date?: string | null; notes?: string | null; mimeType?: string | null; createdAt: string }

/** Secretaria: o livro de atas — reuniões e decisões, com a ata assinada em anexo se houver. */
const Minutes = () => {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState<Doc | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getDocuments().then(res => setDocs(res.data || [])).catch(() => { setDocs([]); notify(tr('Não foi possível carregar as atas')); });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    const data = new FormData();
    data.append('kind', 'ata');
    Object.entries(form).forEach(([key, value]) => value && data.append(key, value));
    if (file) data.append('file', file);
    try {
      const res = await api.createDocument(data);
      setDocs(list => [res.data, ...(list || [])]);
      setForm(null);
      setFile(null);
      notify(tr('Ata registrada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível guardar a ata'));
    } finally {
      setSaving(false);
    }
  };

  // A janela abre já no clique (senão o navegador bloqueia-a) e recebe o arquivo quando chega
  const open = async (doc: Doc) => {
    const tab = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await api.getDocumentFile(doc.id));
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: any) {
      tab?.close();
      notify(err.message);
    }
  };

  const remove = async (doc: Doc) => {
    if (!confirm(tr('Apagar "{0}"? O anexo também será apagado.', doc.title))) return;
    try {
      await api.deleteDocument(doc.id);
      setDocs(list => (list || []).filter(d => d.id !== doc.id));
      setReading(null);
      notify(tr('Apagado'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível apagar'));
    }
  };

  const atas = (docs || []).filter(d => d.kind === 'ata').sort((a, b) => at(b) - at(a));
  const others = (docs || []).filter(d => d.kind !== 'ata');

  const row = (doc: Doc, label?: string) => (
    <div key={doc.id} className="list-row ata-row">
      <span className="ata-date">{dateOnly(doc.date || doc.createdAt)}</span>
      <button type="button" className="ata-body" onClick={() => setReading(doc)}>
        <span className="list-row-title"><span className="truncate">{doc.title}</span></span>
        <span className="ata-excerpt">{label || doc.notes || (doc.mimeType ? tr('Ata em anexo') : '')}</span>
      </button>
      {doc.mimeType && (
        <button type="button" className="action-btn" aria-label={tr('Abrir o anexo de {0}', doc.title)} title={tr('Abrir o anexo')} onClick={() => open(doc)}>
          <Icon name="file-text" />
        </button>
      )}
      <MoreMenu label={tr('Opções de {0}', doc.title)} actions={[
        { label: tr('Ler'), icon: 'book', onSelect: () => setReading(doc) },
        { label: tr('Apagar'), icon: 'trash', danger: true, onSelect: () => remove(doc) },
      ]} />
    </div>
  );

  return (
    <div>
      <PageHeader title={tr('Livro de atas')} subtitle={tr('Registrar reuniões e decisões. Só a secretaria e a liderança têm acesso.')}
        actions={<button type="button" className="uk-button uk-button-primary" onClick={() => setForm({ ...EMPTY, date: today() })}><Icon name="plus" size={18} /> {tr('Nova ata')}</button>} />

      {docs === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : atas.length === 0 ? (
        <div className="card"><EmptyState icon="file-text" title={tr('Nenhuma ata registrada')} text={tr('Depois de cada reunião, registre aqui o que foi tratado e decidido.')} /></div>
      ) : (
        <>
          <h2 className="list-label">{tr('Atas · {0}', atas.length)}</h2>
          <div className="card">{atas.map(doc => row(doc))}</div>
        </>
      )}

      {others.length > 0 && (
        <section className="section" aria-labelledby="outros-title">
          <h2 id="outros-title" className="list-label">{tr('Outros documentos · {0}', others.length)}</h2>
          <div className="card">{others.map(doc => row(doc, OTHER_KINDS[doc.kind] || doc.kind))}</div>
        </section>
      )}

      {form && (
        <Modal title={tr('Nova ata')} onClose={() => setForm(null)} width={680} onSubmit={save}>
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="ata-date">{tr('Data da reunião')}</label>
              <input id="ata-date" className="form-input" type="date" required max={today()} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
            </div>
            <div>
              <label className="form-label" htmlFor="ata-title">{tr('Assunto')}</label>
              <input id="ata-title" className="form-input" required maxLength={120} placeholder={tr('Ex.: Reunião da mocidade')} value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })} data-autofocus />
            </div>
            <div className="is-wide">
              <label className="form-label" htmlFor="ata-text">{tr('Texto da ata')}</label>
              <textarea id="ata-text" className="form-input" rows={12} maxLength={20000} placeholder={tr('Presentes, assuntos tratados e decisões tomadas.')}
                value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="is-wide">
              <label className="form-label" htmlFor="ata-file">{trx('Ata assinada {0}', <span className="faint" style={{ fontWeight: 400 }}>{tr('(PDF ou foto, opcional)')}</span>)}</label>
              <input id="ata-file" className="form-input" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} />
            </div>
          </div>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={() => setForm(null)}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={saving}>{saving ? tr('Guardando…') : tr('Registrar ata')}</button>
          </div>
        </Modal>
      )}

      {reading && (
        <Modal title={reading.title} onClose={() => setReading(null)} width={720}>
          <p className="faint" style={{ marginTop: 0 }}>{OTHER_KINDS[reading.kind] || tr('Ata')} · {dateOnly(reading.date || reading.createdAt)}</p>
          <div className="ata-text">{reading.notes || tr('Sem texto: veja o anexo.')}</div>
          <div className="form-btn-row">
            {reading.mimeType && <button type="button" className="form-btn" onClick={() => open(reading)}>{tr('Abrir o anexo')}</button>}
            <button type="button" className="form-btn primary" onClick={() => setReading(null)}>{tr('Fechar')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Minutes;
