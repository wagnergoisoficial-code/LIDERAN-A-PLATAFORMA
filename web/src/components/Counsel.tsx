import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { isLeader } from '../lib/cargos';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';

export interface Counselor { id: string; name: string; profileImage?: string | null; title?: string | null }

// Emergência: 911. Crise: 988 (ligação ou mensagem, grátis, 24 horas; na ligação há intérprete de português)
const CrisisNote = () => (
  <div className="counsel-crisis" role="note">
    <strong>É uma emergência?</strong>
    <p>Em perigo agora: ligue <a href="tel:911">911</a>. Pensando em se machucar ou numa crise: ligue ou mande mensagem para o <a href="tel:988">988</a> (grátis, 24 horas). Na ligação, dá para pedir intérprete em português.</p>
  </div>
);

/** "Precisa conversar?": escolher a pessoa e mandar a primeira mensagem no PV dela. */
export const CounselDialog: React.FC<{ counselors: Counselor[]; onClose: () => void }> = ({ counselors, onClose }) => {
  const navigate = useNavigate();
  const [to, setTo] = useState<Counselor | null>(null);
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to) return;
    setSending(true);
    setError('');
    try {
      const res = await api.askCounsel({ counselorId: to.id, content: content.trim() });
      setSent(res.data.conversationId);
    } catch (err: any) {
      setError(err.message || 'Não foi possível enviar');
    } finally {
      setSending(false);
    }
  };

  if (sent && to) {
    return (
      <Modal title="Precisa conversar?" onClose={onClose} width={480}>
        <div className="prophetic-sent">
          <span className="counsel-sent-icon" aria-hidden="true"><Icon name="chat" size={30} /></span>
          <h3>Mensagem enviada para {to.name.split(' ')[0]}</h3>
          <p className="muted">A resposta chega nas suas Mensagens. Só vocês dois conversam.</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={onClose}>Fechar</button>
            <button type="button" className="form-btn primary" onClick={() => { onClose(); navigate(`/messages?c=${sent}`); }}>Abrir a conversa</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Precisa conversar?" onClose={onClose} width={520} onSubmit={send}>
      {!to ? (
        <>
          <p className="form-label">Com quem você quer conversar?</p>
          <div className="prophetic-people" role="listbox" aria-label="Pessoas para conversar">
            {counselors.map(c => (
              <button key={c.id} type="button" role="option" aria-selected={false} className="prophetic-person" onClick={() => setTo(c)}>
                <Avatar name={c.name} profileImage={c.profileImage} size={40} />
                <span className="counsel-who"><strong className="truncate">{c.name}</strong>{c.title && <span className="muted">{c.title}</span>}</span>
              </button>
            ))}
          </div>
          <CrisisNote />
        </>
      ) : (
        <>
          <div className="prophetic-to">
            <Avatar name={to.name} profileImage={to.profileImage} size={40} />
            <span><span className="muted" style={{ fontSize: '13px' }}>Conversar com</span><strong>{to.name}</strong></span>
            <button type="button" className="link-btn" onClick={() => setTo(null)}>Trocar</button>
          </div>
          <label className="form-label" htmlFor="counsel-text">Sua mensagem</label>
          <textarea id="counsel-text" className="form-input" rows={4} maxLength={1000} required value={content} onChange={e => setContent(e.target.value)}
            placeholder="Escreva o que quiser. Pode ser só um oi." />
          <p className="form-hint">Vai direto no PV de {to.name.split(' ')[0]}. Conversas com menores ficam guardadas e a liderança pode vê-las.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="form-btn primary" disabled={sending || content.trim().length < 2}>{sending ? 'Enviando…' : 'Enviar'}</button>
          </div>
        </>
      )}
    </Modal>
  );
};

/** Botão do feed. Sem conselheiros na lista, só o líder vê um aviso para cadastrar. */
export const CounselButton: React.FC = () => {
  const { user } = useAuth();
  const [counselors, setCounselors] = useState<Counselor[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { api.getCounselors().then(res => setCounselors(res.data || [])).catch(() => setCounselors([])); }, []);
  if (!counselors) return null;
  if (!counselors.length) {
    return isLeader(user) ? (
      <Link to="/painel/lideranca/conselheiros" className="card counsel-setup">
        <Icon name="chat" size={20} /> <span>Cadastre quem atende o <strong>“Precisa conversar?”</strong> para o botão aparecer para os jovens.</span>
      </Link>
    ) : null;
  }
  return (
    <>
      <button type="button" className="counsel-btn" onClick={() => setOpen(true)}>
        <span className="counsel-btn-icon" aria-hidden="true"><Icon name="chat" size={24} /></span>
        <span className="prophetic-btn-text">
          <strong>Precisa conversar?</strong>
          <span>Fale com alguém da liderança, no privado.</span>
        </span>
        <Icon name="chevron-right" size={20} />
      </button>
      {open && <CounselDialog counselors={counselors} onClose={() => setOpen(false)} />}
    </>
  );
};
