import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import Modal from './Modal';
import Icon from './Icon';
import { tr, trx } from '../lib/i18n';

// Recuperar a senha: a liderança gera o link e manda no WhatsApp do jovem.
// Vale uma vez só, por 24 horas.
interface Props { userId: string; name: string; onClose: () => void }

const PasswordLinkModal: React.FC<Props> = ({ userId, name, onClose }) => {
  const [link, setLink] = useState<{ url: string; firstName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    api.createPasswordLink(userId)
      .then((res: any) => {
        if (!alive) return;
        const { token, firstName } = res.data;
        setLink({ url: `${window.location.origin}/nova-senha?t=${encodeURIComponent(token)}`, firstName: firstName || name });
      })
      .catch((err: any) => alive && setError(err.message || tr('Não foi possível gerar o link')));
    return () => { alive = false; };
  }, [userId, name]);

  const message = link ? tr('Oi, {0}! Para criar a sua senha nova na Fourux, abra este link: {1}\n\nEle vale por 24 horas e só funciona uma vez.', link.firstName, link.url) : '';

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(tr('Não deu para copiar. Toque e segure no link para copiar.'));
    }
  };

  return (
    <Modal title={tr('Nova senha · {0}', name)} onClose={onClose} width={480}>
      {error ? <p className="form-error">{error}</p> : !link ? (
        <div className="loading-block"><span uk-spinner="ratio: 0.7"></span></div>
      ) : (
        <div className="pwlink">
          <p style={{ marginTop: 0 }}>{trx('Mande este link para {0}. Ao abrir, a pessoa cria a senha nova e já pode entrar.', <strong>{name}</strong>)}</p>
          <div className="pwlink-box" aria-label={tr('Link de nova senha')}>{link.url}</div>
          <p className="form-hint">{tr('Vale por 24 horas e só uma vez. Se gerar outro, este deixa de valer.')}</p>
          <div className="pwlink-actions">
            <a className="uk-button uk-button-primary pwlink-wa" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
              <Icon name="send" size={18} /> {tr('Enviar no WhatsApp')}
            </a>
            <button type="button" className="uk-button uk-button-default" onClick={copy}>
              <Icon name={copied ? 'check' : 'copy'} size={18} /> {copied ? tr('Copiado') : tr('Copiar mensagem')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default PasswordLinkModal;
