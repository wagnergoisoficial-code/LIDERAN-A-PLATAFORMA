import React, { useId, useMemo } from 'react';
import { categoryOf, findBook } from '../lib/bible';
import { constellationOf } from '../lib/constellations';

// A estrela de quatro pontas dos desenhos grandes
const sparkle = ([x, y]: [number, number], r: number) => {
  const p = (dx: number, dy: number) => `${(x + dx * r).toFixed(1)} ${(y + dy * r).toFixed(1)}`;
  return `M${p(0, -1)}Q${p(0.12, -0.12)} ${p(1, 0)}Q${p(0.12, 0.12)} ${p(0, 1)}Q${p(-0.12, 0.12)} ${p(-1, 0)}Q${p(-0.12, -0.12)} ${p(0, -1)}Z`;
};
const dots = (points: [number, number][]) => points.map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}h0`).join('');

interface Props {
  book: string;
  // Os capítulos lidos
  read?: number[];
  // O capítulo que vem a seguir: a estrela que pulsa
  next?: number | null;
  // O capítulo que acabou de ser lido: a estrela acende e o traço chega até ela
  fresh?: number | null;
  // small: no mapa do céu, só pontos e traços
  small?: boolean;
  // Desenha o traço todo aos poucos (o livro acabou, ou é a apresentação do plano)
  reveal?: boolean;
  label?: string;
}

/** O desenho de um livro no céu: uma estrela por capítulo, acesa quando o capítulo foi lido. */
const Constellation: React.FC<Props> = ({ book, read = [], next, fresh, small, reveal, label }) => {
  const info = findBook(book)!;
  const { stars, lines } = useMemo(() => constellationOf(book, info.chapters), [book, info.chapters]);
  const lit = useMemo(() => new Set(read.map(c => c - 1)), [read]);
  const on = (i: number) => lit.has(i);
  const isNew = fresh ? fresh - 1 : -1;
  const halo = useId();
  const done = lit.size >= info.chapters;
  // Com muitos capítulos, estrelas menores
  const size = Math.max(small ? 1.5 : 1.7, Math.min(small ? 2.9 : 4.6, (small ? 2.5 : 3.9) * Math.sqrt(24 / info.chapters)));

  const shown = lines.filter(l => l.needs.every(on));
  const still = shown.filter(l => !l.needs.includes(isNew));
  const arriving = shown.filter(l => l.needs.includes(isNew));
  const old = stars.filter((_, i) => on(i) && i !== isNew);

  return (
    <svg className={`constellation${small ? ' is-small' : ''}${done ? ' is-done' : ''}${reveal ? ' is-reveal' : ''}`} viewBox="-6 -6 112 112"
      style={{ '--tint': categoryOf(book).color } as React.CSSProperties} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {!small && <defs><radialGradient id={halo}><stop offset="0" stopColor="#ffd76a" stopOpacity=".62" /><stop offset=".45" stopColor="#ffd76a" stopOpacity=".2" /><stop offset="1" stopColor="#ffd76a" stopOpacity="0" /></radialGradient></defs>}
      {/* No mapa, o desenho que falta aparece bem de leve */}
      {small && !done && <path className="constellation-ghost" d={lines.map(l => l.d).join('')} />}
      <path className="constellation-off" d={dots(stars.filter((_, i) => !on(i) && i + 1 !== next))} strokeWidth={small ? size * 0.8 : size * 0.5} />
      {reveal
        ? shown.map((l, i) => <path key={i} className="constellation-line" d={l.d} pathLength={1} style={{ '--i': i / shown.length } as React.CSSProperties} />)
        : still.length > 0 && <path className="constellation-line" d={still.map(l => l.d).join('')} />}
      {arriving.map((l, i) => <path key={`n${i}`} className="constellation-line is-new" d={l.d} pathLength={1} />)}
      {!small && <g className="constellation-glow" fill={`url(#${halo})`}>{old.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={size * 1.9} />)}</g>}
      {small
        ? <path className="constellation-dot" d={dots(old)} strokeWidth={size * 1.35} />
        : <><path className="constellation-dot" d={dots(old)} strokeWidth={size * 0.72} /><path className="constellation-star" d={old.map(p => sparkle(p, size)).join('')} /></>}
      {isNew >= 0 && on(isNew) && (
        <g className="constellation-new">
          <circle className="constellation-ring" cx={stars[isNew][0]} cy={stars[isNew][1]} r={size * 1.5} />
          <circle className="constellation-glow" fill={`url(#${halo})`} cx={stars[isNew][0]} cy={stars[isNew][1]} r={size * 3.4} />
          <path className="constellation-dot" d={dots([stars[isNew]])} strokeWidth={size} />
          <path className="constellation-star" d={sparkle(stars[isNew], size * 1.7)} />
        </g>
      )}
      {next && !on(next - 1) && stars[next - 1] && (
        <g className="constellation-next">
          <circle cx={stars[next - 1][0]} cy={stars[next - 1][1]} r={size * 1.15} />
          <path d={dots([stars[next - 1]])} strokeWidth={size * 0.85} />
        </g>
      )}
    </svg>
  );
};

export default Constellation;
