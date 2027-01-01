import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Icon from './Icon';
import Modal from './Modal';
import { PropheticDialog } from './Prophetic';
import { CounselDialog, Counselor } from './Counsel';
import { openDonate } from './DonateButton';
import { tr } from '../lib/i18n';

// Botão "⋯ Mais" no topo: tudo o que for novo entra aqui, em vez de lotar o feed.
type Open = null | 'menu' | 'prophetic' | 'counsel';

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

  const canCounsel = !!user?.churchId && user?.role !== 'admin';
  const counselReady = !!counselors?.length;

  return (
    <>
      <button type="button" className={`icon-btn more-btn${open === 'menu' ? ' is-active' : ''}`} aria-label={tr('Mais')} title={tr('Mais')} aria-haspopup="dialog" onClick={() => setOpen('menu')}>
        {/* Três risquinhos grossos (☰): bem visível no topo */}
        <svg className="more-bars" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
          <rect x="3" y="5" width="20" height="3.4" rx="1.7" fill="currentColor" />
          <rect x="3" y="11.3" width="20" height="3.4" rx="1.7" fill="currentColor" />
          <rect x="3" y="17.6" width="20" height="3.4" rx="1.7" fill="currentColor" />
        </svg>
      </button>

      {open === 'menu' && (
        <Modal title={tr('Mais')} onClose={() => setOpen(null)} width={460}>
          <ul className="more-grid">
            {user?.role !== 'admin' && (
              <li>
                <button type="button" className="more-tile is-prophetic" onClick={() => setOpen('prophetic')}>
                  <span className="more-tile-icon" aria-hidden="true"><Icon name="sparkles" size={24} /></span>
                  <strong>{tr('Palavra profética')}</strong>
                  <span>{tr('Envie uma palavra para alguém')}</span>
                </button>
              </li>
            )}
            {canCounsel && (counselReady || leader) && (
              <li>
                <button type="button" className="more-tile is-counsel" disabled={!counselors}
                  onClick={() => (counselReady ? setOpen('counsel') : (setOpen(null), navigate('/painel/lideranca/conselheiros')))}>
                  <span className="more-tile-icon" aria-hidden="true"><Icon name="chat" size={24} /></span>
                  <strong>{tr('Precisa conversar?')}</strong>
                  <span>{counselReady || !counselors ? tr('Fale no privado com a liderança') : tr('Cadastre quem atende')}</span>
                </button>
              </li>
            )}
            {!!user?.churchId && (
              <li>
                <button type="button" className="more-tile is-give" onClick={() => { setOpen(null); openDonate(); }}>
                  <span className="more-tile-icon" aria-hidden="true"><Icon name="heart" size={24} /></span>
                  <strong>{tr('Doar')}</strong>
                  <span>{tr('Ajude a mocidade')}</span>
                </button>
              </li>
            )}
          </ul>
        </Modal>
      )}
      {open === 'prophetic' && <PropheticDialog onClose={() => setOpen(null)} />}
      {open === 'counsel' && counselors && <CounselDialog counselors={counselors} onClose={() => setOpen(null)} />}
    </>
  );
};

export default MoreButton;
