import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Icon, { IconName } from './Icon';
import Modal from './Modal';
import Scoreboard from './Scoreboard';
import { PropheticDialog } from './Prophetic';
import { CounselDialog, Counselor } from './Counsel';
import { openDonate } from './DonateButton';
import { tr } from '../lib/i18n';

// ☰ no topo: tudo o que há na Fourux, com nome, a dois toques de qualquer página. O que for novo entra aqui, em vez de
// lotar o feed: uma função que só aparece no meio das publicações ninguém acha de novo.
type Open = null | 'menu' | 'score' | 'prophetic' | 'counsel';
interface Place { key: string; icon: IconName; label: string; open: () => void; disabled?: boolean }

const MoreButton: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const [counselors, setCounselors] = useState<Counselor[] | null>(null);
  const leader = user?.role === 'leader' || user?.role === 'admin';

  // Quem atende o "Precisa conversar?" (carrega quando o menu abre)
  useEffect(() => {
    if (open !== 'menu' || counselors || !user?.churchId) return;
    api.getCounselors().then(res => setCounselors(res.data || [])).catch(() => setCounselors([]));
  }, [open, counselors, user?.churchId]);

  const counselReady = !!counselors?.length;
  const go = (to: string) => () => { setOpen(null); navigate(to); };
  const youth = !!user?.churchId && user.role !== 'admin';
  const places: (Place | false)[] = [
    youth && { key: 'flame', icon: 'fire', label: tr('Chama Viva'), open: go('/chama') },
    !!user?.churchId && { key: 'score', icon: 'award', label: tr('Placar'), open: () => setOpen('score') },
    youth && { key: 'day', icon: 'check', label: tr('Meu dia'), open: go('/meu-dia') },
    { key: 'community', icon: 'users', label: tr('Comunidade'), open: go('/comunidade') },
    { key: 'events', icon: 'calendar', label: tr('Agenda'), open: go('/events') },
    { key: 'videos', icon: 'videos', label: tr('Vídeos'), open: go('/videos') },
    { key: 'radio', icon: 'radio', label: tr('Rádio'), open: go('/radio') },
    { key: 'ideas', icon: 'poll', label: tr('Ideias'), open: go('/ideias') },
    youth && { key: 'tree', icon: 'tree', label: tr('Minha árvore'), open: go('/arvore') },
    user?.role !== 'admin' && { key: 'prophetic', icon: 'sparkles', label: tr('Palavra profética'), open: () => setOpen('prophetic') },
    // Sem ninguém cadastrado para atender, só a liderança vê (e vai cadastrar)
    youth && (counselReady || leader) && { key: 'counsel', icon: 'chat', label: tr('Precisa conversar?'), disabled: !counselors, open: () => (counselReady ? setOpen('counsel') : go('/painel/lideranca/conselheiros')()) },
    !!user?.churchId && { key: 'give', icon: 'heart', label: tr('Doar'), open: () => { setOpen(null); openDonate(); } },
  ];

  return (
    <>
      <button type="button" className={`icon-btn more-btn${open === 'menu' ? ' is-active' : ''}`} aria-label={tr('Tudo na Fourux')} title={tr('Tudo na Fourux')} aria-haspopup="dialog" onClick={() => setOpen('menu')}>
        {/* Três risquinhos grossos (☰): bem visível no topo */}
        <svg className="more-bars" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
          <rect x="3" y="5" width="20" height="3.4" rx="1.7" fill="currentColor" />
          <rect x="3" y="11.3" width="20" height="3.4" rx="1.7" fill="currentColor" />
          <rect x="3" y="17.6" width="20" height="3.4" rx="1.7" fill="currentColor" />
        </svg>
      </button>

      {open === 'menu' && (
        <Modal title={tr('Tudo na Fourux')} onClose={() => setOpen(null)} width={460}>
          <ul className="more-grid">
            {places.filter((p): p is Place => !!p).map(p => (
              <li key={p.key}>
                <button type="button" className={`more-tile is-${p.key}`} disabled={p.disabled} onClick={p.open}>
                  <span className="more-tile-icon" aria-hidden="true"><Icon name={p.icon} size={24} /></span>
                  <strong>{p.label}</strong>
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {open === 'score' && <Scoreboard variant="window" onClose={() => setOpen(null)} />}
      {open === 'prophetic' && <PropheticDialog onClose={() => setOpen(null)} />}
      {open === 'counsel' && counselors && <CounselDialog counselors={counselors} onClose={() => setOpen(null)} />}
    </>
  );
};

export default MoreButton;
