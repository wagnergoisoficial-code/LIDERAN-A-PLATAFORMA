import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { LiveCode } from '../../components/Engage';
import PageHeader from '../../components/PageHeader';
import { tr, trx, LOCALE } from '../../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const HOURS = [1, 2, 3, 4, 6, 8, 12];
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });

/** Vértice: a palavra-código dita na live do YouTube. Quem digitar na Fourux ganha pontos para a sua igreja. */
const VerticeLive = () => {
  const [live, setLive] = useState<LiveCode | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [hours, setHours] = useState(3);
  const [saving, setSaving] = useState(false);

  const load = () => api.getLiveCode().then(res => setLive(res.data || null)).catch(() => setLive(null));
  useEffect(() => { load(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm(tr('Criar a palavra e avisar toda a comunidade agora?'))) return;
    setSaving(true);
    try {
      const res = await api.createLiveCode({ code: code.trim(), title: title.trim() || undefined, link: link.trim() || undefined, hours });
      setLive(res.data);
      setCode('');
      notify(res.message || tr('Palavra-código criada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível criar'));
    } finally {
      setSaving(false);
    }
  };

  const end = async () => {
    if (!live || !confirm(tr('Encerrar a palavra-código? Depois disso ninguém ganha mais pontos com ela.'))) return;
    try {
      await api.endLiveCode(live.id);
      setLive(null);
      notify(tr('Palavra-código encerrada'), 'success');
    } catch (err: any) {
      notify(err.message || tr('Não foi possível encerrar'));
    }
  };

  return (
    <div>
      <PageHeader title={tr('Palavra-código da live')} subtitle={tr('Crie quando a live começar: todos recebem um aviso. Diga a palavra durante a live; quem digitar na Fourux ganha 10 pontos para a sua igreja.')} />
      {live === undefined ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : live ? (
        <div className="card live-admin">
          <p className="live-admin-label">{tr('Palavra no ar')}</p>
          <p className="live-admin-code">{live.code}</p>
          <p className="live-admin-meta">
            {live.title && <>{live.title} · </>}{trx('vale até {0} · {1} {2}', timeOf(live.expiresAt), live.claims || 0, live.claims === 1 ? tr('pessoa digitou') : tr('pessoas digitaram'))}
          </p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={load}>{tr('Atualizar')}</button>
            <button type="button" className="form-btn danger" onClick={end}>{tr('Encerrar agora')}</button>
          </div>
        </div>
      ) : (
        <form className="card idea-form" onSubmit={create}>
          <label className="form-label" htmlFor="live-code">{tr('Palavra-código')}</label>
          <input id="live-code" className="form-input" maxLength={30} required autoComplete="off" value={code} onChange={e => setCode(e.target.value)}
            placeholder={tr('Ex.: Avivamento')} />
          <p className="form-hint">{tr('Acentos, espaços e maiúsculas não contam: "Fé Viva" e "fe viva" valem igual.')}</p>
          <label className="form-label" htmlFor="live-title" style={{ marginTop: '12px' }}>{tr('Nome da live (opcional)')}</label>
          <input id="live-title" className="form-input" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} placeholder={tr('Ex.: Culto de jovens')} />
          <label className="form-label" htmlFor="live-link" style={{ marginTop: '12px' }}>{tr('Link do YouTube (opcional)')}</label>
          <input id="live-link" className="form-input" type="url" inputMode="url" value={link} onChange={e => setLink(e.target.value)} placeholder={tr('https://www.youtube.com/live/…')} />
          <label className="form-label" htmlFor="live-hours" style={{ marginTop: '12px' }}>{tr('Vale por')}</label>
          <select id="live-hours" className="form-input" value={hours} onChange={e => setHours(Number(e.target.value))}>
            {HOURS.map(h => <option key={h} value={h}>{h} {h === 1 ? tr('hora') : tr('horas')}</option>)}
          </select>
          <div className="form-btn-row">
            <button type="submit" className="form-btn primary" disabled={saving || code.trim().length < 3}>{saving ? tr('Criando…') : tr('Criar e avisar a comunidade')}</button>
          </div>
        </form>
      )}
    </div>
  );
};

export default VerticeLive;
