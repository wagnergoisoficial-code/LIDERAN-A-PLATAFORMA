import React, { useCallback, useEffect, useRef, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../../services/api';
import { timeAgo } from '../../lib/format';
import { forWho } from '../../lib/radio';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import Icon from '../../components/Icon';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

interface Req { id: string; kind: 'oracao' | 'louvor'; text: string; dedication?: string | null; anonymous: boolean; status: 'new' | 'read'; createdAt: string; name: string; church: string | null }

/** Administração: link da rádio (vale para todas as comunidades) e os pedidos para ler no ar. */
const AdminRadio: React.FC = () => {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('Rádio Fourux');
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<'off' | 'loading' | 'ok' | 'fail'>('off');
  const [filter, setFilter] = useState<'new' | 'read'>('new');
  const [list, setList] = useState<Req[] | null>(null);
  const test = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    api.getRadio().then(res => { setUrl(res.data?.streamUrl || ''); setName(res.data?.name || 'Rádio Fourux'); setLive(!!res.data?.live); }).catch(() => {});
    return () => { test.current?.pause(); };
  }, []);

  const load = useCallback(() => {
    api.getRadioRequests(filter).then(res => setList(res.data || [])).catch(() => setList([]));
  }, [filter]);
  // Pedidos novos chegam sozinhos enquanto o locutor está no ar
  useEffect(() => {
    load();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => window.clearInterval(t);
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.setRadioConfig({ streamUrl: url.trim(), name: name.trim() });
      setLive(!!res.data?.live);
      notify(res.data?.live ? 'Rádio no ar para todas as comunidades' : 'Rádio desligada', 'success');
    } catch (err: any) {
      notify(err.message || 'Não foi possível salvar');
    } finally {
      setSaving(false);
    }
  };

  // Testa o link antes de salvar: toca 1 segundo aqui mesmo
  const tryLink = () => {
    test.current?.pause();
    const el = new Audio();
    test.current = el;
    setTesting('loading');
    el.addEventListener('playing', () => { setTesting('ok'); window.setTimeout(() => el.pause(), 1500); }, { once: true });
    el.addEventListener('error', () => setTesting('fail'), { once: true });
    el.src = url.trim();
    el.play().catch(() => setTesting('fail'));
  };

  const mark = async (r: Req, status: 'new' | 'read') => {
    try {
      await api.markRadioRequest(r.id, status);
      setList(prev => (prev || []).filter(x => x.id !== r.id));
    } catch (err: any) {
      notify(err.message || 'Não foi possível marcar');
    }
  };

  return (
    <div>
      <PageHeader title="Rádio" subtitle="Uma rádio só, para todas as comunidades. Os pedidos chegam só aqui." />

      <form className="card radio-admin" onSubmit={save}>
        <div>
          <label className="form-label" htmlFor="radio-url">Link da transmissão</label>
          <input id="radio-url" className="form-input" type="url" inputMode="url" placeholder="https://…" value={url} onChange={e => { setUrl(e.target.value); setTesting('off'); }} />
          <p className="form-hint">O link do áudio ao vivo que o seu serviço de rádio fornece, começando com https://. Vazio desliga a rádio.</p>
        </div>
        <div>
          <label className="form-label" htmlFor="radio-name-input">Nome da rádio</label>
          <input id="radio-name-input" className="form-input" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div className="radio-admin-actions">
          <span className={`radio-status${live ? ' is-read' : ''}`}>{live ? 'No ar' : 'Desligada'}</span>
          {testing !== 'off' && (
            <span className="form-hint" role="status">{testing === 'loading' ? 'Testando…' : testing === 'ok' ? 'O link tocou' : 'O link não tocou'}</span>
          )}
          <button type="button" className="uk-button uk-button-default" disabled={!url.trim().startsWith('https://')} onClick={tryLink}>Testar</button>
          <button type="submit" className="uk-button uk-button-primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>

      <div className="bible-segment radio-filter" role="tablist" aria-label="Pedidos">
        {(['new', 'read'] as const).map(f => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={`bible-segment-btn${filter === f ? ' is-active' : ''}`} onClick={() => { setList(null); setFilter(f); }}>
            {f === 'new' ? 'Para ler' : 'Já lidos'}
          </button>
        ))}
      </div>

      {list === null ? (
        <div className="card loading-block"><span uk-spinner="ratio: 0.8"></span></div>
      ) : list.length === 0 ? (
        <div className="card"><EmptyState icon="radio" title={filter === 'new' ? 'Nenhum pedido para ler' : 'Nenhum pedido lido ainda'} /></div>
      ) : (
        <div className="card">
          {list.map(r => (
            <div key={r.id} className="radio-req">
              <span className={`radio-req-kind is-${r.kind}`}><Icon name={r.kind === 'oracao' ? 'praying' : 'music'} size={16} /> {r.kind === 'oracao' ? 'Oração' : 'Louvor'}</span>
              <p className="radio-req-text">{r.text}{r.dedication ? <span className="muted"> · {forWho(r.dedication)}</span> : null}</p>
              <p className="radio-req-meta">
                {r.anonymous ? <><strong>Ler sem o nome</strong> ({r.name})</> : <strong>{r.name}</strong>}
                {r.church ? ` · ${r.church}` : ''} · {timeAgo(r.createdAt)}
              </p>
              <button type="button" className="uk-button uk-button-default uk-button-small" onClick={() => mark(r, r.status === 'new' ? 'read' : 'new')}>
                {r.status === 'new' ? <><Icon name="check" size={16} /> Lido no ar</> : 'Voltar para ler'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminRadio;
