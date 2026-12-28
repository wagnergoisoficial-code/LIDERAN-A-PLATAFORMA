import React, { useState } from 'react';
import UIkit from 'uikit';
import Icon from './Icon';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { tr, lang, Lang, switchLanguage } from '../lib/i18n';

// Cada idioma aparece sempre com o próprio nome: quem não lê o da tela encontra o seu
const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'pt', label: 'Português' }, // idioma-ok
  { value: 'en', label: 'English' },
];

/** Escolher o idioma: guarda na conta (quem já entrou) e neste aparelho, e a página reabre nele. */
export const useLanguageChoice = (beforeReload?: () => void) => {
  const { user, updateUser } = useAuth();
  const [saving, setSaving] = useState<Lang | null>(null);

  const choose = async (next: Lang) => {
    if (!user) {
      if (next !== lang) beforeReload?.();
      switchLanguage(next, { pending: true });
      return;
    }
    if (next === lang && user.language === next) return;
    setSaving(next);
    try {
      await api.setLanguage(next);
      updateUser({ language: next });
      switchLanguage(next);
    } catch (err: any) {
      UIkit.notification({ message: err.message || tr('Não foi possível guardar o idioma. Tente de novo.'), status: 'danger', pos: 'top-right' });
    } finally {
      setSaving(null);
    }
  };
  return { choose, saving };
};

/** O botão de idioma: nas telas de entrar e de criar conta, e no menu da conta. */
export const LanguageSwitch: React.FC<{ className?: string; beforeReload?: () => void }> = ({ className = '', beforeReload }) => {
  const { choose, saving } = useLanguageChoice(beforeReload);
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={tr('Idioma')}>
      <Icon name="world" size={16} />
      {LANGUAGES.map(l => (
        <button key={l.value} type="button" lang={l.value === 'pt' ? 'pt-BR' : 'en'} aria-pressed={lang === l.value}
          className={`lang-option${lang === l.value ? ' is-on' : ''}`} disabled={!!saving} onClick={() => choose(l.value)}>
          {l.label}
        </button>
      ))}
    </div>
  );
};

/** No feed de quem já tinha conta e ainda não escolheu: a pergunta nas duas línguas. Some depois da resposta. */
export const LanguageQuestion: React.FC = () => {
  const { user } = useAuth();
  const { choose, saving } = useLanguageChoice();
  if (!user || user.language) return null;
  return (
    <section className="card lang-card" aria-labelledby="lang-title">
      <span className="lang-card-icon" aria-hidden="true"><Icon name="world" size={22} /></span>
      <div className="lang-card-body">
        <h2 id="lang-title">Em que idioma você quer usar a Fourux?{/* idioma-ok */}</h2>
        <p lang="en">Which language do you want to use on Fourux?</p>
        <div className="lang-card-actions">
          {LANGUAGES.map(l => (
            <button key={l.value} type="button" lang={l.value === 'pt' ? 'pt-BR' : 'en'} className="uk-button uk-button-primary"
              disabled={!!saving} onClick={() => choose(l.value)}>
              {l.label}
            </button>
          ))}
        </div>
        <p className="lang-card-note">Dá para trocar quando quiser, tocando na sua foto.{/* idioma-ok */}<br /><span lang="en">You can change it anytime by tapping your photo.</span></p>
      </div>
    </section>
  );
};
