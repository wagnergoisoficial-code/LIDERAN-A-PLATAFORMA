import React, { useEffect, useId, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import Modal from './Modal';
import { CrisisNote } from './Counsel';
import { tr } from '../lib/i18n';

export type ReportTarget = 'conversation' | 'community_chat' | 'post' | 'prayer_request' | 'video' | 'profile';

// O motivo é opcional e ajuda o líder a ver o que é urgente. A chave vai para o servidor (report.service.js).
export const REPORT_REASONS: Record<string, string> = {
  desconforto: tr('Me deixou desconfortável'),
  ofensa: tr('Ofensa ou ameaça'),
  pedido: tr('Pediu foto, segredo ou encontro'),
  improprio: tr('Conteúdo impróprio'),
  mentira: tr('Mentira ou golpe'),
  ajuda: tr('Essa pessoa precisa de ajuda'),
  outro: tr('Outro motivo'),
};
const ABOUT_PEOPLE = ['desconforto', 'ofensa', 'pedido', 'ajuda', 'outro'];
const ABOUT_CONTENT = ['improprio', 'ofensa', 'mentira', 'ajuda', 'outro'];
// Pode haver perigo: quem denuncia vê logo para onde ligar, e o líder vê o motivo em vermelho
export const URGENT_REASONS = ['ofensa', 'pedido', 'ajuda'];

// notes: o que o líder vai ver, tal como o servidor guarda (buildSnapshot; no perfil vai também a conversa entre os dois),
// e que a outra pessoa não fica sabendo
const OTHER_NOT_TOLD = tr('A outra pessoa não é avisada.');
const ABOUT_AUTHOR = [tr('O líder vai ver o seu nome.'), tr('Quem publicou não é avisado.')];
const ASK: Record<ReportTarget, { title: string; notes: string[]; reasons: string[] }> = {
  conversation: { title: tr('Denunciar esta conversa ao líder?'), notes: [tr('O líder vai ver as mensagens e o seu nome.'), OTHER_NOT_TOLD], reasons: ABOUT_PEOPLE },
  profile: { title: tr('Denunciar este perfil ao líder?'), notes: [tr('O líder vai ver o seu nome e a conversa entre vocês, se houver.'), OTHER_NOT_TOLD], reasons: ABOUT_PEOPLE },
  community_chat: { title: tr('Denunciar o chat ao líder?'), notes: [tr('O líder vai ver as últimas mensagens e o seu nome.'), tr('Ninguém mais é avisado.')], reasons: ABOUT_PEOPLE },
  post: { title: tr('Denunciar esta publicação ao líder?'), notes: ABOUT_AUTHOR, reasons: ABOUT_CONTENT },
  prayer_request: { title: tr('Denunciar este pedido de oração ao líder?'), notes: ABOUT_AUTHOR, reasons: ABOUT_CONTENT },
  video: { title: tr('Denunciar este vídeo ao líder?'), notes: ABOUT_AUTHOR, reasons: ABOUT_CONTENT },
};

/** Envia a denúncia ao líder da comunidade (com o histórico); devolve false se falhar. */
const deliver = async (targetType: ReportTarget, targetId: string, more: { reason?: string; details?: string } = {}) => {
  try {
    await api.createReport({ targetType, targetId, ...more });
    UIkit.notification({ message: tr('Denúncia enviada ao líder da comunidade'), status: 'success', pos: 'top-right' });
    return true;
  } catch (err: any) {
    UIkit.notification({ message: err.message || tr('Não foi possível enviar a denúncia'), status: 'danger', pos: 'top-right' });
    return false;
  }
};

let ask: ((targetType: ReportTarget, targetId: string) => Promise<boolean>) | null = null;

/**
 * Pergunta antes e só então denuncia: a bandeirinha fica no topo da conversa e é fácil tocar sem querer.
 * Devolve false se a pessoa cancelar. Sem a janela montada, envia logo: uma denúncia nunca se perde.
 */
export const sendReport = (targetType: ReportTarget, targetId: string) => (ask ? ask(targetType, targetId) : deliver(targetType, targetId));

const ReportDialog: React.FC<{ targetType: ReportTarget; targetId: string; onClose: (sent: boolean) => void }> = ({ targetType, targetId, onClose }) => {
  const { title, notes, reasons } = ASK[targetType];
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const fieldId = useId();

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    const ok = await deliver(targetType, targetId, { ...(reason && { reason }), ...(reason && details.trim() && { details: details.trim() }) });
    setSending(false);
    if (ok) onClose(true);
  };

  return (
    <Modal title={title} onClose={() => onClose(false)} width={440} onSubmit={send}>
      <div className="report-text">{notes.map(note => <p key={note}>{note}</p>)}</div>
      <div role="group" aria-labelledby={`${fieldId}-why`}>
        <p id={`${fieldId}-why`} className="form-label">{tr('O que aconteceu? (se quiser)')}</p>
        <div className="chips report-reasons">
          {reasons.map(key => (
            <button key={key} type="button" className="chip" aria-pressed={reason === key} onClick={() => setReason(reason === key ? null : key)}>{REPORT_REASONS[key]}</button>
          ))}
        </div>
      </div>
      {reason && URGENT_REASONS.includes(reason) && <CrisisNote />}
      {reason && (
        <div className="report-more">
          <label className="form-label" htmlFor={fieldId}>{tr('Quer contar mais? (se quiser)')}</label>
          <textarea id={fieldId} className="uk-textarea" rows={2} maxLength={500} value={details} onChange={e => setDetails(e.target.value)} />
        </div>
      )}
      <div className="modal-footer report-actions">
        <button type="button" className="uk-button uk-button-default" onClick={() => onClose(false)}>{tr('Cancelar')}</button>
        <button type="submit" className="uk-button uk-button-danger" disabled={sending}>{sending ? tr('Enviando…') : tr('Denunciar')}</button>
      </div>
    </Modal>
  );
};

/** A pergunta antes de denunciar, montada uma vez na moldura da app. */
export const ReportHost: React.FC = () => {
  const [target, setTarget] = useState<{ type: ReportTarget; id: string; done: (sent: boolean) => void } | null>(null);
  useEffect(() => {
    ask = (type, id) => new Promise(done => setTarget({ type, id, done }));
    return () => { ask = null; };
  }, []);
  if (!target) return null;
  return <ReportDialog targetType={target.type} targetId={target.id} onClose={sent => { setTarget(null); target.done(sent); }} />;
};

interface ReportButtonProps {
  targetType: ReportTarget;
  targetId: string;
  // compact: só o ícone (cabeçalhos de conversa); senão, botão com texto
  compact?: boolean;
}

// A bandeirinha: abre a pergunta; só "Denunciar" envia
const ReportButton: React.FC<ReportButtonProps> = ({ targetType, targetId, compact }) => {
  // O estado pertence ao alvo: ao trocar de conversa, o mesmo botão volta a "Denunciar"
  const target = `${targetType}:${targetId}`;
  const [sentTo, setSentTo] = useState<string | null>(null);
  const sent = sentTo === target;
  const report = async () => { if (await sendReport(targetType, targetId)) setSentTo(target); };

  const label = sent ? tr('Denúncia enviada') : tr('Denunciar');

  if (compact) {
    return (
      <button type="button" className="action-btn" title={label} aria-label={label} onClick={report} disabled={sent}>
        <Icon name={sent ? 'check' : 'flag'} />
      </button>
    );
  }

  return (
    <button type="button" className="uk-button uk-button-default" onClick={report} disabled={sent}>
      <Icon name={sent ? 'check' : 'flag'} size={18} />
      {label}
    </button>
  );
};

export default ReportButton;
