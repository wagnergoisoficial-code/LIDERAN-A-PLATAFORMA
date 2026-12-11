import React from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Area, canOpen, isLeader, panelLabel } from '../../lib/cargos';
import Icon, { IconName } from '../../components/Icon';

interface Group { area: Area; title: string; links: { to: string; label: string; icon: IconName }[] }

// Uma cor por área, para cada painel ser reconhecido de relance
const AREA_COLORS: Record<Area, string> = {
  lideranca: '#4f46e5',
  secretario: '#0d9488',
  tesoureiro: '#d97706',
  regente: '#c026d3',
  auxiliar: '#0d9488',
};
const areaStyle = (area: Area) => ({ '--area': AREA_COLORS[area] } as React.CSSProperties);

// Cada pessoa vê só a área do seu cargo; a liderança vê todas
const GROUPS: Group[] = [
  { area: 'lideranca', title: 'Liderança', links: [
    { to: '/painel/lideranca', label: 'Comunidade', icon: 'dashboard' },
    { to: '/painel/cargos', label: 'Cargos', icon: 'badge' },
    { to: '/painel/relatorios', label: 'Relatórios', icon: 'reports' },
  ] },
  // Só quatro documentos, para evitar burocracia
  { area: 'secretario', title: 'Secretaria', links: [
    { to: '/painel/membros', label: 'Cadastro dos jovens', icon: 'users' },
    { to: '/painel/igrejas', label: 'Igrejas', icon: 'home' },
    { to: '/painel/presenca', label: 'Controle de presença', icon: 'list' },
    { to: '/painel/calendario', label: 'Calendário anual', icon: 'calendar' },
    { to: '/painel/atas', label: 'Livro de atas', icon: 'file-text' },
  ] },
  { area: 'tesoureiro', title: 'Tesouraria', links: [
    { to: '/painel/tesouraria', label: 'Lançamentos', icon: 'wallet' },
    { to: '/painel/confirmar-doacoes', label: 'Confirmar doações', icon: 'check' },
    { to: '/painel/campanhas', label: 'Campanhas', icon: 'award' },
    { to: '/painel/doacoes', label: 'Formas de doar', icon: 'heart' },
  ] },
  { area: 'regente', title: 'Regência', links: [
    { to: '/painel/repertorio', label: 'Repertório', icon: 'music' },
  ] },
  // Auxiliar da secretaria: a chamada da sua igreja
  { area: 'auxiliar', title: 'Secretaria da sua igreja', links: [
    { to: '/painel/presenca', label: 'Controle de presença', icon: 'list' },
  ] },
];

const useGroups = () => {
  const { user } = useAuth();
  // Sem comunidade (líder por verificar), só a página da liderança
  if (!user?.churchId) return isLeader(user) ? [{ ...GROUPS[0], links: GROUPS[0].links.slice(0, 1) }] : [];
  return GROUPS.filter(g => canOpen(user, g.area));
};

/** Painel em largura total, com a navegação das áreas à esquerda. */
const PanelLayout = () => {
  const { user } = useAuth();
  const groups = useGroups();
  const { pathname } = useLocation();
  if (!groups.length) return <Navigate to="/" replace />;
  // A área da página aberta dá a cor ao painel
  const current = groups.find(g => g.links.some(l => pathname === l.to || pathname.startsWith(`${l.to}/`))) || groups[0];

  return (
    <div className="panel" style={areaStyle(current.area)}>
      <nav className="panel-nav" aria-label={panelLabel(user)}>
        {groups.map(group => (
          <div key={group.area} className="panel-nav-group" style={areaStyle(group.area)}>
            <p className="panel-nav-title">{group.title}</p>
            {group.links.map(link => (
              <NavLink key={link.to} to={link.to} className={({ isActive }) => `panel-nav-link${isActive ? ' is-active' : ''}`}>
                <Icon name={link.icon} size={18} /> {link.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="panel-main" data-area={current.title}><Outlet /></div>
    </div>
  );
};

/** /painel abre a primeira área a que a pessoa tem acesso. */
export const PanelHome = () => {
  const groups = useGroups();
  return <Navigate to={groups[0]?.links[0].to || '/'} replace />;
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
