import React, { useState, useEffect, useCallback } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import Modal from './Modal';
import { REPORT_REASONS, URGENT_REASONS } from './ReportButton';
import { tr, trx, trData, LOCALE } from '../lib/i18n';

interface Person { id: string; name: string; role?: string; isMinor?: boolean }
interface ReportSummary {
  id: string;
  targetType: 'conversation' | 'community_chat' | 'post' | 'prayer_request' | 'video' | 'profile';
  status: 'open' | 'resolved' | 'dismissed';
  // Chave de REPORT_REASONS; 'quick' quando a pessoa não disse
  reason?: string | null;
  details?: string | null;
  createdAt: string;
  resolution?: string | null;
  reporter: Person | null;
  targetUser: (Person & { status?: string; suspendedUntil?: string | null }) | null;
}
interface SnapshotMessage { id: string; sender?: Person | null; content: string; createdAt: string; deletedAt?: string | null; hiddenAt?: string | null }
interface ReportDetail extends ReportSummary { snapshot: any }

const TYPE_LABELS: Record<string, string> = {
  conversation: tr('Conversa privada'),
  community_chat: tr('Chat da comunidade'),
  post: tr('Publicação'),
  prayer_request: tr('Pedido de oração'),
  video: tr('Vídeo'),
  profile: tr('Perfil'),
};
const STATUS_LABELS: Record<string, string> = { open: tr('Aberta'), resolved: tr('Resolvida'), dismissed: tr('Arquivada') };
const SUSPENSION_DAYS = [1, 3, 7, 15, 30, 90];

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const name = (p?: Person | null) =>
  p ? `${p.name}${p.isMinor ? tr(' (menor)') : p.role === 'guardian' ? tr(' (responsável)') : ''}` : tr('Membro');

// Motivo com possível perigo (ameaça, pedido de foto ou encontro, alguém a precisar de ajuda): vermelho, para não passar batido
const whyClass = (reason?: string | null) => `report-why${URGENT_REASONS.includes(reason || '') ? ' is-urgent' : ''}`;

// O resultado fica gravado em português ("Membro suspenso por 7 dias"): mostra-se no idioma de quem lê
const resolutionText = (text: string) => {
  const suspended = /^Membro suspenso por (\d+) dias?$/.exec(text);
  if (!suspended) return trData(text);
  return suspended[1] === '1' ? tr('Membro suspenso por 1 dia') : tr('Membro suspenso por {0} dias', suspended[1]);
};

// Histórico de mensagens guardado na denúncia
const MessageHistory: React.FC<{ messages: SnapshotMessage[]; highlightId?: string | null }> = ({ messages, highlightId }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
    {messages.length === 0 && <p className="muted" style={{ fontSize: '14px' }}>{tr('Sem mensagens.')}</p>}
    {messages.map(m => (
      <div key={m.id} className={`history-msg${m.id === highlightId ? ' is-highlight' : ''}`}>
        <div className="history-msg-meta">
          <strong>{name(m.sender)}</strong> · {formatDateTime(m.createdAt)}
          {(m.deletedAt || m.hiddenAt) && tr(' · apagada ou ocultada depois')}
          {m.id === highlightId && tr(' · mensagem denunciada')}
        </div>
        <div className="history-msg-text">{m.content}</div>
      </div>
    ))}
  </div>
);

