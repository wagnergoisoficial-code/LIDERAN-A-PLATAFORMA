import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import UIkit from 'uikit';
import { api, TOKEN_KEY, USER_KEY } from '../services/api';
import { useAuth } from '../context/AuthContext';
import AuthLayout, { PasswordInput } from '../components/AuthLayout';
import { isTooYoungToSignUp, todayInput } from '../components/GuardianFields';
import { celebrate, shake } from '../lib/motion';
import { NO_TITLE, titlesFor } from '../lib/cargoTitles';
import CargoTitleOptions from '../components/CargoTitleOptions';
import GenderChoice from '../components/GenderChoice';

// Mesma regra do backend
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

// Registo pelo link de convite de uma comunidade: a pessoa entra logo nela
const InviteRegister: React.FC = () => {
  const { code = '' } = useParams();
  // Link pessoal de um jovem (?por=): a conta nova vira um fruto na Árvore dele
  const [params] = useSearchParams();
  const por = params.get('por') || undefined;
  const navigate = useNavigate();
  const { login, isAuthenticated, user } = useAuth();
  const [church, setChurch] = useState<{ name: string } | null>(null);
  const [congregations, setCongregations] = useState<{ id: string; name: string }[]>([]);
  const [invalid, setInvalid] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', birthDate: '', gender: '', congregationId: '', cargoTitle: NO_TITLE, password: '', confirmPassword: '' });
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    api.getInvite(code).then(res => { setChurch(res.data.church); setCongregations(res.data.congregations || []); }).catch(() => setInvalid(true));
  }, [code]);

  const set = (key: keyof typeof form) => (value: string) => setForm(f => ({ ...f, [key]: value }));
  const minor = isTooYoungToSignUp(form.birthDate);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PASSWORD_RULE.test(form.password)) {
      shake(formRef.current);
      UIkit.notification({ message: 'A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número', status: 'danger', pos: 'top-right' });
      return;
    }
    if (form.password !== form.confirmPassword) {
      shake(formRef.current);
      UIkit.notification({ message: 'As senhas não conferem', status: 'danger', pos: 'top-right' });
      return;
    }
    setLoading(true);
    try {
      const { congregationId, ...rest } = form;
      const res = await api.registerByInvite(code, { ...rest, ...(congregationId && { congregationId }), ...(por && { por }) });
      login(res.data.user, res.data.token);
      celebrate(submitRef.current);
      UIkit.notification({ message: `Bem-vindo à ${church?.name || 'comunidade'}!`, status: 'success', pos: 'top-right' });
      navigate('/');
    } catch (err: any) {
      shake(formRef.current);
      UIkit.notification({ message: err.message || 'Não foi possível criar a conta', status: 'danger', pos: 'top-right' });
    } finally {
      setLoading(false);
    }
  };

  // Já há uma sessão neste navegador: para criar outra conta é preciso sair primeiro
  const signOutHere = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.reload();
  };

  if (invalid) {
    return (
      <AuthLayout title="Convite inválido" subtitle="Este link não funciona mais. Peça um link novo ao seu líder.">
        <Link className="uk-button uk-button-primary auth-submit" to="/login">Ir para o início</Link>
      </AuthLayout>
    );
  }

  if (isAuthenticated) {
    return (
      <AuthLayout title="Você já está conectado" subtitle={`Você está usando a conta de ${user?.name}. Para criar uma conta nova com este convite, saia primeiro.`}>
        <button className="uk-button uk-button-primary auth-submit" type="button" onClick={signOutHere}>Sair e usar o convite</button>
        <p className="auth-alt"><Link to="/">Continuar com minha conta</Link></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Entrar na comunidade"
      subtitle={church
        ? <>Você foi convidado para <strong>{church.name}</strong>. Já tem uma conta? <Link to="/login">Entrar</Link></>
        : 'Carregando o convite…'}
    >
      <form onSubmit={submit} ref={formRef}>
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-name">Nome completo</label>
          <input id="invite-name" className="uk-input" type="text" autoComplete="name" placeholder="Digite seu nome completo"
            value={form.name} onChange={e => set('name')(e.target.value)} required />
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-email">E-mail</label>
          <input id="invite-email" className="uk-input" type="email" autoComplete="email" placeholder="Digite seu e-mail"
            value={form.email} onChange={e => set('email')(e.target.value)} required />
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-birth">Data de nascimento</label>
          <input id="invite-birth" className="uk-input" type="date" max={todayInput()}
            value={form.birthDate} onChange={e => set('birthDate')(e.target.value)} required />
          {minor && (
            <p className="auth-hint" role="alert">
              Menores de 13 anos são cadastrados pelo líder da comunidade, com a autorização dos pais. Fale com seu líder.
            </p>
          )}
        </div>
        <div className="auth-field">
          <GenderChoice idPrefix="invite" value={form.gender} onChange={gender => setForm(f => ({
            ...f, gender,
            // O cargo escolhido na outra forma (ex.: Secretário → Secretária) volta para "Não tenho cargo"
            cargoTitle: titlesFor(gender).some(t => t.value === f.cargoTitle) ? f.cargoTitle : NO_TITLE,
          }))} />
        </div>
        {congregations.length > 0 && (
          <div className="auth-field">
            <label className="auth-label" htmlFor="invite-congregation">De qual igreja você é?</label>
            <select id="invite-congregation" className="uk-select" required value={form.congregationId} onChange={e => set('congregationId')(e.target.value)} aria-describedby="invite-congregation-hint">
              <option value="" disabled>Escolha a sua igreja</option>
              {congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="auth-hint" id="invite-congregation-hint">Os seus pontos contam para essa igreja no campeonato.</p>
          </div>
        )}
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-cargo">Qual é o seu cargo?</label>
          <select id="invite-cargo" className="uk-select" value={form.cargoTitle} onChange={e => set('cargoTitle')(e.target.value)} aria-describedby="invite-cargo-hint">
            <CargoTitleOptions gender={form.gender} />
          </select>
          <p className="auth-hint" id="invite-cargo-hint">A liderança confirma o seu cargo antes de ele aparecer no seu perfil.</p>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-password">Senha</label>
          <PasswordInput id="invite-password" name="password" autoComplete="new-password" value={form.password} onChange={set('password')}
            visible={showPasswords} placeholder="Crie uma senha" onToggle={() => setShowPasswords(v => !v)} toggleControls="invite-password invite-confirm" describedBy="invite-password-hint" />
          <p className="auth-hint" id="invite-password-hint">Mínimo de 8 caracteres, com letra maiúscula, minúscula e número.</p>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="invite-confirm">Confirmar senha</label>
          <PasswordInput id="invite-confirm" name="confirmPassword" autoComplete="new-password" value={form.confirmPassword} onChange={set('confirmPassword')} visible={showPasswords} placeholder="Repita a senha" />
        </div>
        <button className="uk-button uk-button-primary auth-submit" type="submit" disabled={loading || !church || minor} ref={submitRef}>
          {loading ? <><span uk-spinner="ratio: 0.5"></span> Criando...</> : 'Criar conta e entrar'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default InviteRegister;
