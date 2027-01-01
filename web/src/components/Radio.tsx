import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { useRadio } from '../lib/radio';
import Icon from './Icon';
import Modal from './Modal';
import { tr, trx } from '../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });

/** Botão grande de ouvir/pausar a rádio. */
export const RadioPlayButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { config, state, toggle } = useRadio();
  if (!config?.live) return null;
  const on = state === 'playing' || state === 'loading';
  return (
    <button type="button" className={`uk-button ${on ? 'uk-button-default' : 'uk-button-primary'} radio-play${compact ? ' is-compact' : ''}`}
      onClick={toggle} aria-pressed={on}>
      {state === 'loading' ? <span uk-spinner="ratio: 0.5"></span> : <Icon name={on ? 'pause' : 'play'} size={18} strokeWidth={2.25} />}
      {state === 'loading' ? tr('Conectando…') : on ? tr('Pausar') : tr('Ouvir agora')}
    </button>
  );
};

/** A rádio na segunda bolinha dos stories: um toque e ela toca, sem sair do feed; outro toque pausa. Os pedidos ficam no tocador de baixo. */
export const RadioBubble: React.FC = () => {
  const { config, state, toggle } = useRadio();
  if (!config?.live) return null;
  const on = state === 'playing' || state === 'loading';
  return (
    <button type="button" className={`story-bubble radio-bubble${on ? ' is-on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={on ? tr('Pausar a rádio') : tr('Ouvir a rádio')}>
      <span className="story-ring">
        <span className="radio-bubble-disc">
          {state === 'loading' ? <span uk-spinner="ratio: 0.8"></span> : state === 'playing' ? <span className="radio-bars"><i /><i /><i /><i /></span> : <Icon name="radio" size={30} />}
        </span>
      </span>
      <span className="radio-bubble-tag"><Icon name={on ? 'pause' : 'play'} size={10} strokeWidth={3} /> {on ? tr('Pausar') : tr('Ouvir')}</span>
      <span className="story-name">{tr('Rádio')}</span>
    </button>
  );
};

/** Faixa no feed, para quem não tem stories (a administração): "Ouvir agora" e os pedidos. Só com o link da rádio posto pelo administrador. */
export const RadioStrip: React.FC = () => {
  const { config, state } = useRadio();
  if (!config?.live) return null;
  const on = state === 'playing' || state === 'loading';
  return (
    <section className={`radio-strip${on ? ' is-on' : ''}`} aria-label={config.name}>
      <span className="radio-strip-icon" aria-hidden="true"><Icon name="radio" size={22} /></span>
      <Link to="/radio" className="radio-strip-text" aria-label={tr('Abrir a {0}: pedidos de oração e de louvor', config.name)}>
        <strong>{config.name}</strong>
        <span>{on ? <><span className="radio-dot" aria-hidden="true"></span> {tr('Tocando agora')}</> : tr('Peça oração e louvor')}</span>
      </Link>
      <RadioPlayButton compact />
    </section>
  );
};

/** Mini tocador fixo em baixo: a rádio continua tocando enquanto a pessoa navega. */
export const RadioMiniPlayer: React.FC = () => {
  const { config, state, open, toggle, close } = useRadio();
  if (!open || !config?.live) return null;
  const on = state === 'playing' || state === 'loading';
  return (
    <div className="radio-mini" role="region" aria-label={tr('Tocador da rádio')}>
      <Link to="/radio" className="radio-mini-info">
        <span className="radio-strip-icon" aria-hidden="true"><Icon name="radio" size={18} /></span>
        <span className="radio-mini-text">
          <strong>{config.name}</strong>
          <span>{state === 'error' ? tr('Sem sinal. Toque em ouvir de novo.') : state === 'loading' ? tr('Conectando…') : on ? tr('Ao vivo') : tr('Pausada')}</span>
        </span>
      </Link>
      <button type="button" className="icon-btn" onClick={toggle} aria-label={on ? tr('Pausar a rádio') : tr('Ouvir a rádio')}>
        {state === 'loading' ? <span uk-spinner="ratio: 0.55"></span> : <Icon name={on ? 'pause' : 'play'} size={20} />}
      </button>
      <button type="button" className="icon-btn" onClick={close} aria-label={tr('Fechar a rádio')}><Icon name="close" size={18} /></button>
    </div>
  );
};

/** Pedido de oração ou de louvor para ler no ar (só a administração da rádio vê). */
export const RadioRequestDialog: React.FC<{ kind: 'oracao' | 'louvor'; onClose: () => void; onSent: () => void }> = ({ kind, onClose, onSent }) => {
  const [text, setText] = useState('');
  const [dedication, setDedication] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prayer = kind === 'oracao';
  const ready = text.trim().length >= (prayer ? 3 : 2);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.sendRadioRequest({ kind, text: text.trim(), dedication: prayer ? undefined : dedication.trim(), anonymous });
      notify(res.message || tr('Pedido enviado para a rádio'), 'success');
      onSent();
      onClose();
    } catch (err: any) {
      setError(err.message || tr('Não foi possível enviar. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={prayer ? tr('Pedir oração na rádio') : tr('Pedir um louvor')} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="button" className="uk-button uk-button-default" onClick={onClose}>{tr('Cancelar')}</button>
        <button type="submit" className="uk-button uk-button-primary" disabled={!ready || saving}>{saving ? tr('Enviando…') : tr('Enviar pedido')}</button>
      </>}>
      <div className="radio-form">
        <label className="form-label" htmlFor="radio-text">{prayer ? tr('Pelo que vamos orar?') : tr('Qual louvor?')}</label>
        {prayer ? (
          <textarea id="radio-text" className="form-input" rows={4} maxLength={500} data-autofocus value={text}
            placeholder={tr('Ex.: pela saúde da minha avó')} onChange={e => setText(e.target.value)} />
        ) : (
          <input id="radio-text" className="form-input" maxLength={120} data-autofocus value={text}
            placeholder={tr('Nome do louvor e, se souber, quem canta')} onChange={e => setText(e.target.value)} />
        )}
        {!prayer && (
          <>
            <label className="form-label" htmlFor="radio-for">{trx('Oferecer para {0}', <span className="muted">{tr('(opcional)')}</span>)}</label>
            <input id="radio-for" className="form-input" maxLength={80} value={dedication} placeholder={tr('Ex.: a mocidade de Waterbury')}
              onChange={e => setDedication(e.target.value)} />
          </>
        )}
        <label className="anon-toggle">
          <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} />
          <span>
            <strong>{tr('Ler sem o meu nome')}</strong>
            <span className="form-hint">{anonymous ? tr('No ar, ninguém sabe quem pediu.') : tr('O locutor pode dizer o seu nome no ar.')}</span>
          </span>
        </label>
        <p className="form-hint">{tr('O pedido vai para a equipe da rádio e pode ser lido ao vivo. Assunto pessoal ou urgente? Use o "Precisa conversar?" com a liderança.')}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
};
