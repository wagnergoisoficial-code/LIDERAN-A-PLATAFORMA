import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Composer } from '../../components/Composer';
import PageHeader from '../../components/PageHeader';
import Icon from '../../components/Icon';
import { SECTORS, Sector } from '../../lib/sectors';

/** Postar no feed em nome do setor (Liderança, Secretaria, Vértice, Projeto Ester), de dentro do painel. */
const SectorPost: React.FC<{ sector: Sector }> = ({ sector }) => {
  const info = SECTORS[sector];
  const [done, setDone] = useState(0);
  return (
    <div>
      <PageHeader title="Postar no feed" subtitle={`O post aparece no feed com o nome ${sector === 'ester' ? 'do' : 'da'} ${info.label} em destaque e o seu nome por baixo. Post de setor não conta pontos.`} />
      {done > 0 && (
        <p className="sector-done" role="status"><Icon name="check" size={18} /> Publicado no feed. <Link to="/">Ver no feed</Link></p>
      )}
      <div className="card sector-composer">
        {/* key: depois de publicar, o formulário volta limpo */}
        <Composer key={done} start="post" sector={sector} onPublished={() => setDone(n => n + 1)} />
      </div>
    </div>
  );
};

export default SectorPost;
