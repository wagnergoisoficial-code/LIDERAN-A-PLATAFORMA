// Desenhos do jogo (SVG): os mascotes dos times e os dez montes.
window.Desenho = (() => {
  const eyes = (mood, y = 50, dx = 15) => {
    const p = (x) => mood === 'triste'
      ? `<circle cx="${x}" cy="${y}" r="5.5" fill="#1b1035"/><path d="M${x - 9} ${y - 9 + (x < 50 ? -1 : -5)}L${x + 9} ${y - 9 + (x < 50 ? -5 : -1)}" stroke="#1b1035" stroke-width="3.5" stroke-linecap="round"/>`
      : mood === 'feliz' ? `<path d="M${x - 8} ${y + 3}q8 -12 16 0" fill="none" stroke="#1b1035" stroke-width="5" stroke-linecap="round"/>`
        : `<circle cx="${x}" cy="${y}" r="7" fill="#1b1035"/><circle cx="${x + 2.5}" cy="${y - 2.5}" r="2.4" fill="#fff"/>`;
    return p(50 - dx) + p(50 + dx);
  };
  const mouth = (mood, y) => mood === 'triste' ? `<path d="M41 ${y + 6}q9 -9 18 0" fill="none" stroke="#1b1035" stroke-width="4" stroke-linecap="round"/>`
    : mood === 'feliz' ? `<path d="M37 ${y - 2}h26q-2 17 -13 17t-13 -17z" fill="#8a1538"/><path d="M43 ${y + 10}q7 -6 14 0q-3 5 -7 5t-7 -5z" fill="#ff7b9c"/>`
      : `<path d="M41 ${y}q9 9 18 0" fill="none" stroke="#1b1035" stroke-width="4" stroke-linecap="round"/>`;
  const ring = (n, r, s, fill, cy = 50) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832; return `<circle cx="${(50 + Math.cos(a) * r).toFixed(1)}" cy="${(cy + Math.sin(a) * r).toFixed(1)}" r="${s}" fill="${fill}"/>`; }).join('');
  const FACES = {
    leao: (m) => `${ring(12, 35, 13, '#c2410c')}<circle cx="50" cy="50" r="36" fill="#ea580c"/><circle cx="24" cy="24" r="9" fill="#ffc53d"/><circle cx="76" cy="24" r="9" fill="#ffc53d"/><circle cx="50" cy="53" r="29" fill="#ffc53d"/><path d="M50 24a29 29 0 0 1 0 58a34 34 0 0 0 0 -58z" fill="#f59e0b"/><ellipse cx="50" cy="66" rx="17" ry="12" fill="#fff3d6"/>${eyes(m, 49, 13)}<path d="M43 59h14l-7 7z" fill="#7c2d12"/>${mouth(m, 69)}`,
    aguia: (m) => `<path d="M12 96q2 -44 38 -46q36 2 38 46z" fill="#7c3f12"/><path d="M50 50q36 2 38 46h-22q4 -30 -16 -46z" fill="#5b2c0b"/><circle cx="50" cy="44" r="33" fill="#fff"/><path d="M50 11a33 33 0 0 1 0 66a40 40 0 0 0 0 -66z" fill="#dbe4f5"/><path d="M32 17q6 -17 18 -10q12 -7 18 10q-18 -8 -36 0z" fill="#fff"/>${eyes(m, 42, 15)}<path d="M37 54q13 -9 26 0q-2 15 -13 22q-11 -7 -13 -22z" fill="#ffb703"/><path d="M37 55q13 5 26 0q-3 6 -13 7t-13 -7z" fill="#e08a00"/>${m === 'feliz' ? '<path d="M42 62q8 5 16 0l-8 11z" fill="#8a1538"/>' : ''}`,
    cordeiro: (m) => `${ring(11, 30, 15, '#fff', 46)}<circle cx="50" cy="46" r="32" fill="#fff"/><ellipse cx="14" cy="52" rx="13" ry="8" fill="#f2b8a0" transform="rotate(-22 14 52)"/><ellipse cx="86" cy="52" rx="13" ry="8" fill="#e09c84" transform="rotate(22 86 52)"/><path d="M50 26q25 0 25 28q0 32 -25 34q-25 -2 -25 -34q0 -28 25 -28z" fill="#ffd9c7"/><path d="M50 26q25 0 25 28q0 32 -25 34q15 -14 13 -36q-1 -18 -13 -26z" fill="#f7c0aa"/>${ring(6, 12, 9, '#fff', 25)}${eyes(m, 52, 12)}<path d="M45 64h10l-5 5z" fill="#b4506a"/>${mouth(m, 72)}`,
    peixe: (m) => `<path d="M50 14q-2 -10 -12 -9M50 14q2 -10 12 -9" fill="none" stroke="#7fe3ff" stroke-width="5" stroke-linecap="round"/><path d="M84 60q14 -4 13 -20q-10 0 -14 9z" fill="#1766c2"/><path d="M8 58q0 -42 42 -42t42 42q0 34 -42 34t-42 -34z" fill="#2f9bff"/><path d="M50 16q42 0 42 42q0 34 -42 34q30 -12 28 -42q-2 -24 -28 -34z" fill="#1766c2"/><path d="M11 66q39 18 78 0q-6 26 -39 26t-39 -26z" fill="#e6f7ff"/><path d="M30 74v12M42 77v14M58 77v14M70 74v12" stroke="#a9d8f5" stroke-width="3" stroke-linecap="round"/>${eyes(m, 47, 20)}${mouth(m, 59)}`,
  };
  const mascote = (k, mood = 'normal') => `<svg class="masc" viewBox="-4 -4 108 108" aria-hidden="true">${FACES[k](mood)}</svg>`;

  // céu de cima, céu de baixo, serra longe, serra perto, monte (luz), monte (sombra), chão
  const COR = [0,
    ['#19b5fe', '#b8f3ff', '#8fd9e8', '#5cc3b0', '#2dbf6e', '#17935a', '#0e6e4a'],
    ['#ff8a3c', '#ffe08a', '#ffbd6e', '#f79a4b', '#f2643d', '#c9402f', '#8f2a34'],
    ['#21d4a3', '#ecffb8', '#a6ecab', '#6fd08a', '#8ab833', '#5f8f1f', '#3d6b22'],
    ['#ff5d8f', '#ffd3b0', '#ffa7a0', '#f9778f', '#d62f7b', '#a01865', '#6b0f52'],
    ['#ff6b35', '#ffe14d', '#ffb347', '#f2805a', '#a63a9c', '#752482', '#4a165f'],
    ['#8a4dff', '#ffb3ec', '#cf9bff', '#a873f0', '#5b2bc9', '#3f1a99', '#2a0f70'],
    ['#00b8a9', '#f8f3a0', '#8fe0b8', '#4ec5b0', '#0d8a9c', '#075f78', '#063f58'],
    ['#c1121f', '#ffb703', '#f77f3a', '#d6492f', '#8c1c3f', '#5c0f33', '#360a26'],
    ['#2563ff', '#bfe3ff', '#8db8f7', '#5f90ea', '#3f63d6', '#2a43a6', '#1b2c78'],
    ['#170b3b', '#8c2fc7', '#6326a8', '#46198a', '#4c2bb0', '#2d1680', '#1a0b52'],
  ];
  // contorno do monte: os pontos por onde os mascotes sobem
  const PEAK = [0, [200, 190], [205, 200], [195, 205], [215, 185], [190, 175], [210, 180], [200, 175], [195, 150], [205, 145], [200, 135]];
  const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-3 0h6v-18h-6z" fill="#5b3418"/><circle cy="-28" r="15" fill="${c}"/><circle cx="-10" cy="-20" r="10" fill="${c}"/><circle cx="10" cy="-21" r="10" fill="${c}"/><path d="M4 -42a15 15 0 0 1 14 22a12 12 0 0 1 -14 8a24 24 0 0 0 0 -30z" fill="#000" opacity=".16"/></g>`;
  const palm = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-3 0q-3 -22 4 -42l5 1q-6 20 -2 41z" fill="#6b3a1a"/><g fill="none" stroke="#0f7a4d" stroke-width="6" stroke-linecap="round"><path d="M3 -42q-16 -12 -28 2M3 -42q-10 -20 -24 -16M3 -42q16 -12 28 2M3 -42q8 -20 22 -16"/></g></g>`;
  const cloud = (x, y, s, o = 0.9) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff" opacity="${o}"><circle r="16"/><circle cx="20" cy="4" r="12"/><circle cx="-20" cy="5" r="11"/><rect x="-31" y="4" width="63" height="13" rx="6.5"/></g>`;
  const EXTRA = {
    1: (x, y) => `<g transform="translate(${x} ${y})"><path d="M-22 2h44l-4 -16h-36z" fill="#8a7f78"/><path d="M4 2h18l-4 -16h-12z" fill="#665c57"/><path d="M0 -14c-19 0 -17 -20 -7 -29c0 9 7 8 6 -9c14 9 21 38 1 38z" fill="#ff7b00"/><path d="M1 -14c-9 0 -9 -10 -2 -17c1 6 11 7 2 17z" fill="#ffe14d"/></g>`,
    4: (x, y) => `<g transform="translate(${x} ${y})"><path d="M-20 0v-12h40v12z" fill="#ffe3c4"/><path d="M6 0v-12h14v12z" fill="#e0b48e"/><path d="M-16 -13l30 -5M-14 -18l30 4" stroke="#7a3f1d" stroke-width="5" stroke-linecap="round"/></g>`,
    8: (x, y) => `<g transform="translate(${x} ${y})"><path d="M-22 0v-26q0 -11 10 -11t10 11v26z" fill="#f4e9d8"/><path d="M1 0v-26q0 -11 10 -11t10 11v26z" fill="#d9c7ae"/><path d="M-17 -24h10M-17 -17h10M-17 -10h10M6 -24h10M6 -17h10M6 -10h10" stroke="#8c1c3f" stroke-width="2.5" stroke-linecap="round"/></g>`,
    10: (x, y) => `<g transform="translate(${x} ${y})"><path d="M-36 -20h72q-6 22 -20 22h-32q-14 0 -20 -22z" fill="#b8672b"/><path d="M6 -20h30q-6 22 -20 22h-12z" fill="#8a4617"/><path d="M-20 -20v-14h40v14z" fill="#ffd38a"/><path d="M-26 -33l26 -14l26 14z" fill="#e0452f"/><path d="M-10 -30h8v8h-8zM4 -30h8v8h-8z" fill="#5b2b10"/></g>`,
  };
  /** Onde fica o mascote do lado l (0 ou 1) quando já subiu p (0 a 1). */
  const lugar = (lv, l, p) => { const q = Math.max(0, Math.min(1, p)), s = l ? [342, 455] : [58, 455], e = [PEAK[lv][0] + (l ? 40 : -40), PEAK[lv][1] + 22]; return [Math.round(s[0] + (e[0] - s[0]) * q), Math.round(s[1] + (e[1] - s[1]) * q)]; };
  /** O cenário do monte. a e b: mascotes; pa e pb: quanto já subiram (0 a 1). */
  const monte = (lv, { a, b, pa = 0, pb = 0, ma, mb, big, tam = 1, encaixe = 'slice' } = {}) => {
    const c = COR[lv], [px, py] = PEAK[lv], at = (l, p) => lugar(lv, l, p), id = 'g' + lv + (big ? 'b' : '');
    const night = lv === 10;
    const who = (k, s, p, mood) => { if (!k) return ''; const [x, y] = at(s, p); return `<g class="sobe" style="transform:translate(${x.toFixed(0)}px,${y.toFixed(0)}px)"><ellipse cy="2" rx="${22 * tam}" ry="${5 * tam}" fill="#000" opacity=".22"/><svg x="${-27 * tam}" y="${-54 * tam}" width="${54 * tam}" height="${54 * tam}" viewBox="-4 -4 108 108">${FACES[k](mood || 'normal')}</svg></g>`; };
    const snow = lv >= 9 ? `<path d="M${px} ${py}l-52 78q14 10 22 -4q12 16 25 0q12 14 24 2q12 12 34 -2z" fill="#fff"/><path d="M${px} ${py}l53 74q-14 10 -28 0q-6 -30 -25 -74z" fill="#c9d8ff"/>` : '';
    return `<svg class="cena" viewBox="0 0 400 520" preserveAspectRatio="xMidYMax ${encaixe}" aria-hidden="true">
<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${c[0]}"/><stop offset=".85" stop-color="${c[1]}"/></linearGradient></defs>
<rect x="-1500" y="-900" width="3400" height="1440" fill="${c[0]}"/><rect x="-1500" width="3400" height="520" fill="url(#${id})"/>
${night ? Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 137) % 900 - 250}" cy="${(i * 71) % 260 - 20}" r="${1 + i % 3 * 0.8}" fill="#fff" opacity="${0.5 + i % 4 * 0.14}"/>`).join('') + '<circle cx="318" cy="70" r="30" fill="#fff4c2"/><circle cx="330" cy="62" r="26" fill="#2b1259"/>'
    : `<circle cx="312" cy="${lv === 8 ? 150 : 82}" r="58" fill="#fff" opacity=".22"/><circle cx="312" cy="${lv === 8 ? 150 : 82}" r="40" fill="#fff6c9"/>${cloud(78, 92, 1.1)}${cloud(-120, 60, 1.4)}${cloud(500, 130, 1.3)}${cloud(214, 46, 0.7, 0.8)}`}
