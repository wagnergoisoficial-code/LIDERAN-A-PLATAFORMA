import React, { useEffect, useState } from 'react';
import UIkit from 'uikit';
import { api } from '../services/api';
import Icon from './Icon';
import { tr } from '../lib/i18n';

// Link de convite da comunidade: quem se regista por ele entra direto nela
const InviteLink: React.FC<{ churchId: string }> = ({ churchId }) => {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCode(null);
    api.getChurchInvite(churchId).then(res => setCode(res.data.code)).catch(() => {});
  }, [churchId]);

  const url = code ? `${window.location.origin}/convite/${code}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      UIkit.notification({ message: tr('Link copiado'), status: 'success', pos: 'top-right' });
    } catch {
      UIkit.notification({ message: tr('Não foi possível copiar: selecione o link e copie à mão'), status: 'danger', pos: 'top-right' });
    }
  };

  const regenerate = async () => {
    if (!confirm(tr('Gerar um link novo? O link atual deixa de funcionar.'))) return;
    setBusy(true);
    try {
      const res = await api.regenerateChurchInvite(churchId);
      setCode(res.data.code);
      UIkit.notification({ message: tr('Link novo gerado'), status: 'success', pos: 'top-right' });
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível gerar o link'), status: 'danger', pos: 'top-right' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="invite-title">
      <h2 id="invite-title" className="list-label">{tr('Link de convite')}</h2>
      <div className="card" style={{ padding: '16px' }}>
        <p className="form-hint" style={{ margin: '0 0 12px' }}>
          {tr('Quem se cadastra por este link entra direto nesta comunidade, a partir de 13 anos. Menores de 13 continuam sendo cadastrados por você, com os pais.')}
        </p>
        <div className="protection-row">
          <input className="form-input" style={{ flex: '1 1 220px' }} readOnly value={url} placeholder={tr('Gerando o link…')}
            aria-label={tr('Link de convite')} onFocus={e => e.currentTarget.select()} />
          <button type="button" className="uk-button uk-button-primary" onClick={copy} disabled={!code}>
            <Icon name="copy" size={18} /> {tr('Copiar')}
          </button>
          <button type="button" className="uk-button uk-button-default" onClick={regenerate} disabled={busy || !code}>
            {tr('Gerar link novo')}
          </button>
        </div>
      </div>
    </section>
  );
};

export default InviteLink;
