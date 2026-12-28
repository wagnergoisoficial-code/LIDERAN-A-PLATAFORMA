import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { GAMES } from '../games';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { tr } from '../lib/i18n';

/** Jogos: a pasta que vai recebendo os jogos da Fourux, um por um. */
const Games = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const leader = user?.role === 'leader' || user?.role === 'admin';
  // Conquista de Canaã em teste: aparece também para os jovens das duas igrejas que estão jogando
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (leader) return;
    let alive = true;
    api.getCanaa().then(r => { if (alive) setPlaying((r?.data?.war?.side ?? -1) >= 0); }).catch(() => {});
    return () => { alive = false; };
  }, [leader]);
  const games = GAMES.filter(g => !g.testing || leader || (g.id === 'canaa' && playing));
  return (
    <div className="page is-narrow games-page">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/')}>
        <Icon name="arrow-left" size={18} /> {tr('Voltar ao feed')}
      </button>
      <h1 className="page-title">{tr('Jogos')}</h1>
      <p className="games-subtitle">{tr('Jogos rápidos com a Bíblia, valendo pontos para a sua igreja.')}</p>

      {games.length === 0 ? (
        <div className="card games-empty">
          <span className="games-empty-icon" aria-hidden="true"><Icon name="gamepad" size={34} /></span>
          <strong>{tr('Os jogos estão chegando')}</strong>
          <span className="muted">{tr('O primeiro vai ser o Quiz da Bíblia. Fique de olho!')}</span>
        </div>
      ) : (
        <ul className="games-grid">
          {games.map(g => {
            const tile = (
              <>
                <span className="games-tile-icon" aria-hidden="true"><Icon name={g.icon as any} size={26} /></span>
                <strong>{g.title}</strong>
                <span className="muted">{g.description}</span>
                {g.testing && leader && <span className="games-tile-points">{tr('Em teste, só a liderança e quem está jogando veem')}</span>}
                {g.points && <span className="games-tile-points">{g.points}</span>}
              </>
            );
            return (
              <li key={g.id}>
                {g.href
                  ? <a href={g.href} className="card games-tile">{tile}</a>
                  : <Link to={`/jogos/${g.id}`} className="card games-tile">{tile}</Link>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Games;
