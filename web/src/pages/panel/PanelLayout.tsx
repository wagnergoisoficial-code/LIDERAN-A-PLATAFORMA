import React from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Area, canOpen, isLeader, panelLabel } from '../../lib/cargos';
import Icon, { IconName } from '../../components/Icon';
import { tr } from '../../lib/i18n';

interface Group { area: Area; title: string; icon: IconName; about: string; links: { to: string; label: string; icon: IconName }[] }

// Uma cor por área, para cada painel ser reconhecido de relance
const AREA_COLORS: Record<Area, string> = {
  lideranca: '#4f46e5',
  secretario: '#0d9488',
  tesoureiro: '#d97706',
  regente: '#c026d3',
  auxiliar: '#0d9488',
  vertice: '#e11d48',
  ester: '#db2777',
};
const areaStyle = (area: Area) => ({ '--area': AREA_COLORS[area] } as React.CSSProperties);

// Cada pessoa vê só a área do seu cargo; a liderança vê todas
const GROUPS: Group[] = [
  { area: 'lideranca', title: tr('Liderança'), icon: 'shield', about: tr('Comunidade, cargos, relatórios e postagens'), links: [
    { to: '/painel/lideranca', label: tr('Comunidade'), icon: 'dashboard' },
    { to: '/painel/cargos', label: tr('Cargos'), icon: 'badge' },
    { to: '/painel/relatorios', label: tr('Relatórios'), icon: 'reports' },
    { to: '/painel/lideranca/conselheiros', label: tr('Precisa conversar?'), icon: 'chat' },
    { to: '/painel/lideranca/arvore', label: tr('Árvore da Mocidade'), icon: 'tree' },
    { to: '/painel/lideranca/atividade', label: tr('Quem está entrando'), icon: 'users' },
    { to: '/painel/lideranca/postar', label: tr('Postar no feed'), icon: 'send' },
  ] },
  // Só quatro documentos, para evitar burocracia
  { area: 'secretario', title: tr('Secretaria'), icon: 'file-text', about: tr('Jovens, igrejas, pontos, presença, calendário e atas'), links: [
    { to: '/painel/membros', label: tr('Cadastro dos jovens'), icon: 'users' },
    { to: '/painel/igrejas', label: tr('Igrejas'), icon: 'home' },
    { to: '/painel/pontos', label: tr('Pontos dos jovens'), icon: 'award' },
    { to: '/painel/presenca', label: tr('Controle de presença'), icon: 'list' },
    { to: '/painel/calendario', label: tr('Calendário anual'), icon: 'calendar' },
    { to: '/painel/atas', label: tr('Livro de atas'), icon: 'file-text' },
    { to: '/painel/secretaria/postar', label: tr('Postar no feed'), icon: 'send' },
  ] },
  { area: 'tesoureiro', title: tr('Tesouraria'), icon: 'wallet', about: tr('Lançamentos, doações e campanhas'), links: [
    { to: '/painel/tesouraria', label: tr('Lançamentos'), icon: 'wallet' },
    { to: '/painel/confirmar-doacoes', label: tr('Confirmar doações'), icon: 'check' },
    { to: '/painel/campanhas', label: tr('Campanhas'), icon: 'award' },
    { to: '/painel/doacoes', label: tr('Formas de doar'), icon: 'heart' },
  ] },
  { area: 'regente', title: tr('Regência'), icon: 'music', about: tr('Repertório do louvor'), links: [
    { to: '/painel/repertorio', label: tr('Repertório'), icon: 'music' },
  ] },
  // Conselho jovem
  { area: 'vertice', title: tr('Vértice'), icon: 'sparkles', about: tr('Desafio do dia, ideias, devocional, post especial, pergunta do dia e live'), links: [
    { to: '/painel/vertice/ideias', label: tr('Ideias'), icon: 'sparkles' },
    { to: '/painel/vertice/devocional', label: tr('Devocional'), icon: 'book' },
    { to: '/painel/vertice/post-especial', label: tr('Post especial'), icon: 'fire' },
    { to: '/painel/vertice/desafio', label: tr('Desafio do dia'), icon: 'fire' },
    { to: '/painel/vertice/pergunta', label: tr('Pergunta do dia'), icon: 'poll' },
    { to: '/painel/vertice/live', label: tr('Palavra da live'), icon: 'play-circle' },
    { to: '/painel/vertice/postar', label: tr('Postar no feed'), icon: 'send' },
  ] },
  // Projeto das meninas
  { area: 'ester', title: tr('Projeto Ester'), icon: 'heart', about: tr('Projeto das meninas: postagens no feed'), links: [
    { to: '/painel/ester/postar', label: tr('Postar no feed'), icon: 'send' },
  ] },
  // Auxiliar da secretaria: a chamada da sua igreja
  { area: 'auxiliar', title: tr('Secretaria da sua igreja'), icon: 'list', about: tr('Presença da sua igreja'), links: [
    { to: '/painel/presenca', label: tr('Controle de presença'), icon: 'list' },
  ] },
];