const Snapshot: React.FC<{ snapshot: any }> = ({ snapshot }) => {
  if (!snapshot) return null;
  if (snapshot.kind === 'conversation') {
    return (
      <>
        <div className="list-label" style={{ margin: 0 }}>{tr('Conversa entre {0}', snapshot.participants.map((p: Person) => name(p)).join(tr(' e ')))}</div>
        <MessageHistory messages={snapshot.messages} />
      </>
    );
  }
  if (snapshot.kind === 'community_chat') {
    return (
      <>
        <div className="list-label" style={{ margin: 0 }}>{tr('Últimas mensagens do chat')}</div>
        <MessageHistory messages={snapshot.messages} highlightId={snapshot.reportedMessageId} />
      </>
    );
  }
  if (snapshot.kind === 'post') {
    return (
      <>
        <div className="list-label" style={{ margin: 0 }}>
          {snapshot.post.type === 'donation' ? tr('Doação de {0} · buscar em {1}', name(snapshot.post.author), snapshot.post.location) : tr('Publicação de {0}', name(snapshot.post.author))}
        </div>
        <div className="history-msg" style={{ fontSize: '14px' }}>
          {snapshot.post.content || <span className="muted">{tr('Só imagem')}</span>}
          {snapshot.post.imageUrl && (
            <img src={snapshot.post.imageUrl} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: '220px', marginTop: '8px', borderRadius: 'var(--radius-sm)' }} />
          )}
        </div>
        {snapshot.comments.length > 0 && (
          <>
            <div className="list-label" style={{ margin: 0 }}>{tr('Comentários')}</div>
            <MessageHistory messages={snapshot.comments.map((c: any) => ({ ...c, sender: c.author }))} />
          </>
        )}
      </>
    );
  }
  if (snapshot.kind === 'video') {
    return (
      <>
        <div className="list-label" style={{ margin: 0 }}>{trx('Vídeo de {0}{1}', name(snapshot.video.author), snapshot.video.churchName ? ` · ${snapshot.video.churchName}` : '')}</div>
        <a href={`https://www.youtube.com/watch?v=${snapshot.video.sourceId}`} target="_blank" rel="noreferrer" className="video-thumb" style={{ maxWidth: '320px' }}>
          <img src={`https://i.ytimg.com/vi/${snapshot.video.sourceId}/hqdefault.jpg`} alt="" />
        </a>
        <div style={{ fontSize: '14px' }}>
          <strong style={{ color: 'var(--text)' }}>{snapshot.video.title}</strong>
          {snapshot.video.description && <div style={{ marginTop: '4px', color: 'var(--text-muted)' }}>{snapshot.video.description}</div>}
        </div>
      </>
    );
  }
  if (snapshot.kind === 'prayer_request') {
    return (
      <>
        <div className="list-label" style={{ margin: 0 }}>{trx('Pedido de oração de {0}', name(snapshot.prayer.author))}</div>
        <div className="history-msg" style={{ fontSize: '14px' }}>
          <strong style={{ color: 'var(--text)' }}>{snapshot.prayer.title}</strong>
          <div style={{ marginTop: '4px', wordBreak: 'break-word' }}>{snapshot.prayer.content}</div>
        </div>
      </>
    );
  }
  // Perfil
  return (
    <>
      <div style={{ fontSize: '14px' }}>
        <strong style={{ color: 'var(--text)' }}>{name(snapshot.user)}</strong>
        {snapshot.user.title && <span style={{ color: 'var(--text-muted)' }}> · {snapshot.user.title}</span>}
      </div>
      <div className="list-label" style={{ margin: 0 }}>{tr('Conversa privada com quem denunciou')}</div>
      {snapshot.conversation
        ? <MessageHistory messages={snapshot.conversation.messages} />
        : <p className="muted" style={{ fontSize: '14px' }}>{tr('Não há conversa privada entre os dois.')}</p>}
      {snapshot.recentChatMessages.length > 0 && (
        <>
          <div className="list-label" style={{ margin: 0 }}>{tr('Mensagens recentes no chat da comunidade')}</div>
          <MessageHistory messages={snapshot.recentChatMessages.map((m: any) => ({ ...m, sender: snapshot.user }))} />
        </>
      )}
    </>
  );
};

