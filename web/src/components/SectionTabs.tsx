import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { tr } from '../lib/i18n';

interface Tab { to: string; label: string }

// A comunidade tem só o que não é publicação: quem somos, quando nos encontramos e quem participa.
// Tudo o que se publica (vídeos, orações, devocionais, enquetes, encontros) está no feed.
export const COMMUNITY_TABS: Tab[] = [
  { to: '/comunidade', label: tr('Visão geral') },
  { to: '/events', label: tr('Agenda') },
  { to: '/users', label: tr('Membros') },
  { to: '/videos', label: tr('Vídeos') },
];

/** Separadores de uma área; o ativo fica visível no telemóvel. */
const SectionTabs: React.FC<{ tabs: Tab[]; label: string }> = ({ tabs, label }) => {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('.is-active');
    if (active && nav.current) nav.current.scrollLeft = active.offsetLeft - (nav.current.clientWidth - active.offsetWidth) / 2;
  }, []);

  return (
    <nav ref={nav} className="tabs" aria-label={label}>
      {tabs.map(tab => (
        <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => `tab${isActive ? ' is-active' : ''}`}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
};

export const CommunityTabs = () => <SectionTabs tabs={COMMUNITY_TABS} label={tr('Secções da comunidade')} />;

export default SectionTabs;
