import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { BIBLE_BOOKS, loadChapter, nameWithChapter, type Verse } from '../lib/bible';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import { announcePoints } from './Scoreboard';
import { tr } from '../lib/i18n';

interface Member { id: string; name: string; profileImage?: string | null; status?: string }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Janela da Palavra profética: escolher a pessoa, escrever, juntar um versículo (opcional) e mandar no PV. */
export const PropheticDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [search, setSearch] = useState('');
  const [to, setTo] = useState<Member | null>(null);
  const [content, setContent] = useState('');
  const [withVerse, setWithVerse] = useState(false);
  const [book, setBook] = useState('PSA');
  const [chapter, setChapter] = useState(23);
  const [verse, setVerse] = useState(1);
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ conversationId: string; name: string } | null>(null);

  useEffect(() => {
    api.getChurchMembers(user!.churchId!)
      .then(res => setMembers((res.data || []).filter((m: Member) => m.id !== user!.id && (m.status || 'active') === 'active')
        .sort((a: Member, b: Member) => a.name.localeCompare(b.name, 'pt'))))
      .catch(() => setMembers([]));
  }, [user]);

  const bookInfo = BIBLE_BOOKS.find(b => b.id === book)!;
  // Carrega o capítulo inteiro: a lista de versículos mostra só os que existem.
  useEffect(() => {
    if (!withVerse) return;
    let alive = true;
    setVerses(null);
    loadChapter(book, chapter)
      .then(list => { if (alive) setVerses(list); })
      .catch(() => { if (alive) setVerses([]); });
    return () => { alive = false; };
  }, [withVerse, book, chapter]);
  const verseText = verses?.find(v => v.verse === verse)?.text || '';

  const shown = useMemo(() => {
    const q = plain(search.trim());
    return (members || []).filter(m => !q || plain(m.name).includes(q)).slice(0, 30);
  }, [members, search]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to) return;
    setSending(true);
    try {
      const res = await api.sendProphetic({ userId: to.id, content: content.trim(), ...(withVerse && verseText && { verse: { book, chapter, verse } }) });
      setSent({ conversationId: res.data.conversationId, name: to.name.split(' ')[0] });
      announcePoints();
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível enviar'), status: 'danger', pos: 'top-right' });
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <Modal title={tr('Palavra profética')} onClose={onClose} width={480}>
        <div className="prophetic-sent">
          <span className="prophetic-sent-icon" aria-hidden="true"><Icon name="sparkles" size={30} /></span>
          <h3>{tr('Palavra enviada para {0}!', sent.name)}</h3>
          <p className="muted">{tr('Chegou direto no PV dela, com um aviso no celular.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={onClose}>{tr('Fechar')}</button>
            <button type="button" className="form-btn primary" onClick={() => { onClose(); navigate(`/messages?c=${sent.conversationId}`); }}>{tr('Abrir a conversa')}</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={tr('Palavra profética')} onClose={onClose} width={520} onSubmit={send}>
      {!to ? (
        <>
          <label className="form-label" htmlFor="pro-search">{tr('Para quem é a palavra?')}</label>
          <input id="pro-search" className="form-input" placeholder={tr('Procurar pelo nome')} value={search} onChange={e => setSearch(e.target.value)} autoComplete="off" />
          <div className="prophetic-people" role="listbox" aria-label={tr('Pessoas da comunidade')}>
            {members === null ? <span uk-spinner="ratio: 0.7"></span> : shown.length === 0 ? <p className="muted">{tr('Ninguém com esse nome.')}</p> : shown.map(m => (
              <button key={m.id} type="button" role="option" aria-selected={false} className="prophetic-person" onClick={() => setTo(m)}>
                <Avatar name={m.name} profileImage={m.profileImage} size={36} /> <span className="truncate">{m.name}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="prophetic-to">
            <Avatar name={to.name} profileImage={to.profileImage} size={40} />
            <span><span className="muted" style={{ fontSize: '13px' }}>{tr('Para')}</span><strong>{to.name}</strong></span>
            <button type="button" className="link-btn" onClick={() => setTo(null)}>{tr('Trocar')}</button>
          </div>
          <label className="form-label" htmlFor="pro-text">{tr('A palavra que você sentiu no coração')}</label>
          <textarea id="pro-text" className="form-input" rows={5} maxLength={1000} required value={content} onChange={e => setContent(e.target.value)}
            placeholder={tr('Escreva com carinho e respeito.')} />
          <label className="prophetic-verse-toggle">
            <input type="checkbox" checked={withVerse} onChange={e => setWithVerse(e.target.checked)} /> {tr('Juntar um versículo')}
          </label>
          {withVerse && (
            <div className="prophetic-verse">
              <select className="form-input" aria-label={tr('Livro')} value={book} onChange={e => { setBook(e.target.value); setChapter(1); setVerse(1); }}>
                {BIBLE_BOOKS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              {/* Listas em vez de caixas de número: no celular a caixa voltava para 1 e somava os dígitos (1 → 13 → 5). */}
              <select className="form-input" aria-label={tr('Capítulo')} value={chapter} onChange={e => { setChapter(Number(e.target.value)); setVerse(1); }}>
                {Array.from({ length: bookInfo.chapters }, (_, i) => <option key={i + 1} value={i + 1}>{tr('Cap. {0}', i + 1)}</option>)}
              </select>
              <select className="form-input" aria-label={tr('Versículo')} value={verse} disabled={!verses?.length} onChange={e => setVerse(Number(e.target.value))}>
                {(verses?.length ? verses.map(v => v.verse) : [verse]).map(n => <option key={n} value={n}>{tr('Vers. {0}', n)}</option>)}
              </select>
              <p className="prophetic-verse-text">{verses === null ? tr('Carregando…') : verseText ? <>“{verseText}” <strong>{nameWithChapter(bookInfo.name)} {chapter}:{verse}</strong></> : tr('Versículo não encontrado.')}</p>
            </div>
          )}
          <p className="form-hint">{tr('Vai direto no PV. Conversas com menores ficam guardadas e a liderança pode vê-las.')}</p>
          <div className="form-btn-row">
            <button type="button" className="form-btn" onClick={onClose}>{tr('Cancelar')}</button>
            <button type="submit" className="form-btn primary" disabled={sending || content.trim().length < 3 || (withVerse && !verseText)}>
              {sending ? tr('Enviando…') : tr('Enviar a palavra')}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
};

/** Botão bem visível no feed. */
export const PropheticButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="prophetic-btn" onClick={() => setOpen(true)}>
        <span className="prophetic-btn-icon" aria-hidden="true"><Icon name="sparkles" size={24} /></span>
        <span className="prophetic-btn-text">
          <strong>{tr('Palavra profética')}</strong>
          <span>{tr('Sentiu no coração? Envie uma palavra para alguém')}</span>
        </span>
        <Icon name="send" size={20} />
      </button>
      {open && <PropheticDialog onClose={() => setOpen(false)} />}
    </>
  );
};

/** No PV: a mensagem da palavra profética com o visual especial. */
export const PropheticBubble: React.FC<{ content: string; verseRef?: string | null; verseText?: string | null; from: string; mine: boolean }> = ({ content, verseRef, verseText, from, mine }) => (
  <div className={`prophetic-bubble${mine ? ' is-mine' : ''}`}>
    <span className="prophetic-bubble-tag"><Icon name="sparkles" size={14} /> {mine ? tr('Palavra profética') : tr('Palavra profética de {0}', from.split(' ')[0])}</span>
    <p className="prophetic-bubble-text">{content}</p>
    {verseRef && (
      <p className="prophetic-bubble-verse">“{verseText}” <strong>{verseRef}</strong></p>
    )}
  </div>
);