const useGroups = () => {
  const { user } = useAuth();
  // Sem comunidade (líder por verificar), só a página da liderança
  if (!user?.churchId) return isLeader(user) ? [{ ...GROUPS[0], links: GROUPS[0].links.slice(0, 1) }] : [];
  return GROUPS.filter(g => canOpen(user, g.area));
};

const inGroup = (g: Group, pathname: string) => g.links.some(l => pathname === l.to || pathname.startsWith(`${l.to}/`));

/** Painel separado por setor: só aparecem os menus do setor aberto; a faixa de cima troca de setor. */
const PanelLayout = () => {
  const { user } = useAuth();
  const groups = useGroups();
  const { pathname } = useLocation();
  if (!groups.length) return <Navigate to="/" replace />;
  // Página inicial do painel (com mais de um setor): só os cartões dos setores
  const home = pathname.replace(/\/+$/, '') === '/painel';
  if (home && groups.length > 1) return <Outlet />;
  // O setor da página aberta dá a cor e os menus
  const current = groups.find(g => inGroup(g, pathname)) || groups[0];

  return (
    <div className="panel" style={areaStyle(current.area)}>
      <nav className="panel-nav" aria-label={panelLabel(user)}>
        {groups.length > 1 && (
          <div className="panel-areas" aria-label={tr('Setores')}>
            <Link to="/painel" className="panel-area is-home" title={tr('Todos os painéis')}>
              <Icon name="dashboard" size={18} /> <span className="panel-area-label">{tr('Todos os painéis')}</span>
            </Link>
            {groups.map(group => (
              <Link key={group.area} to={group.links[0].to} style={areaStyle(group.area)} title={group.title}
                className={`panel-area${group === current ? ' is-active' : ''}`} aria-current={group === current ? 'true' : undefined}>
                <Icon name={group.icon} size={16} /> <span className="panel-area-label">{group.title}</span>
              </Link>
            ))}
          </div>
        )}
        <div className="panel-nav-group">
          <p className="panel-nav-title">{current.title}</p>
          {current.links.map(link => (
            <NavLink key={link.to} to={link.to} className={({ isActive }) => `panel-nav-link${isActive ? ' is-active' : ''}`}>
              <Icon name={link.icon} size={18} /> {link.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <div className="panel-main" data-area={current.title}><Outlet /></div>
    </div>
  );
};

/** /painel: um cartão por setor (com um setor só, abre-o direto). */
export const PanelHome = () => {
  const { user } = useAuth();
  const groups = useGroups();
  if (groups.length <= 1) return <Navigate to={groups[0]?.links[0].to || '/'} replace />;
  return (
    <div className="panel-home">
      <h1 className="panel-home-title">{panelLabel(user)}</h1>
      <p className="muted panel-home-sub">{tr('Cada setor tem o seu painel. Toque para entrar.')}</p>
      <div className="panel-cards">
        {groups.map(group => (
          <Link key={group.area} to={group.links[0].to} className="panel-card" style={areaStyle(group.area)}>
            <span className="panel-card-icon" aria-hidden="true"><Icon name={group.icon} size={26} /></span>
            <span className="panel-card-text">
              <strong>{group.title}</strong>
              <span>{group.about}</span>
            </span>
            <Icon name="chevron-right" size={20} />
          </Link>
        ))}
      </div>
    </div>
  );
};

/** Cada página do painel confere o cargo (o servidor confere outra vez). */
export const PanelGuard: React.FC<{ area: Area | Area[]; children: React.ReactNode }> = ({ area, children }) => {
  const { user } = useAuth();
  const areas = Array.isArray(area) ? area : [area];
  const allowed = areas.some(a => canOpen(user, a) && (a === 'lideranca' || !!user?.churchId));
  if (!allowed) return <Navigate to="/painel" replace />;
  return <>{children}</>;
};

export default PanelLayout;
