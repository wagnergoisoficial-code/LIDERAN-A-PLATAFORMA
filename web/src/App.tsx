import React, { useState, useEffect, useLayoutEffect, useRef, Component } from 'react';
import { Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { flushSync } from 'react-dom';
import { useAuth } from './context/AuthContext';
import { useTheme } from './context/ThemeContext';
import { api, UNREAD_MESSAGES_EVENT } from './services/api';
import { roleLabel, timeAgo, fullDate } from './lib/format';
import Avatar from './components/Avatar';
import Icon, { IconName } from './components/Icon';
import { useDismiss, moveFocus } from './components/MoreMenu';
import { ComposerProvider, useComposer } from './components/Composer';
import DonateButton from './components/DonateButton';
import CashPanels from './components/CashPanels';
import { CARGO_TITLES, titlesOf } from './lib/cargoTitles';
import { COMMUNITY_TABS } from './components/SectionTabs';

import Login from './pages/Login';
import Register from './pages/Register';
import InviteRegister from './pages/InviteRegister';
import AdminLogin from './pages/admin/AdminLogin';
import { AdminLayout, AdminOverview, AdminLeaders, AdminChurches, AdminPeople } from './pages/admin/Admin';
import Feed from './pages/Feed';
import Posts from './pages/Posts';
import PostPage from './pages/PostPage';
import MyDay from './pages/MyDay';
import Games from './pages/Games';
import NewPassword from './pages/NewPassword';
import BibleQuiz from './pages/BibleQuiz';
import MoreButton from './components/MoreButton';
import { LanguageSwitch } from './components/Language';
import Community from './pages/Community';
import Videos from './pages/Videos';
import Reels from './pages/Reels';
import Radio from './pages/Radio';
import AdminRadio from './pages/admin/AdminRadio';
import { RadioProvider } from './lib/radio';
import { startPointsWatch } from './lib/pointsWatch';
import { FreshVersion } from './lib/freshVersion';
import { RadioMiniPlayer } from './components/Radio';
import Users from './pages/Users';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Chat from './pages/Chat';
import Events from './pages/Events';
import Reports from './pages/Reports';
import Messages from './pages/Messages';
import Bible from './pages/Bible';
import GuardianHome from './pages/GuardianHome';
import PanelLayout, { PanelHome, PanelGuard } from './pages/panel/PanelLayout';
import Cargos from './pages/panel/Cargos';
import Cadastro from './pages/panel/Cadastro';
import Attendance from './pages/panel/Attendance';
import Congregations from './pages/panel/Congregations';
import MemberPoints from './pages/panel/MemberPoints';
import AnnualCalendar from './pages/panel/AnnualCalendar';
import Minutes from './pages/panel/Minutes';
import Finance from './pages/panel/Finance';
import Songs from './pages/panel/Songs';
import Donations from './pages/panel/Donations';
import DonationClaims from './pages/panel/DonationClaims';
import Campaigns from './pages/panel/Campaigns';
import CheckIn from './pages/CheckIn';
import Door from './pages/Door';
import Ideas from './pages/Ideas';
import VerticeIdeas from './pages/panel/VerticeIdeas';
import VerticeDevotional from './pages/panel/VerticeDevotional';
import VerticeHighlight from './pages/panel/VerticeHighlight';
import VerticeQuestion from './pages/panel/VerticeQuestion';
import VerticeChallenge from './pages/panel/VerticeChallenge';
import VerticeLive from './pages/panel/VerticeLive';
import SectorPost from './pages/panel/SectorPost';
import Counselors from './pages/panel/Counselors';
import Chama from './pages/Chama';
import ChamaConvidar from './pages/ChamaConvidar';
import Arvore from './pages/Arvore';
import ChurchTree from './pages/panel/ChurchTree';
import Activity from './pages/panel/Activity';
import { hasPanel, panelLabel } from './lib/cargos';
import { Badges, BadgeContext, NO_BADGES } from './lib/badges';
import { tr, trx, LOCALE } from './lib/i18n';

class ErrorBoundary extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: any) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="app-main">
          <div className="page is-narrow">
            <div className="card" style={{ padding: '24px' }}>
              <h1 className="page-title">{tr('Algo correu mal nesta página')}</h1>
              <p className="page-subtitle">{tr('Copie a mensagem abaixo e envie ao suporte. Depois, recarregue a página.')}</p>
              <pre style={{ margin: '16px 0 0', padding: '12px', borderRadius: 'var(--radius)', background: 'var(--bg-surface)', color: 'var(--text-muted)', fontSize: '12px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {this.state.error.message}
              </pre>
              <button className="uk-button uk-button-primary" style={{ marginTop: '16px' }}
                onClick={() => { this.setState({ error: null }); window.location.reload(); }}>
                {tr('Recarregar')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const FullPageSpinner = () => (
  <div className="loading-block" style={{ minHeight: '100vh' }} role="status" aria-label={tr('Carregando')}>
    <span uk-spinner="ratio: 1.4"></span>
  </div>
);

const PrivateRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" />;
  return <>{children}</>;
};

interface Notification { id: string; type: string; title: string; body: string; isRead: boolean; createdAt: string; linkType?: string | null; linkId?: string | null; }

// Página aberta ao clicar numa notificação: o que se publica está no feed; a gestão, no Painel
const NOTIFICATION_ROUTES: Record<string, string> = {
  post: '/',
  poll: '/',
  event: '/',
  prayer_request: '/',
  devotional: '/',
  video: '/videos',
  radio: '/radio',
  sermon: '/',
  group: '/',
  report: '/painel/lideranca',
  member: '/painel/lideranca',
  verification: '/painel/lideranca',
  panel: '/painel',
  donations: '/painel/confirmar-doacoes',
  cargos: '/painel/cargos',
  idea: '/ideias',
  visitors: '/painel/presenca',
  live: '/',
  flame: '/chama',
  tree: '/arvore',
  story: '/',
};

// Para o administrador, os avisos de líderes e contas abrem a consola
const ADMIN_NOTIFICATION_ROUTES: Record<string, string> = {
  verification: '/admin/lideres',
  admin_user: '/admin/pessoas',
  radio: '/admin/radio',
};

// Destinos principais: o feed, a comunidade (sobre, agenda e membros) e as mensagens
const COMMUNITY_PATHS = COMMUNITY_TABS.map(t => t.to);
const isCommunityPath = (path: string) => COMMUNITY_PATHS.includes(path);
const isPanelPath = (path: string) => path.startsWith('/painel');

interface NavItem { to: string; label: string; icon: IconName; active: (path: string) => boolean; badge?: number }

/* ─── Mensagens privadas por ler ────────────────────────────── */
// O que a pessoa já viu no feed e no chat da comunidade (a primeira vez conta a partir de agora)
// shortcut: o "visto" fica neste aparelho (localStorage); passar para a conta se ele quiser os números iguais em todos
const seenKey = (what: 'feed' | 'chat', userId: string) => `lidera:visto:${what}:${userId}`;
const markSeen = (what: 'feed' | 'chat', userId: string) => localStorage.setItem(seenKey(what, userId), new Date().toISOString());
const seenAt = (what: 'feed' | 'chat', userId: string) => {
  if (!localStorage.getItem(seenKey(what, userId))) markSeen(what, userId);
  return localStorage.getItem(seenKey(what, userId))!;
};

/* ─── Números dos ícones: Feed (novidades) e Mensagens (privadas por ler + chat da comunidade) ─── */
const useBadgeCounts = (userId: string | null): Badges => {
  const location = useLocation();
  const path = location.pathname;
  const previous = useRef(path);
  const [counts, setCounts] = useState<Badges>(NO_BADGES);

  // Ao mudar de página, ao ler uma conversa e a cada 30 s (com o separador visível)
  useEffect(() => {
    if (!userId) return;
    // Quem está no feed (ou no chat), ou acabou de sair dele, já viu o que lá havia
    for (const [what, route] of [['feed', '/'], ['chat', '/chat']] as const) {
      if (path === route || previous.current === route) markSeen(what, userId);
    }
    previous.current = path;
    const load = () => api.getBadges(seenAt('chat', userId), seenAt('feed', userId)).then(res => setCounts(res.data || NO_BADGES)).catch(() => {});
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    window.addEventListener(UNREAD_MESSAGES_EVENT, load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(UNREAD_MESSAGES_EVENT, load);
    };
  }, [userId, path]);

  // Na própria página o número não aparece
  return { messages: counts.messages, chat: path === '/chat' ? 0 : counts.chat, feed: path === '/' ? 0 : counts.feed };
};

const badgeText = (n: number) => (n > 9 ? '9+' : String(n));

/* ─── Pesquisa ──────────────────────────────────────────────── */
interface SearchResults { posts: any[]; members: any[]; events: any[] }

// Em ecrãs estreitos a pesquisa abre por cima do cabeçalho, a partir do ícone (toggle)
const SearchBox: React.FC<{ open: boolean; setOpen: (open: boolean) => void; toggle: React.RefObject<HTMLButtonElement | null> }> = ({ open, setOpen, toggle }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const location = useLocation();

  const close = () => {
    setShowResults(false);
    if (open) {
      setOpen(false);
      toggle.current?.focus();
    }
  };

  useDismiss(showResults || open, close, [box, toggle]);
  useEffect(() => { setShowResults(false); setOpen(false); setQuery(''); setResults(null); }, [location.pathname]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const search = (q: string) => {
    setQuery(q);
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults(null); setShowResults(false); return; }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.search(q.trim());
        if (res.success) { setResults(res.data); setShowResults(true); }
      } catch { /* sem resultados */ }
      finally { setLoading(false); }
    }, 300);
  };

  const total = results ? results.posts.length + results.members.length + results.events.length : 0;

  return (
    <div ref={box} className={`header-search${open ? ' is-open' : ''}`} role="search">
        <div className="header-search-field">
          <span className="header-search-icon"><Icon name="search" size={18} /></span>
          <input
            ref={input}
            type="search"
            value={query}
            onChange={e => search(e.target.value)}
            onFocus={() => { if (results) setShowResults(true); }}
            placeholder={tr('Buscar na Fourux')}
            aria-label={tr('Buscar pessoas, publicações e encontros')}
            aria-expanded={showResults}
            aria-controls="search-results"
            autoComplete="off"
          />
          {loading && <span className="header-search-spinner" uk-spinner="ratio: 0.5"></span>}
          {showResults && results && (
            <div id="search-results" className="search-results" aria-live="polite">
              {total === 0 ? (
                <p className="search-empty">{trx('Nada encontrado para “{0}”.', query.trim())}</p>
              ) : (
                <>
                  {results.members.length > 0 && (
                    <div>
                      <div className="search-group-label">{tr('Pessoas')}</div>
                      {results.members.map((m: any) => (
                        <Link key={m.id} to={`/profile/${m.id}`} className="search-item">
                          <Avatar name={m.name} profileImage={m.profileImage} size={32} />
                          <span className="search-item-text">
                            <span className="search-item-title">{m.name}</span>
                            {m.title && <span className="search-item-meta">{m.title}</span>}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.posts.length > 0 && (
                    <div>
                      <div className="search-group-label">{tr('Publicações')}</div>
                      {results.posts.map((p: any) => (
                        <Link key={p.id} to="/" className="search-item">
                          <span className="search-item-text">
                            <span className="search-item-title">{p.content}</span>
                            <span className="search-item-meta">{p.user?.name}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.events.length > 0 && (
                    <div>
                      <div className="search-group-label">{tr('Agenda')}</div>
                      {results.events.map((e: any) => (
                        <Link key={e.id} to="/events" className="search-item">
                          <span className="search-item-text">
                            <span className="search-item-title">{e.title}</span>
                            <span className="search-item-meta">{new Date(e.startDate).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      <button type="button" className="ghost-btn search-close" onClick={() => { setQuery(''); setResults(null); close(); }}>{tr('Cancelar')}</button>
    </div>
  );
};

/* ─── Notificações ──────────────────────────────────────────── */
export const Notifications: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [ringing, setRinging] = useState(false);
  const lastUnread = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const res = await api.getNotifications();
      if (res.success) {
        setNotifications(res.data.notifications);
        setUnreadCount(res.data.unreadCount);
      }
    } catch { /* tenta de novo no próximo ciclo */ }
  };

  useEffect(() => {
    load();
    const interval = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => clearInterval(interval);
  }, []);

  // O sino toca uma vez quando o número de não lidas aumenta
  useEffect(() => {
    const grew = unreadCount > lastUnread.current;
    lastUnread.current = unreadCount;
    if (!grew) return;
    setRinging(true);
    const timer = setTimeout(() => setRinging(false), 900);
    return () => clearTimeout(timer);
  }, [unreadCount]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useDismiss(open, close, [button, panel]);

  const markAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch { /* fica por ler */ }
  };

  const openNotification = (n: Notification) => {
    if (!n.isRead) {
      api.markNotificationRead(n.id).catch(() => {});
      setNotifications(prev => prev.map(item => item.id === n.id ? { ...item, isRead: true } : item));
      setUnreadCount(prev => Math.max(0, prev - 1));
    }
    const to = n.linkType === 'conversation' && n.linkId ? `/messages?c=${n.linkId}`
      // Marcação e @menção: abre a publicação ou o vídeo certo
      : n.linkType === 'tag_post' && n.linkId ? `/post/${n.linkId}`
      : n.linkType === 'tag_video' && n.linkId ? `/videos?v=${encodeURIComponent(n.linkId)}`
      // Resumo do dia: o "Meu dia" daquele dia
      : n.linkType === 'meu_dia' ? `/meu-dia${n.linkId ? `?d=${encodeURIComponent(n.linkId)}` : ''}`
      : n.linkType ? (user?.role === 'admin' && ADMIN_NOTIFICATION_ROUTES[n.linkType]) || NOTIFICATION_ROUTES[n.linkType] : undefined;
    if (to) {
      setOpen(false);
      navigate(to);
    }
  };

  const label = unreadCount > 0 ? tr('Notificações, {0} não lidas', unreadCount) : tr('Notificações');

  return (
    <div className="menu-wrap">
      <button ref={button} type="button" className={`icon-btn${ringing ? ' is-ringing' : ''}`} aria-label={label} title={tr('Notificações')}
        aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open) load(); setOpen(v => !v); }}>
        <Icon name="bell" size={22} />
        {unreadCount > 0 && <span key={unreadCount} className="icon-btn-badge" aria-hidden="true">{badgeText(unreadCount)}</span>}
      </button>

      {open && (
        <div ref={panel} className="notif-panel scale-in" role="dialog" aria-label={tr('Notificações')}>
          <div className="notif-head">
            <h2>{tr('Notificações')}</h2>
            {unreadCount > 0 && <button type="button" className="link-btn" onClick={markAllRead}>{tr('Marcar todas como lidas')}</button>}
          </div>
          <div className="notif-list">
            {notifications.length === 0 ? (
              <p className="notif-empty">{tr('Ainda não há notificações.')}</p>
            ) : notifications.map(n => (
              <button key={n.id} type="button" className={`notif-item${n.isRead ? '' : ' is-unread'}`} onClick={() => openNotification(n)}>
                <div className="notif-title">{n.title}</div>
                {n.body && <div className="notif-body">{n.body}</div>}
                <div className="notif-time" title={fullDate(n.createdAt)}>{timeAgo(n.createdAt)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ─── Conta: perfil, liderança, tema e sair ─────────────────── */
const AccountMenu: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useDismiss(open, () => close(), [button, menu]);
  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => { if (open) menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus(); }, [open]);

  return (
    <div className="menu-wrap header-account">
      <button ref={button} type="button" className="avatar-btn" aria-label={tr('Conta de {0}', user?.name)} title={tr('Sua conta')}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Avatar name={user?.name || ''} profileImage={user?.profileImage} size={44} />
      </button>

      {open && (
        <div ref={menu} className="menu is-end scale-in" role="menu" aria-label={tr('Sua conta')} style={{ minWidth: '260px' }}
          onKeyDown={e => { moveFocus(e, menu.current); if (e.key === 'Tab') close(false); }}>
          <div className="menu-head">
            <Avatar name={user?.name || ''} profileImage={user?.profileImage} size={40} />
            <div style={{ minWidth: 0 }}>
              <div className="menu-head-name truncate">{user?.name}</div>
              <div className="menu-head-role">{roleLabel(user?.role)}</div>
            </div>
          </div>
          <Link to={`/profile/${user?.id}`} role="menuitem" className="menu-item"><Icon name="user" size={18} /> {tr('Meu perfil')}</Link>
          {/* No telemóvel a Comunidade não está na barra: fica aqui (no computador está no menu de cima) */}
          {user?.role !== 'guardian' && <Link to="/comunidade" role="menuitem" className="menu-item hide-wide"><Icon name="users" size={18} /> {tr('Comunidade')}</Link>}
          {hasPanel(user) && (
            <Link to="/painel" role="menuitem" className="menu-item"><Icon name="dashboard" size={18} /> {panelLabel(user)}</Link>
          )}
          <div className="menu-divider" role="separator"></div>
          <button type="button" role="menuitemcheckbox" aria-checked={theme === 'dark'} className="menu-item" onClick={toggleTheme}>
            <Icon name="moon" size={18} /> {tr('Tema escuro')}
            <span className={`switch${theme === 'dark' ? ' is-on' : ''}`} aria-hidden="true"></span>
          </button>
          <LanguageSwitch className="is-menu" />
          <div className="menu-divider" role="separator"></div>
          <button type="button" role="menuitem" className="menu-item is-danger" onClick={logout}><Icon name="logout" size={18} /> {tr('Sair')}</button>
        </div>
      )}
    </div>
  );
};

/* ─── Cabeçalho ─────────────────────────────────────────────── */
/* ─── Quadradinhos do cabeçalho (telemóvel): igual ao computador ─── */
// Quem tem painel vai direto para os cartões do painel; quem não tem vai para a Comunidade.
// A Agenda e os Membros continuam na Comunidade (abas) e a Secretaria tem os seus próprios (cadastro e calendário).
const AppsButton: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const panel = hasPanel(user);
  const label = panel ? panelLabel(user) : tr('Comunidade');
  const active = panel ? isPanelPath(location.pathname) : isCommunityPath(location.pathname);
  return (
    <Link to={panel ? '/painel' : '/comunidade'} className={`icon-btn hide-wide${active ? ' is-active' : ''}`} aria-label={label} title={label}>
      <Icon name="dashboard" />
    </Link>
  );
};

interface SearchControl {
  open: boolean;
  setOpen: (open: boolean) => void;
  // Quem abriu a pesquisa recebe o foco ao fechar (ícone do cabeçalho ou "Buscar" em baixo)
  opener: React.RefObject<HTMLButtonElement | null>;
  openFrom: (button: HTMLButtonElement) => void;
}

const Header: React.FC<{ items: NavItem[]; guardian: boolean; search: SearchControl }> = ({ items, guardian, search }) => {
  const { user } = useAuth();
  const location = useLocation();
  const { openComposer } = useComposer();

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <Link to="/" className="brand" aria-label={tr('Fourux, ir para o início')}><img className="brand-mark" src="/icons/logo-tile.webp" alt="" width={32} height={32} /><span className="brand-name">fourux</span></Link>
        {!guardian && <SearchBox open={search.open} setOpen={search.setOpen} toggle={search.opener} />}

        <nav className="main-nav" aria-label={tr('Principal')}>
          {items.map(item => {
            const active = item.active(location.pathname);
            return (
              <Link key={item.to} to={item.to} className={`main-nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}
                onClick={() => { if (active && item.to === '/') window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <Icon name={item.icon} size={22} />
                {item.label}
                {!!item.badge && <span className="nav-badge" aria-label={tr('{0} não lidas', item.badge)}>{badgeText(item.badge)}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="header-actions">
          {!guardian && (
            <button type="button" className="icon-btn search-toggle" aria-label={tr('Buscar')} aria-expanded={search.open}
              onClick={e => search.openFrom(e.currentTarget)}>
              <Icon name="search" />
            </button>
          )}
          {!guardian && <DonateButton />}
          {!guardian && <CashPanels variant="header" />}
          {!guardian && (
            <button type="button" className="uk-button uk-button-primary header-publish" onClick={() => openComposer()}>
              {tr('Publicar')} <Icon name="plus" size={18} strokeWidth={2.25} />
            </button>
          )}
          {hasPanel(user) && (
            <Link to="/painel" className={`icon-btn hide-compact${isPanelPath(location.pathname) ? ' is-active' : ''}`} aria-label={panelLabel(user)} title={panelLabel(user)}>
              <Icon name="dashboard" />
            </Link>
          )}
          {!guardian && <AppsButton />}
          {/* "⋯ Mais": o que for novo entra aqui, em vez de lotar o feed */}
          {!guardian && <MoreButton />}
          <Notifications />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
};

/* ─── Barra de baixo (telemóvel e tablet) ───────────────────── */
const BottomNav: React.FC<{ items: NavItem[]; guardian: boolean; search: SearchControl }> = ({ items, guardian, search }) => {
  const { user } = useAuth();
  const location = useLocation();
  const { openComposer } = useComposer();
  const path = location.pathname;
  const profileActive = path === '/profile' || path === `/profile/${user?.id}` || isPanelPath(path);

  const link = (item: NavItem) => {
    const active = item.active(path);
    return (
      <Link key={item.to} to={item.to} className={`bottom-nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
        <span className="bottom-nav-icon"><Icon name={item.icon} size={24} strokeWidth={active ? 2 : 1.75} /></span>
        <span className="bottom-nav-label">{item.label}</span>
        {!!item.badge && <span className="nav-badge" aria-label={tr('{0} não lidas', item.badge)}>{badgeText(item.badge)}</span>}
      </Link>
    );
  };

  const profile = (
    <Link key="perfil" to={`/profile/${user?.id}`} className={`bottom-nav-link${profileActive ? ' is-active' : ''}`} aria-current={profileActive ? 'page' : undefined}>
      <span className="bottom-nav-icon"><Avatar name={user?.name || ''} profileImage={user?.profileImage} size={26} /></span>
      <span className="bottom-nav-label">{tr('Perfil')}</span>
    </Link>
  );

  if (guardian) {
    return <nav className="bottom-nav" aria-label={tr('Principal')} style={{ '--nav-items': 2 } as React.CSSProperties}>{items.map(link)}{profile}</nav>;
  }

  // Feed, Buscar, Publicar, Bíblia, Mensagens (a comunidade está nos quadradinhos e o perfil no avatar, no cabeçalho)
  const [feed, , bible, messages] = items;
  return (
    <nav className="bottom-nav" aria-label={tr('Principal')}>
      {link(feed)}
      <button type="button" className={`bottom-nav-link${search.open ? ' is-active' : ''}`} aria-expanded={search.open}
        onClick={e => search.openFrom(e.currentTarget)}>
        <span className="bottom-nav-icon"><Icon name="search" size={24} strokeWidth={search.open ? 2 : 1.75} /></span>
        <span className="bottom-nav-label">{tr('Buscar')}</span>
      </button>
      <button type="button" className="bottom-nav-link" onClick={() => openComposer()}>
        <span className="bottom-nav-icon"><span className="bottom-nav-publish"><Icon name="plus" size={22} strokeWidth={2.25} /></span></span>
        <span className="bottom-nav-label">{tr('Publicar')}</span>
      </button>
      {link(bible)}
      {link(messages)}
    </nav>
  );
};

const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();
  const guardian = user?.role === 'guardian';
  // Aviso "+3 pontos" quando o jovem ganha pontos (quem soma para uma igreja)
  useEffect(() => {
    if (!user?.id || !user.churchId || guardian || user.role === 'admin') return;
    return startPointsWatch(user.id);
  }, [user?.id, user?.churchId, user?.role, guardian]);
  const badges = useBadgeCounts(guardian ? null : user?.id || null);

  // Página nova começa no topo (o feed repõe a posição dele quando se volta)
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  // Cargo aprovado pela liderança: na primeira entrada depois disso, a pessoa cai direto no painel do setor
  const navigateTo = useNavigate();
  useEffect(() => {
    if (user?.role !== 'member' || !(user.cargos?.length || user.cargo)) return;
    const withPanel = titlesOf(user).filter(t => CARGO_TITLES.find(x => x.value === t)?.panel);
    if (!withPanel.length) return;
    // Um cargo novo com painel (até 3): abre o painel na primeira entrada depois da aprovação
    const key = `fourux-cargo-aberto:${user.id}:${withPanel[withPanel.length - 1]}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch { return; }
    if (!location.pathname.startsWith('/painel')) navigateTo('/painel');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.cargoTitle, user?.cargo, user?.cargoTitles?.join(',')]);

  // A pesquisa abre por cima do cabeçalho; o foco vai já no toque (senão o teclado não abre no iPhone)
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOpener = useRef<HTMLButtonElement | null>(null);
  const search: SearchControl = {
    open: searchOpen,
    setOpen: setSearchOpen,
    opener: searchOpener,
    openFrom: button => {
      searchOpener.current = button;
      flushSync(() => setSearchOpen(true));
      document.querySelector<HTMLInputElement>('.header-search input')?.focus();
    },
  };

  const items: NavItem[] = guardian
    ? [{ to: '/', label: tr('Meus filhos'), icon: 'users', active: p => p === '/' }]
    : [
        { to: '/', label: tr('Feed'), icon: 'home', active: p => p === '/' || p === '/posts', badge: badges.feed },
        { to: '/comunidade', label: tr('Comunidade'), icon: 'users', active: isCommunityPath },
        { to: '/biblia', label: tr('Bíblia'), icon: 'book', active: p => p.startsWith('/biblia') },
        { to: '/messages', label: tr('Mensagens'), icon: 'messages', active: p => p === '/messages' || p === '/chat', badge: badges.messages + badges.chat },
      ];

  // Conversa aberta no telemóvel: ocupa o ecrã todo
  const immersive = location.pathname === '/chat' || (location.pathname === '/messages' && new URLSearchParams(location.search).has('c'));

  return (
    <BadgeContext.Provider value={badges}>
    <ComposerProvider>
    <RadioProvider enabled={!!user && !guardian}>
      <FreshVersion />
      <div className={`app${immersive ? ' is-immersive' : ''}${isPanelPath(location.pathname) ? ' is-wide' : ''}${!guardian && location.pathname === '/' ? ' is-feed' : ''}`}>
        <a className="skip-link" href="#conteudo">{tr('Pular para o conteúdo')}</a>
        <Header items={items} guardian={guardian} search={search} />
        <main id="conteudo" className="app-main" tabIndex={-1}>
          {/* Celular: o caixa e a meta numa faixa logo abaixo do cabeçalho, só na Comunidade (no feed é uma linha fina, abaixo de "Continue de onde parou") */}
          {!guardian && location.pathname === '/comunidade' && <CashPanels variant="strip" />}
          {children}
        </main>
        {!immersive && <RadioMiniPlayer />}
        <BottomNav items={items} guardian={guardian} search={search} />
      </div>
    </RadioProvider>
    </ComposerProvider>
    </BadgeContext.Provider>
  );
};

export default function App() {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register' || location.pathname === '/nova-senha' || location.pathname.startsWith('/convite/');
  // A administração tem cabeçalho próprio: fica fora da moldura da app dos membros
  const standalone = isAuthPage || location.pathname === '/admin' || location.pathname.startsWith('/admin/')
    // Página que abre quando o jovem lê o QR da chamada: só a confirmação, sem a moldura da app
    || location.pathname.startsWith('/presenca/') || location.pathname.startsWith('/porta/');

  // Conta de responsável: só a área dos filhos e o próprio perfil
  const guardianRoutes = (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/convite/:code" element={<InviteRegister />} />
      <Route path="/nova-senha" element={<NewPassword />} />
      <Route path="/" element={<PrivateRoute><GuardianHome /></PrivateRoute>} />
      <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
      <Route path="/profile/:userId" element={<PrivateRoute><Profile /></PrivateRoute>} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );

  const routes = user?.role === 'guardian' ? guardianRoutes : (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/convite/:code" element={<InviteRegister />} />
      <Route path="/nova-senha" element={<NewPassword />} />
      <Route path="/presenca/:id" element={<CheckIn />} />
      <Route path="/porta/:id" element={<Door />} />
      <Route path="/admin/entrar" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminLayout bell={<Notifications />} />}>
        <Route index element={<AdminOverview />} />
        <Route path="lideres" element={<AdminLeaders />} />
        <Route path="comunidades" element={<AdminChurches />} />
        <Route path="pessoas" element={<AdminPeople />} />
        <Route path="radio" element={<AdminRadio />} />
      </Route>
      <Route path="/painel" element={<PrivateRoute><PanelLayout /></PrivateRoute>}>
        <Route index element={<PanelHome />} />
        <Route path="lideranca" element={<PanelGuard area="lideranca"><Dashboard /></PanelGuard>} />
        <Route path="cargos" element={<PanelGuard area="lideranca"><Cargos /></PanelGuard>} />
        <Route path="relatorios" element={<PanelGuard area="lideranca"><Reports /></PanelGuard>} />
        <Route path="membros" element={<PanelGuard area="secretario"><Cadastro view="jovens" /></PanelGuard>} />
        <Route path="membros/aniversarios" element={<PanelGuard area="secretario"><Cadastro view="aniversarios" /></PanelGuard>} />
        <Route path="presenca" element={<PanelGuard area={['secretario', 'auxiliar']}><Attendance /></PanelGuard>} />
        <Route path="igrejas" element={<PanelGuard area="secretario"><Congregations /></PanelGuard>} />
        <Route path="pontos" element={<PanelGuard area="secretario"><MemberPoints /></PanelGuard>} />
        <Route path="calendario" element={<PanelGuard area="secretario"><AnnualCalendar /></PanelGuard>} />
        <Route path="atas" element={<PanelGuard area="secretario"><Minutes /></PanelGuard>} />
        <Route path="aniversarios" element={<Navigate to="/painel/membros/aniversarios" replace />} />
        <Route path="documentos" element={<Navigate to="/painel/atas" replace />} />
        <Route path="tesouraria" element={<PanelGuard area="tesoureiro"><Finance /></PanelGuard>} />
        <Route path="doacoes" element={<PanelGuard area="tesoureiro"><Donations /></PanelGuard>} />
        <Route path="confirmar-doacoes" element={<PanelGuard area="tesoureiro"><DonationClaims /></PanelGuard>} />
        <Route path="campanhas" element={<PanelGuard area="tesoureiro"><Campaigns /></PanelGuard>} />
        <Route path="repertorio" element={<PanelGuard area="regente"><Songs /></PanelGuard>} />
        <Route path="vertice/ideias" element={<PanelGuard area="vertice"><VerticeIdeas /></PanelGuard>} />
        <Route path="vertice/devocional" element={<PanelGuard area="vertice"><VerticeDevotional /></PanelGuard>} />
        <Route path="vertice/post-especial" element={<PanelGuard area="vertice"><VerticeHighlight /></PanelGuard>} />
        <Route path="vertice/pergunta" element={<PanelGuard area="vertice"><VerticeQuestion /></PanelGuard>} />
        <Route path="vertice/desafio" element={<PanelGuard area="vertice"><VerticeChallenge /></PanelGuard>} />
        <Route path="vertice/live" element={<PanelGuard area="vertice"><VerticeLive /></PanelGuard>} />
        <Route path="vertice/postar" element={<PanelGuard area="vertice"><SectorPost sector="vertice" /></PanelGuard>} />
        <Route path="lideranca/postar" element={<PanelGuard area="lideranca"><SectorPost sector="lideranca" /></PanelGuard>} />
        <Route path="lideranca/conselheiros" element={<PanelGuard area="lideranca"><Counselors /></PanelGuard>} />
        <Route path="lideranca/arvore" element={<PanelGuard area="lideranca"><ChurchTree /></PanelGuard>} />
        <Route path="lideranca/atividade" element={<PanelGuard area="lideranca"><Activity /></PanelGuard>} />
        <Route path="secretaria/postar" element={<PanelGuard area="secretario"><SectorPost sector="secretaria" /></PanelGuard>} />
        <Route path="ester/postar" element={<PanelGuard area="ester"><SectorPost sector="ester" /></PanelGuard>} />
      </Route>
      <Route path="/dashboard" element={<Navigate to="/painel/lideranca" replace />} />
      <Route path="/" element={<PrivateRoute><Feed /></PrivateRoute>} />
      <Route path="/posts" element={<PrivateRoute><Posts /></PrivateRoute>} />
      <Route path="/post/:id" element={<PrivateRoute><PostPage /></PrivateRoute>} />
      <Route path="/meu-dia" element={<PrivateRoute><MyDay /></PrivateRoute>} />
      <Route path="/jogos" element={<PrivateRoute><Games /></PrivateRoute>} />
      <Route path="/jogos/quiz" element={<PrivateRoute><BibleQuiz /></PrivateRoute>} />
      <Route path="/comunidade" element={<PrivateRoute><Community /></PrivateRoute>} />
      <Route path="/ideias" element={<PrivateRoute><Ideas /></PrivateRoute>} />
      <Route path="/chama" element={<PrivateRoute><Chama /></PrivateRoute>} />
      <Route path="/arvore" element={<PrivateRoute><Arvore /></PrivateRoute>} />
      <Route path="/videos" element={<PrivateRoute><Videos /></PrivateRoute>} />
      <Route path="/reels" element={<PrivateRoute><Reels /></PrivateRoute>} />
      <Route path="/radio" element={<PrivateRoute><Radio /></PrivateRoute>} />
      <Route path="/chama/convidar" element={<PrivateRoute><ChamaConvidar /></PrivateRoute>} />
      <Route path="/events" element={<PrivateRoute><Events /></PrivateRoute>} />
      <Route path="/chat" element={<PrivateRoute><Chat /></PrivateRoute>} />
      <Route path="/messages" element={<PrivateRoute><Messages /></PrivateRoute>} />
      <Route path="/biblia" element={<PrivateRoute><Bible /></PrivateRoute>} />
      <Route path="/biblia/minha" element={<PrivateRoute><Bible /></PrivateRoute>} />
      <Route path="/biblia/:book/:chapter" element={<PrivateRoute><Bible /></PrivateRoute>} />
      <Route path="/users" element={<PrivateRoute><Users /></PrivateRoute>} />
      <Route path="/reports" element={<Navigate to="/painel/relatorios" replace />} />
      <Route path="/profile/:userId" element={<PrivateRoute><Profile /></PrivateRoute>} />
      <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );

  return (
    <ErrorBoundary>
      {isAuthenticated && !standalone ? <AppShell>{routes}</AppShell> : routes}
    </ErrorBoundary>
  );
}