<path d="M-1500 370H-300Q-180 240 -60 330T140 300T330 320T520 270T700 380H1900V540H-1500z" fill="${c[2]}"/>
<path d="M-1500 420H-300Q-160 320 -20 380T190 360T400 350T560 330T700 420H1900V540H-1500z" fill="${c[3]}"/>
<path d="M-40 500Q60 440 ${px - 78} ${py + 120}Q${px - 30} ${py + 8} ${px} ${py}Q${px + 34} ${py + 10} ${px + 82} ${py + 122}Q345 440 445 500z" fill="${c[4]}"/>
<path d="M${px} ${py}Q${px + 34} ${py + 10} ${px + 82} ${py + 122}Q345 440 445 500H250Q${px + 60} ${py + 210} ${px + 22} ${py + 130}T${px} ${py}z" fill="${c[5]}"/>
${snow}
${(EXTRA[lv] || ((x, y) => `<g transform="translate(${x} ${y})"><path d="M-2 4h5v-42h-5z" fill="#5b3418"/><path d="M3 -38q14 -7 26 0v20q-12 -7 -26 0z" fill="#ffd23f"/><path d="M16 -40.500q7 0 13 2.500v20q-6 -3 -13 -3z" fill="#ff9f1c"/></g>`))(px, py + 2)}
<path d="M-1500 462H-300Q-100 440 100 458T420 452T700 460H1900V540H-1500z" fill="${c[6]}"/>
${lv === 3 || lv === 1 || lv === 7 ? [[-60, 470, 1.2], [18, 474, 1], [385, 474, 1.1], [470, 470, 1.3], [120, 476, 0.7]].map(([x, y, s]) => tree(x, y, s, lv === 3 ? '#a3c644' : '#35c26b')).join('') : lv === 2 || lv === 5 || lv === 8 ? [[-50, 472, 1.2], [14, 476, 1], [390, 476, 1.1], [476, 472, 1.2]].map((t) => palm(...t)).join('') : [[-60, 476], [10, 480], [392, 478], [480, 474]].map(([x, y], i) => `<path d="M${x - 24} ${y}l12 -${20 + i * 3}l16 -4l18 ${24 + i * 3}z" fill="${c[4]}"/><path d="M${x + 4} ${y - 24 - i * 3}l18 ${24 + i * 3}h-14z" fill="${c[5]}"/>`).join('')}
${who(a, 0, pa, ma)}${who(b, 1, pb, mb)}</svg>`;
  };
  return { mascote, monte, lugar, COR, KINDS: ['leao', 'aguia', 'cordeiro', 'peixe'], NOMES: { leao: tr('Leão'), aguia: tr('Águia'), cordeiro: tr('Cordeiro'), peixe: tr('Grande peixe') } };
})();
