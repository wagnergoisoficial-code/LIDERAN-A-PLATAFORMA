import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { GAMES } from '../games';

/** Jogos: a pasta que vai recebendo os jogos da Fourux, um por um. */
const Games = () => {
  const navigate = useNavigate();
  return (
    <div className="page is-narrow games-page">
      <button type="button" className="ghost-btn" style={{ paddingLeft: 0, marginBottom: '8px' }} onClick={() => navigate('/')}>
        <Icon name="arrow-left" size={18} /> Voltar ao feed
      </button>
      <h1 className="page-title">Jogos</h1>
      <p className="games-subtitle">Jogos rápidos com a Bíblia, valendo pontos para a sua igreja.</p>

      {GAMES.length === 0 ? (
        <div className="card games-empty">
          <span className="games-empty-icon" aria-hidden="true"><Icon name="gamepad" size={34} /></span>
          <strong>Os jogos estão chegando</strong>
          <span className="muted">O primeiro vai ser o Quiz da Bíblia. Fique de olho!</span>
        </div>
      ) : (
        <ul className="games-grid">
          {GAMES.map(g => {
            const tile = (
              <>
                <span className="games-tile-icon" aria-hidden="true"><Icon name={g.icon as any} size={26} /></span>
                <strong>{g.title}</strong>
                <span className="muted">{g.description}</span>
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
