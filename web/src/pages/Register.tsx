import React, { useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../services/api';
import GenderChoice from '../components/GenderChoice';
import { useAuth } from '../context/AuthContext';
import UIkit from 'uikit';
import AuthLayout, { PasswordInput } from '../components/AuthLayout';
import { celebrate, shake } from '../lib/motion';
import { tr, trx, lang } from '../lib/i18n';

// Mesma regra do backend
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const PASSWORD_HINT = tr('A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número');

const Register = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PASSWORD_RULE.test(password)) {
      shake(formRef.current);
      UIkit.notification({ message: PASSWORD_HINT, status: 'danger', pos: 'top-right' });
      return;
    }
    if (password !== confirmPassword) {
      shake(formRef.current);
      UIkit.notification({ message: tr('As senhas não conferem'), status: 'danger', pos: 'top-right' });
      return;
    }
    setLoading(true);
    try {
      const response = await api.register({ name, email, birthDate, gender, password, confirmPassword, language: lang });
      if (response.success) {
        login(response.data.user, response.data.token);
        celebrate(submitRef.current);
        UIkit.notification({ message: tr('Conta criada com sucesso!'), status: 'success', pos: 'top-right' });
        navigate('/painel/lideranca');
      }
    } catch (err: any) {
      shake(formRef.current);
      UIkit.notification({ message: err.message || tr('Erro ao criar conta'), status: 'danger', pos: 'top-right' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={tr('Criar conta')}
      subtitle={<>{trx('Já tem uma conta? {0}', <Link to="/login">{tr('Entrar')}</Link>)}</>}
      cta={{ to: '/login', label: tr('Já tenho uma conta') }}
    >
      <p className="auth-note">
        {tr('Esta é a conta de líder: para abrir a comunidade, você vai enviar os dados da sua igreja e documentos para verificação. Recebeu um convite? Use o link que o seu líder enviou.')}
      </p>

      <form onSubmit={handleRegister} ref={formRef}>
        <div className="auth-field">
          <label className="auth-label" htmlFor="register-name">{tr('Nome completo')}</label>
          <input
            id="register-name"
            name="name"
            className="uk-input"
            type="text"
            placeholder={tr('Digite seu nome completo')}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="register-email">{tr('E-mail')}</label>
          <input
            id="register-email"
            name="email"
            className="uk-input"
            type="email"
            placeholder={tr('Digite seu e-mail')}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="register-birth">{tr('Data de nascimento')}</label>
          <input
            id="register-birth"
            name="birthDate"
            className="uk-input"
            type="date"
            autoComplete="bday"
            max={new Date().toLocaleDateString('en-CA')}
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            required
          />
        </div>

        <div className="auth-field">
          <GenderChoice idPrefix="register" value={gender} onChange={setGender} />
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="register-password">{tr('Senha')}</label>
          <PasswordInput
            id="register-password"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            visible={showPasswords}
            placeholder={tr('Crie uma senha')}
            onToggle={() => setShowPasswords((visible) => !visible)}
            toggleControls="register-password register-confirm"
            describedBy="register-password-hint"
          />
          <p className="auth-hint" id="register-password-hint">
            {tr('Mínimo de 8 caracteres, com letra maiúscula, minúscula e número.')}
          </p>
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="register-confirm">{tr('Confirmar senha')}</label>
          <PasswordInput
            id="register-confirm"
            name="confirmPassword"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            visible={showPasswords}
            placeholder={tr('Repita a senha')}
          />
        </div>

        <button className="uk-button uk-button-primary auth-submit" type="submit" disabled={loading} ref={submitRef}>
          {loading ? <><span uk-spinner="ratio: 0.5"></span> {tr('Criando...')}</> : tr('Criar conta')}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Register;