// Painel do líder: denúncias da comunidade, com o histórico e as ações de moderação
const ReportsPanel: React.FC<{ churchId: string }> = ({ churchId }) => {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.getReports(churchId, filter === 'open' ? 'open' : undefined);
      if (res.success) setReports(res.data);
    } catch { setReports([]); }
    finally { setLoading(false); }
  }, [churchId, filter]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const open = async (id: string) => {
    try {
      const res = await api.getReport(id);
      setDetail(res.data);
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Erro ao abrir a denúncia'), status: 'danger', pos: 'top-right' });
    }
  };

  const act = async (action: () => Promise<any>, message: string) => {
    if (!detail) return;
    setBusy(true);
    try {
      await action();
      UIkit.notification({ message, status: 'success', pos: 'top-right' });
      const res = await api.getReport(detail.id);
      setDetail(res.data);
      load();
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível concluir'), status: 'danger', pos: 'top-right' });
    } finally {
      setBusy(false);
    }
  };

  const moderate = (action: 'suspend' | 'block') => {
    if (!detail?.targetUser) return;
    const who = detail.targetUser.name;
    if (!confirm(action === 'suspend' ? tr('Suspender {0} por {1} {2}?', who, days, days === 1 ? tr('dia') : tr('dias')) : tr('Bloquear {0}?', who))) return;
    act(
      () => api.moderateMember(churchId, detail.targetUser!.id, { action, days: action === 'suspend' ? days : undefined, reportId: detail.id }),
      action === 'suspend' ? tr('Membro suspenso') : tr('Membro bloqueado')
    );
  };

  const setStatus = (status: 'resolved' | 'dismissed' | 'open') =>
    act(() => api.updateReport(detail!.id, { status }), status === 'open' ? tr('Denúncia reaberta') : status === 'resolved' ? tr('Denúncia resolvida') : tr('Denúncia arquivada'));

  const openCount = reports.filter(r => r.status === 'open').length;

  return (
    <section aria-labelledby="reports-title">
      <div className="section-head">
        <h2 id="reports-title" className="list-label">{tr('Denúncias{0}', filter !== 'open' || !openCount ? '' : openCount === 1 ? tr(' · 1 aberta') : tr(' · {0} abertas', openCount))}</h2>
        <div className="segmented" role="group" aria-label={tr('Mostrar denúncias')}>
          {(['open', 'all'] as const).map(f => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'open' ? tr('Abertas') : tr('Todas')}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-block" style={{ padding: '24px' }}><span uk-spinner="ratio: 0.7"></span></div>
        ) : reports.length === 0 ? (
          <p className="list-empty">
            {filter === 'open' ? tr('Nenhuma denúncia em aberto.') : tr('Ainda não houve denúncias nesta comunidade.')}
          </p>
        ) : (
          reports.map(r => (
            <button key={r.id} type="button" className="conversation-item" onClick={() => open(r.id)}>
              <span className="group-avatar" style={{ width: 40, height: 40 }}><Icon name="flag" size={18} /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="conversation-name">
                  <span className="truncate">{TYPE_LABELS[r.targetType]}{r.targetUser ? ` · ${name(r.targetUser)}` : ''}</span>
                </span>
                <span className="conversation-preview" style={{ display: 'block' }}>
                  {trx('Enviada por {0} · {1}', name(r.reporter), formatDateTime(r.createdAt))}
                </span>
                {r.reason && REPORT_REASONS[r.reason] && <span className={whyClass(r.reason)}>{REPORT_REASONS[r.reason]}</span>}
              </span>
              <span className="tag">{STATUS_LABELS[r.status]}</span>
            </button>
          ))
        )}
      </div>

      {detail && (
        <Modal title={tr('Denúncia: {0}', TYPE_LABELS[detail.targetType])} onClose={() => setDetail(null)} width={640}>
            <div className="protection-row" style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
              <span className="tag">{STATUS_LABELS[detail.status]}</span>
              <span>{trx('Enviada por {0} em {1}', <strong style={{ color: 'var(--text)' }}>{name(detail.reporter)}</strong>, formatDateTime(detail.createdAt))}</span>
            </div>
            <p className={`${whyClass(detail.reason)} is-detail`}>{tr('Motivo: {0}', REPORT_REASONS[detail.reason || ''] || tr('não disse'))}</p>
            {detail.details && <p style={{ margin: '10px 0 0', fontSize: '14px' }}>“{detail.details}”</p>}
            {detail.resolution && <p className="muted" style={{ margin: '10px 0 0', fontSize: '14px' }}>{trx('Resultado: {0}', resolutionText(detail.resolution))}</p>}

            <div className="protection-section" style={{ maxHeight: '46vh', overflowY: 'auto' }}>
              <Snapshot snapshot={detail.snapshot} />
            </div>

            <div className="protection-section">
              {detail.status === 'open' ? (
                <>
                  {detail.targetUser && (
                    <div className="protection-row">
                      <span className="muted" style={{ fontSize: '14px' }}>{name(detail.targetUser)}:</span>
                      <select className="uk-select" value={days} onChange={e => setDays(Number(e.target.value))} style={{ width: 'auto' }} aria-label={tr('Duração da suspensão')}>
                        {SUSPENSION_DAYS.map(d => <option key={d} value={d}>{d} {d === 1 ? tr('dia') : tr('dias')}</option>)}
                      </select>
                      <button className="uk-button uk-button-danger uk-button-small" onClick={() => moderate('suspend')} disabled={busy}>{tr('Suspender')}</button>
                      <button className="uk-button uk-button-danger uk-button-small" onClick={() => moderate('block')} disabled={busy}>{tr('Bloquear')}</button>
                    </div>
                  )}
                  <div className="protection-row">
                    <button className="uk-button uk-button-success uk-button-small" onClick={() => setStatus('resolved')} disabled={busy}>
                      <Icon name="check" size={16} /> {tr('Marcar como resolvida')}
                    </button>
                    <button className="uk-button uk-button-default uk-button-small" onClick={() => setStatus('dismissed')} disabled={busy}>{tr('Arquivar sem ação')}</button>
                  </div>
                </>
              ) : (
                <div>
                  <button className="uk-button uk-button-default uk-button-small" onClick={() => setStatus('open')} disabled={busy}>{tr('Reabrir denúncia')}</button>
                </div>
              )}
            </div>
        </Modal>
      )}
    </section>
  );
};

export default ReportsPanel;
