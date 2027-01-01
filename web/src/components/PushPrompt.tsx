import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import Icon from './Icon';
import Modal from './Modal';
import { enablePush, isIOS, isStandalone, pushSupported, savePush } from '../lib/push';
import { tr, trx } from '../lib/i18n';

const DISMISS_KEY = 'push_prompt_dismissed_at';

// O desenho do botão Compartilhar do iPhone: quadrado com a seta para cima
const ShareGlyph = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
  </svg>
);
const WAIT_MS = 3 * 24 * 60 * 60 * 1000;

const IosSteps: React.FC = () => (
  <ol className="push-steps">
    <li>{trx('Toque em {0} {1} no navegador', <strong>{tr('Compartilhar')}</strong>, <span className="push-share" aria-hidden="true"><ShareGlyph /></span>)}</li>
    <li>{trx('Escolha {0}', <strong>{tr('Adicionar à Tela de Início')}</strong>)}</li>
    <li>{trx('Abra a Fourux pelo ícone e toque em {0}', <strong>{tr('Ativar')}</strong>)}</li>
  </ol>
);

/**
 * Se dá para oferecer as notificações agora: 'ios' ensina a pôr a Fourux na tela de início (sem isso o iPhone
 * não recebe nada), 'ask' mostra o botão "Ativar". Com a permissão dada, guarda o aparelho em silêncio.
 * "Agora não" vale por 3 dias, no cartão e na pergunta depois de publicar.
 */
const usePushOffer = () => {
  const [mode, setMode] = useState<'wait' | 'hidden' | 'ios' | 'ask'>('wait');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (pushSupported() && Notification.permission === 'granted') {
      savePush().catch(() => {});
      setMode('hidden');
      return;
    }
    let dismissed = 0;
    try { dismissed = Number(localStorage.getItem(DISMISS_KEY) || 0); } catch { /* sem armazenamento */ }
    if (Date.now() - dismissed < WAIT_MS) setMode('hidden');
    else if (isIOS() && !isStandalone()) setMode('ios');
    else if (pushSupported() && Notification.permission === 'default') setMode('ask');
    else setMode('hidden');
  }, []);

  const later = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* sem armazenamento */ }
    setMode('hidden');
  };
  const enable = async () => {
    setBusy(true);
    try {
      const ok = await enablePush();
      UIkit.notification({
        message: ok ? tr('Notificações ativadas neste celular') : tr('Sem permissão. Dá para ativar depois nos ajustes do celular.'),
        status: ok ? 'success' : 'warning',
        pos: 'top-right',
      });
      setMode('hidden');
    } catch {
      UIkit.notification({ message: tr('Não foi possível ativar agora. Tente de novo.'), status: 'danger', pos: 'top-right' });
    } finally {
      setBusy(false);
    }
  };
  return { mode, busy, later, enable };
};

/** Cartão do feed para as notificações no celular. */
const PushPrompt: React.FC = () => {
  const { mode, busy, later, enable } = usePushOffer();
  if (mode !== 'ios' && mode !== 'ask') return null;

  return (
    <section className="card push-card" aria-labelledby="push-title">
      <span className="push-icon" aria-hidden="true"><Icon name="bell" size={22} /></span>
      <div className="push-body">
        {mode === 'ios' ? (
          <>
            <h2 id="push-title">{tr('Receba os avisos no iPhone')}</h2>
            <IosSteps />
            <div className="push-actions">
              <button type="button" className="link-btn" onClick={later}>{tr('Agora não')}</button>
            </div>
          </>
        ) : (
          <>
            <h2 id="push-title">{tr('Ative as notificações')}</h2>
            <p>{tr('Saiba na hora quando um amigo comentar, quando a liderança postar e quando chegar mensagem no seu PV.')}</p>
            <div className="push-actions">
              <button type="button" className="uk-button uk-button-primary" disabled={busy} onClick={enable}>{busy ? tr('Ativando…') : tr('Ativar')}</button>
              <button type="button" className="link-btn" onClick={later}>{tr('Agora não')}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

/** Logo depois de publicar: "Quer saber quando comentarem?". Só para quem ainda não ligou as notificações. */
export const PushAfterPost: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { mode, busy, later, enable } = usePushOffer();
  useEffect(() => { if (mode === 'hidden') onClose(); }, [mode, onClose]);
  if (mode !== 'ios' && mode !== 'ask') return null;

  return (
    <Modal title={tr('Quer saber quando comentarem?')} onClose={later} width={420} footer={(
      <>
        <button type="button" className="uk-button uk-button-default" onClick={later}>{tr('Agora não')}</button>
        {mode === 'ask' && <button type="button" className="uk-button uk-button-primary" disabled={busy} onClick={enable}>{busy ? tr('Ativando…') : tr('Ativar')}</button>}
      </>
    )}>
      <p className="push-after-text">{tr('O celular avisa quando um amigo comentar ou orar por você. Só das 8h às 21h.')}</p>
      {mode === 'ios' && <IosSteps />}
    </Modal>
  );
};

export default PushPrompt;
