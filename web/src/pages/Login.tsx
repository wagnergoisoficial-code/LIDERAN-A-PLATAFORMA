import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { api, RESTRICTED_KEY } from '../services/api';
import { useAuth } from '../context/AuthContext';
import UIkit from 'uikit';
import AuthLayout, { PasswordInput } from '../components/AuthLayout';
import Icon from '../components/Icon';
import { shake } from '../lib/motion';
import { pendingCheckIn } from './CheckIn';
import Modal from '../components/Modal';

const Login = () => {
  const location = useLocation();
  const [email, setEmail] = useState<string>((location.state as any)?.email || '');
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // Conta suspensa, bloqueada ou à espera dos pais: o motivo fica visível acima do formulário
  const [notice, setNotice] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const { login } = useAuth();

  useEffect(() => {
    try {
      const reason = sessionStorage.getItem(RESTRICTED_KEY);
      if (reason) {
        setNotice(reason);
        sessionStorage.removeItem(RESTRICTED_KEY);
      }
    } catch { /* sem armazenamento */ }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await api.login({ email, password });
      if (response.success) {
        login(response.data.user, response.data.token);
        UIkit.notification({ message: 'Bem-vindo de volta!', status: 'success', pos: 'top-right' });
        // Veio do QR da chamada sem a conta aberta: volta para marcar a presença
        const pending = response.data.user.role === 'admin' ? null : pendingCheckIn();
        navigate(pending ? `/presenca/${pending.rollCallId}` : response.data.user.role === 'admin' ? '/admin' : '/');
      }
    } catch (err: any) {
      shake(formRef.current);
      if (err.data?.code === 'ACCOUNT_RESTRICTED') setNotice(err.message);
      else UIkit.notification({ message: err.message || 'Erro ao fazer login', status: 'danger', pos: 'top-right' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Entrar"
      subtitle={<>Ainda não tem uma conta? <Link to="/register">Criar conta</Link></>}
      cta={{ to: '/register', label: 'Criar sua comunidade' }}
    >
      {notice && (
        <div className="error-note auth-notice" role="alert">
          <Icon name="warning" size={18} />
          <span>{notice}</span>
        </div>
      )}

      <form onSubmit={handleLogin} ref={formRef}>
        <div className="auth-field">
          <label className="auth-label" htmlFor="login-email">E-mail</label>
          <input
            id="login-email"
            name="email"
            className="uk-input"
            type="email"
            placeholder="Digite seu e-mail"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="login-password">Senha</label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            visible={showPassword}
            placeholder="Digite sua senha"
            onToggle={() => setShowPassword((visible) => !visible)}
          />
        </div>

        <button type="button" className="auth-forgot" onClick={() => setForgot(true)}>Esqueci a senha</button>

        <button className="uk-button uk-button-primary auth-submit" type="submit" disabled={loading}>
          {loading ? <><span uk-spinner="ratio: 0.5"></span> Entrando…</> : 'Entrar'}
        </button>
      </form>

      {forgot && (
        <Modal title="Esqueci a senha" onClose={() => setForgot(false)} width={420}>
          <p style={{ marginTop: 0 }}>Peça ao seu líder (ou à secretaria da mocidade) um <strong>link para criar uma senha nova</strong>.</p>
          <p>O líder gera o link no painel e manda no seu WhatsApp. Você abre, cria a senha nova e já pode entrar.</p>
          <p className="muted" style={{ marginBottom: 0 }}>O link vale por 24 horas e só funciona uma vez.</p>
        </Modal>
      )}
    </AuthLayout>
  );
};

export default Login;
