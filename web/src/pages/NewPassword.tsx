import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import AuthLayout, { PasswordInput } from '../components/AuthLayout';
import Icon from '../components/Icon';
import { tr, trx } from '../lib/i18n';

// Criar a senha nova pelo link que a liderança mandou (vale uma vez, por 24 horas)
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const NewPassword = () => {
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const navigate = useNavigate();
  const [state, setState] = useState<{ valid: boolean; firstName?: string } | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setState({ valid: false }); return; }
    api.checkPasswordLink(token).then((res: any) => setState(res.data)).catch(() => setState({ valid: false }));
  }, [token]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PASSWORD_RULE.test(password)) { setError(tr('A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número.')); return; }
    if (password !== confirm) { setError(tr('As duas senhas não estão iguais.')); return; }
    setSaving(true);
    try {
      const res: any = await api.usePasswordLink(token, password);
      UIkit.notification({ message: tr('Senha nova criada. Agora é só entrar.'), status: 'success', pos: 'top-right' });
      navigate('/login', { replace: true, state: { email: res.data?.email || '' } });
    } catch (err: any) {
      setError(err.message || tr('Não foi possível criar a senha'));
    } finally {
      setSaving(false);
    }
  };

  if (!state) {
    return <AuthLayout title={tr('Senha nova')} subtitle={tr('Conferindo o link…')}><div className="loading-block"><span uk-spinner="ratio: 0.8"></span></div></AuthLayout>;
  }
  if (!state.valid) {
    return (
      <AuthLayout title={tr('Link vencido')} subtitle={<>{trx('Já tem a senha? {0}', <Link to="/login">{tr('Entrar')}</Link>)}</>}>
        <div className="error-note auth-notice" role="alert">
          <Icon name="warning" size={18} />
          <span>{tr('Este link já foi usado ou passou das 24 horas. Peça um link novo ao seu líder.')}</span>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={tr('Olá, {0}!', state.firstName || tr('tudo bem##saudação'))} subtitle={tr('Crie a sua senha nova para entrar na Fourux.')}>
      <form onSubmit={save}>
        <div className="auth-field">
          <label className="auth-label" htmlFor="new-password">{tr('Senha nova')}</label>
          <PasswordInput id="new-password" name="password" autoComplete="new-password" value={password} onChange={setPassword}
            visible={visible} placeholder={tr('8+ caracteres, maiúscula e número')} onToggle={() => setVisible(v => !v)} toggleControls="new-password new-password-2" />
          <p className="auth-hint">{tr('Mínimo de 8 caracteres, com letra maiúscula, minúscula e número.')}</p>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="new-password-2">{tr('Repita a senha')}</label>
          <PasswordInput id="new-password-2" name="confirmPassword" autoComplete="new-password" value={confirm} onChange={setConfirm}
            visible={visible} placeholder={tr('Digite de novo')} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="uk-button uk-button-primary auth-submit" type="submit" disabled={saving}>
          {saving ? <><span uk-spinner="ratio: 0.5"></span> {tr('Salvando…')}</> : tr('Criar senha nova')}
        </button>
      </form>
    </AuthLayout>
  );
};

export default NewPassword;
