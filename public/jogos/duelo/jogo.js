{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app'), { mascote, monte, lugar, COR, KINDS, NOMES } = Desenho, P = window.PERGUNTAS;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mix = (a) => { a = [...a]; for (let i = a.length; i-- > 1;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Os dez montes: nome, onde aparece na Bíblia, desafio, regra, dificuldade e segundos no frente a frente
const M = [0,
  [tr('Carmelo'), tr('1 Reis 18'), tr('Certo ou errado?'), tr('A frase é certa ou errada? Cuidado com o que todo mundo repete.'), tr('Fácil'), 10],
  [tr('Tabor'), tr('Juízes 4'), tr('Quem foi?'), tr('Descubra o personagem.'), tr('Fácil'), 12],
  [tr('Oliveiras'), tr('Lucas 22'), tr('Quem disse?'), tr('Leia a frase e diga de quem ela é.'), tr('Médio'), 13],
  [tr('Moriá'), tr('Gênesis 22'), tr('Complete o versículo'), tr('Falta uma palavra. Qual é?'), tr('Médio'), 14],
  [tr('Nebo'), tr('Deuteronômio 34'), tr('Linha do tempo'), tr('Toque nos quatro fatos na ordem em que aconteceram.'), tr('Difícil'), 35],
  [tr('Gilboa'), tr('1 Samuel 31'), tr('O intruso'), tr('Três combinam e um não. Ache o intruso.'), tr('Difícil'), 18],
  [tr('Gerizim'), tr('Deuteronômio 11'), tr('Que livro é?'), tr('Leia o versículo e diga em que livro ele está.'), tr('Muito difícil'), 20],
  [tr('Sinai'), tr('Êxodo 19'), tr('Palavra trocada'), tr('Uma palavra do versículo foi trocada. Toque nela.'), tr('Muito difícil'), 30],
  [tr('Hermom'), tr('Salmo 133'), tr('Detalhe de escriba'), tr('Nomes e números que quase ninguém guarda.'), tr('Dificílimo'), 20],
  [tr('Ararate'), tr('Gênesis 8'), tr('Quem é?'), tr('As pistas aparecem uma por uma. Quem espera sabe mais, quem arrisca sai na frente.'), tr('Dificílimo'), 32],
];
const POR_MONTE = 2, SO_UM = 6, RISCO = 6; // perguntas por monte na subida; perguntas num monte só; monte em que errar passa a tirar pontos
const vale = (lv) => lv * 10, multa = (lv) => (lv >= RISCO ? lv * 5 : 0);

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let S = { tela: 'inicio', times: [{ n: 'Sede', m: 'leao', p: 0 }, { n: 'Waterbury', m: 'aguia', p: 0 }], modo: 'face', plano: [], i: 0, log: [], tipo: 'subida' };
let Q = null, raf = 0, last = 0, paused = false, timers = [];
const later = (f, ms) => timers.push(setTimeout(f, ms));
const limpa = () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers = []; Q = null; paused = false; };
const salva = () => store.set('duelo-estado', { ...S, em: Date.now() });

const ICO = {
  volta: '<path d="M15 5l-7 7l7 7"/>', pausa: '<path d="M8 5v14M16 5v14"/>',
  som: '<path d="M4 10v4h4l5 4v-12l-5 4zM17 9q2 3 0 6M19.500 6.500q4 5.500 0 11"/>', mudo: '<path d="M4 10v4h4l5 4v-12l-5 4zM17 10l4 4M21 10l-4 4"/>',
};
const ico = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="#1b1035" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[n]}</svg>`;
const naFourux = location.pathname.startsWith('/jogos/'); // dentro da Fourux: mostra a seta de volta para /jogos
const mudo = () => !Som.on.fx && !Som.on.music;
const btSom = () => `<button class="redondo" data-a="som" aria-label="${mudo() ? tr('Ligar o som') : tr('Desligar o som')}">${ico(mudo() ? 'mudo' : 'som')}</button>`;
const placar = (vez = -1) => `<div class="placar">${S.times.map((t, i) => `<div class="pl ${i ? 'b' : ''} ${vez === i ? 'vez' : ''}">${mascote(t.m)}<div><span>${esc(t.n)}</span><b>${t.p}</b></div></div>`).join('')}</div>`;

/* ─── telas ─── */
const TELAS = {
  inicio() {
    const [a, b] = S.times, seg = S.plano.length && S.i < S.plano.length;
    Som.music(0);
    app.innerHTML = `<section class="tela inicio">${monte(1, { a: a.m, b: b.m, pa: 0.5, pb: 0.5, ma: 'feliz', mb: 'feliz', big: 1, tam: 1.5, encaixe: 'meet' })}
      <div class="topo">${naFourux ? `<a class="redondo volta" href="/jogos" aria-label="${tr('Voltar para os jogos')}">${ico('volta')}</a>` : '<claude-share></claude-share>'}${btSom()}</div>
      <h1 class="titulo">${tr('Duelo <small>de igrejas</small>')}</h1>
      <div style="flex:1"></div>
      <div class="fundo">${naFourux ? `<button class="bt" data-a="aovivo">${tr('Duelo ao vivo')}</button>` : ''}${seg ? `<button class="bt ${naFourux ? 'claro' : ''}" data-a="continua">${tr('Continuar o duelo')}</button><button class="bt claro" data-a="preparo">${tr('Começar outro')}</button>` : `<button class="bt ${naFourux ? 'claro' : ''}" data-a="preparo">${naFourux ? tr('Jogar neste celular, sem pontos') : tr('Jogar')}</button>`}</div></section>`;
  },
  preparo() {
    app.innerHTML = `<section class="tela painel"><div class="dentro">
      <div class="barra"><button class="redondo" data-a="inicio" aria-label="${tr('Voltar')}">${ico('volta')}</button><h2>${tr('Quem joga?')}</h2>${btSom()}</div>
      <div class="times">${S.times.map((t, i) => `<div class="time ${i ? 'b' : ''}"><button class="muda" data-a="mascote" data-i="${i}" aria-label="${tr('Trocar mascote ({0})', NOMES[t.m])}">${mascote(t.m, 'feliz')}</button><label>${tr('Igreja {0}', i + 1)}<input id="nome${i}" maxlength="18" autocomplete="off" value="${esc(t.n)}"></label></div>`).join('')}</div>
      <p style="text-align:center;font-weight:700">${tr('Toque no bicho para trocar o mascote.')}</p>
      <div class="barra"><h2>${tr('Como vão jogar?')}</h2></div>
      <div class="modos">
        <button class="modo" data-a="modo" data-m="face" aria-pressed="${S.modo === 'face'}"><svg viewBox="0 0 88 74"><rect x="27" y="4" width="34" height="66" rx="7" fill="#1b1035"/><rect x="30" y="8" width="28" height="28" rx="3" fill="#0b63e5"/><rect x="30" y="38" width="28" height="28" rx="3" fill="#e5195f"/><circle cx="12" cy="37" r="9" fill="#ffd23f"/><circle cx="76" cy="37" r="9" fill="#ffd23f"/></svg><b>${tr('Frente a frente')}</b>${tr('Um celular deitado na mesa e um jogador de cada lado. Quem acerta primeiro leva.')}</button>
        <button class="modo" data-a="modo" data-m="tv" aria-pressed="${S.modo === 'tv'}"><svg viewBox="0 0 88 74"><rect x="8" y="4" width="72" height="44" rx="6" fill="#1b1035"/><rect x="12" y="8" width="64" height="36" rx="3" fill="#ffd23f"/><rect x="20" y="15" width="20" height="9" rx="3" fill="#e5195f"/><rect x="48" y="15" width="20" height="9" rx="3" fill="#0b63e5"/><rect x="20" y="29" width="48" height="8" rx="3" fill="#fff"/><g fill="#ff9d4d"><circle cx="20" cy="62" r="8"/><circle cx="44" cy="62" r="8"/><circle cx="68" cy="62" r="8"/></g></svg><b>${tr('Telão')}</b>${tr('Na TV ou no projetor. Cada igreja responde na sua vez, e o erro vira rebote.')}</button>
      </div>
      <button class="bt" data-a="montes">${tr('Escolher o monte')}</button><p class="credito">${tr('Versículos da Bíblia Livre, © Diego Santos, Mario Sérgio e Marco Teles, licença Creative Commons Atribuição 3.0 Brasil.')}</p></div></section>`;
  },
  montes() {
    app.innerHTML = `<section class="tela painel"><div class="dentro">
      <div class="barra"><button class="redondo" data-a="preparo" aria-label="${tr('Voltar')}">${ico('volta')}</button><h2>${tr('Dez montes')}</h2>${btSom()}</div>
      <button class="bt" data-a="subida">${tr('Subir os 10 montes')}</button>
      <p style="text-align:center;font-weight:700">${tr('Do fácil ao dificílimo, com {0} perguntas em cada um. Ou treine um monte só:', POR_MONTE)}</p>
      <div class="montes">${M.slice(1).map((m, k) => `<button class="monte" data-a="um" data-lv="${k + 1}">${monte(k + 1)}<span><b>${k + 1}. ${m[0]}</b>${m[2]}<br>${m[4]}</span></button>`).join('')}</div></div></section>`;
  },
  entrada() {
    const lv = S.plano[S.i].lv, m = M[lv], max = Math.max(60, S.plano.slice(0, S.i).reduce((s, q) => s + vale(q.lv), 0) * 0.9), des = S.plano[S.i].des;
    const pos = (t) => S.tipo === 'subida' ? Math.min(0.92, S.i / S.plano.length * 0.3 + t.p / max * 0.6) : 0.1;
    Som.music(lv); Som.play('monte', 0.15);
    app.innerHTML = `<section class="tela entrada" style="--chao:${COR[lv][6]}"><div class="vista">${monte(lv, { a: S.times[0].m, b: S.times[1].m, big: 1, tam: 1.7, encaixe: 'meet' })}${placar()}</div>
      <div class="cartao"><span class="selo">${des ? tr('Desempate') : tr('Monte {0} de 10. {1}', lv, m[4])}</span><h2>${m[0]} <small>${m[1]}</small></h2><h3>${m[2]}</h3><p>${m[3]}</p>
      <p><strong>${tr('Acerto vale {0}.', vale(lv))}</strong> ${multa(lv) && !des ? tr('Errar tira {0}.', multa(lv)) : tr('Errar não tira pontos.')}</p>
      <button class="bt" data-a="valendo">${tr('Valendo!')}</button></div></section>`;
    const g = $$('.sobe', app);
    later(() => S.times.forEach((t, i) => { const [x, y] = lugar(lv, i, pos(t)); g[i].style.transform = `translate(${x}px,${y}px)`; }), 350);
  },
  final() {
    const [a, b] = S.times, win = a.p === b.p ? -1 : a.p > b.p ? 0 : 1, lv = S.plano.at(-1).lv;
    Som.music(0); Som.play(win < 0 ? 'monte' : 'vitoria', 0.1);
    app.innerHTML = `<section class="tela final" style="--chao:${COR[lv][6]}"><div class="vista">${monte(lv, { a: a.m, b: b.m, tam: 1.9, encaixe: 'meet', pa: win === 0 ? 1 : win < 0 ? 0.6 : 0.3, pb: win === 1 ? 1 : win < 0 ? 0.6 : 0.3, ma: win === 1 ? 'triste' : 'feliz', mb: win === 0 ? 'triste' : 'feliz', big: 1 })}</div>
      ${win < 0 ? '' : `<div class="papel">${Array.from({ length: 46 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#ffd23f', '#e5195f', '#4be39d', '#0b63e5', '#d3a5ff', '#ff9d4d'][i % 6]};animation-delay:-${(i * 0.37) % 3.4}s"></i>`).join('')}</div>`}
      <div class="cartao"><span class="selo">${S.tipo === 'subida' ? tr('Fim da subida') : tr('Fim do monte {0}', M[lv][0])}</span>
      <h2>${win < 0 ? tr('Empate!') : tr('{0} venceu!', esc(S.times[win].n))}</h2><div class="pontos"><span>${esc(a.n)} ${a.p}</span><span>${esc(b.n)} ${b.p}</span></div>
      <p>${tr('Quem acertou cada pergunta:')}</p><div class="quadro">${S.log.map((l) => `<i class="${l.t === 0 ? 'a' : l.t === 1 ? 'b' : 'e'}" title="${M[l.lv][0]}">${l.lv}</i>`).join('')}</div>
      <button class="bt" data-a="revanche">${tr('Revanche')}</button><div class="dois"><button class="bt claro" data-a="montes">${tr('Outro monte')}</button><button class="bt claro" data-a="inicio">${tr('Início')}</button></div></div></section>`;
  },
  jogo() { comeca(); },
};
const vai = (t) => { limpa(); S.tela = t; salva(); TELAS[t](); app.scrollTop = 0; };

/* ─── sorteio ─── */
const tira = (lv, n, fora = []) => {
  const used = store.get('duelo-usadas', {}), u = new Set(used[lv] || []);
  let pool = P[lv].filter((q) => !u.has(q.id) && !fora.includes(q.id));
  if (pool.length < n) { u.clear(); pool = P[lv].filter((q) => !fora.includes(q.id)); }
  const got = mix(pool).slice(0, n).map((q) => q.id);
  got.forEach((id) => u.add(id)); used[lv] = [...u]; store.set('duelo-usadas', used);
  return got.map((id) => ({ lv, id }));
};
const inicia = (tipo, lv) => {
  S.tipo = tipo; S.lv = lv; S.i = 0; S.log = []; S.times.forEach((t) => (t.p = 0)); S.comeco = Math.random() < 0.5 ? 0 : 1; S.des = 0;
  S.plano = tipo === 'subida' ? M.slice(1).flatMap((_, k) => tira(k + 1, POR_MONTE)) : tira(lv, SO_UM);
  vai('entrada');
};

/* ─── pergunta ─── */
const troca = (tok, de, por) => tok.replace(de, por);
const limpo = (s) => s.replace(/[.,;:!?()]/g, '');
const monta = () => {
  const { lv, id, des } = S.plano[S.i], q = P[lv].find((x) => x.id === id);
  Q = { lv, q, des, tipo: lv === 5 ? 'ordem' : lv === 8 ? 'palavra' : 'escolha', trava: [false, false], pick: [[], []], fora: [], fase: 'espera', pistas: 1 };
  if (Q.tipo === 'palavra') { Q.tok = q.v.split(' '); Q.alvo = Q.tok.findIndex((t) => limpo(t) === q.c); Q.tok[Q.alvo] = troca(Q.tok[Q.alvo], q.c, q.f); }
  else if (lv === 1) { Q.ops = [tr('Certo'), tr('Errado')]; Q.certa = Q.ops.indexOf(q.o[0]); }
  else { do Q.ops = mix(q.o); while (Q.tipo === 'ordem' && Q.ops.every((x, i) => x === q.o[i])); Q.certa = Q.ops.indexOf(q.o[0]); }
  Q.total = M[lv][5] * (S.modo === 'tv' ? 1.7 : 1); Q.resta = Q.total;
  Q.vez = (S.comeco + S.i) % 2;
};
const pergunta = (t) => {
  const { q, lv } = Q, asp = (s) => `“${esc(s)}”`;
  if (Q.tipo === 'palavra') return `<div class="perg toque"><small>${tr('{0}, Bíblia Livre. Toque na palavra trocada', esc(q.ref))}</small><div class="verso">${Q.tok.map((w, i) => `<button class="pal ${Q.fora.includes(i) ? 'fora' : ''}" data-o="${i}" data-t="${t}">${esc(w)}</button>`).join('')}</div></div>`;
  let corpo;
  if (lv === 10) corpo = `<small>${tr('Quem é?')}</small>${q.k.map((k, i) => `<span class="pista ${i < Q.pistas ? (i === Q.pistas - 1 && i ? 'nova' : '') : 'oculta'}">${i < Q.pistas ? esc(k) : tr('Mais uma pista vem aí')}</span>`).join('')}`;
  else if (Q.tipo === 'ordem') corpo = `<small>${tr('Linha do tempo')}</small><span>${tr('Toque na ordem em que aconteceu, do primeiro ao último.')}</span>`;
  else if (lv === 4) corpo = `<small>${tr('Complete o versículo (Bíblia Livre)')}</small><span>“${esc(q.q).replace('___', '<span class="falta"></span>')}”</span>`;
  else if (lv === 3 || lv === 7) corpo = `<small>${tr('{0} (Bíblia Livre)', M[lv][2])}</small><span>${asp(q.q)}</span>`;
  else corpo = `${lv === 1 ? `<small>${tr('Certo ou errado?')}</small>` : ''}<span>${esc(q.q)}</span>`;
  return `<div class="perg">${corpo}</div><div class="ops">${Q.ops.map((o, i) => `<button class="op ${Q.fora.includes(i) ? 'fora' : ''}" data-o="${i}" data-t="${t}">${Q.tipo === 'ordem' ? '<u></u>' : ''}<span>${esc(o)}</span></button>`).join('')}</div>`;
};
const cab = (t, tag = '') => `<div class="cab">${mascote(S.times[t].m)}<b>${esc(S.times[t].n)}</b>${tag}<i>${S.times[t].p}</i></div>`;
const meio = () => `<div class="meio"><button class="redondo" data-a="pausa" aria-label="${tr('Pausar')}">${ico('pausa')}</button><div class="tempo"><i></i></div><span class="vale">${vale(Q.lv)}</span></div>`;

// Letra do maior tamanho que couber em cada lado
const cabe = () => $$('.lado', app).forEach((l) => {
  const c = $('.corpo,.res', l); if (!c) return;
  const top = S.modo === 'tv' ? Math.min(46, Math.max(22, innerWidth / 26)) : Math.min(30, Math.max(21, l.clientWidth / 17));
  let f = top;
  for (; f > 11.5; f -= 0.5) { l.style.setProperty('--fs', f + 'px'); const kids = [...c.children, ...$$('.perg,.op', c)]; if (c.scrollHeight <= c.clientHeight + 1 && kids.every((k) => k.scrollHeight <= k.clientHeight + 2 && k.scrollWidth <= k.clientWidth + 2)) break; }
});

const desenha = () => {
  if (S.modo === 'face') app.innerHTML = `<section class="tela jogo face"><div class="lado b vira" data-l="1">${cab(1)}<div class="corpo">${pergunta(1)}</div></div>${meio()}<div class="lado" data-l="0">${cab(0)}<div class="corpo">${pergunta(0)}</div></div></section>`;
  else {
    const t = Q.vez, reb = Q.fase === 'rebote';
    app.innerHTML = `<section class="tela jogo tv" style="--ceu:${COR[Q.lv][0]}">${monte(Q.lv, { big: 1 })}${placar(t)}<div class="lado ${t ? 'b' : ''}" data-l="${t}">${`<div class="cab">${mascote(S.times[t].m)}<b>${reb ? tr('Rebote: {0}', esc(S.times[t].n)) : tr('Vez de {0}', esc(S.times[t].n))}</b><em>${M[Q.lv][0]}</em></div>`}<div class="corpo">${pergunta(t)}</div><div class="acoes">${Q.lv >= RISCO && !reb && !Q.des ? `<button class="bt claro" data-a="passa">${tr('Passar')}</button>` : ''}<button class="bt" data-a="confirma" disabled>${tr('Confirmar')}</button></div></div>${meio()}</section>`;
    $('.vale', app).textContent = reb ? vale(Q.lv) / 2 : vale(Q.lv);
  }
  cabe();
};

const comeca = () => {
  monta(); desenha();
  const novo = S.i === 0 || S.plano[S.i - 1].lv !== Q.lv || S.plano[S.i].des;
  if (!novo) return later(() => valendo('vale'), 350);
  const c = document.createElement('div'); c.className = 'conta'; app.append(c);
  [3, 2, 1].forEach((n, i) => later(() => { c.innerHTML = `<span>${n}</span>`; Som.play('conta'); }, i * 700));
  later(() => { c.remove(); Som.play('vai'); valendo('vale'); }, 2100);
};
const valendo = (fase) => { Q.fase = fase; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tique); };
const tique = (now) => {
  if (!Q || !['vale', 'rebote'].includes(Q.fase)) return;
  const d = Math.min(0.25, (now - last) / 1000); last = now;
  if (!paused) {
    const antes = Q.resta; Q.resta = Math.max(0, Q.resta - d);
    const bar = $('.tempo i', app); if (bar) bar.style.transform = `scaleX(${Q.resta / Q.total})`;
    if (Math.ceil(antes) !== Math.ceil(Q.resta) && Q.resta <= 5 && Q.resta > 0) { Som.play('relogio'); $('.tempo', app)?.classList.add('fim'); }
    if (Q.lv === 10 && Q.fase === 'vale') { const n = Math.min(3, 1 + Math.floor((Q.total - Q.resta) / (Q.total * 0.2))); if (n > Q.pistas) { Q.pistas = n; Som.play('pista'); atualizaPistas(); } }
    if (Q.resta <= 0) return acabou();
  }
  raf = requestAnimationFrame(tique);
};
const atualizaPistas = () => { $$('.perg', app).forEach((p) => $$('.pista', p).forEach((s, i) => { if (i < Q.pistas && s.classList.contains('oculta')) { s.classList.remove('oculta'); s.classList.add('nova'); s.textContent = Q.q.k[i]; } })); cabe(); };

const acertou = (t) => Q.tipo === 'ordem' ? Q.pick[t].map((i) => Q.ops[i]).join('|') === Q.q.o.join('|') : Q.pick[t][0] === (Q.tipo === 'palavra' ? Q.alvo : Q.certa);
const numeros = (t) => $$(`.op[data-t="${t}"]`, app).forEach((b) => { const n = Q.pick[t].indexOf(+b.dataset.o); $('u', b).textContent = n < 0 ? '' : n + 1; b.classList.toggle('sel', n >= 0); });

const toca = (t, o) => {
  if (!Q || paused || !['vale', 'rebote'].includes(Q.fase) || Q.trava[t]) return;
  if (Q.fora.includes(o)) return;
  const pk = Q.pick[t];
  if (Q.tipo === 'ordem') {
    const at = pk.indexOf(o);
    if (at >= 0) { pk.splice(at); Som.play('desfaz'); } else if (pk.length < 4) { pk.push(o); Som.play('escolhe'); }
    numeros(t);
    if (S.modo === 'face' && pk.length === 4) julga(t);
  } else {
    Q.pick[t] = [o];
    if (S.modo === 'face') return julga(t);
    Som.play('escolhe'); $$('.op,.pal', app).forEach((b) => b.classList.toggle('sel', +b.dataset.o === o));
  }
  if (S.modo === 'tv') $('[data-a=confirma]', app).disabled = Q.pick[t].length < (Q.tipo === 'ordem' ? 4 : 1);
};
const julga = (t) => {
  if (acertou(t)) return revela(t, Q.fase === 'rebote' ? vale(Q.lv) / 2 : vale(Q.lv));
  const m = Q.des || Q.fase === 'rebote' ? 0 : multa(Q.lv), tirou = Math.min(m, S.times[t].p); S.times[t].p -= tirou;
  Som.play('errado'); Q.trava[t] = true; Q.perdeu = Q.perdeu || [0, 0]; Q.perdeu[t] = tirou;
  if (S.modo === 'tv') return paraRebote();
  if (Q.trava[0] && Q.trava[1]) return later(() => revela(-1, 0), 700);
  const l = $(`.lado[data-l="${t}"]`, app), x = document.createElement('div'); x.className = 'trava';
  x.innerHTML = `${mascote(S.times[t].m, 'triste')}${tr('Errou!')}<small>${tirou ? `${tr('Menos {0} pontos.', tirou)} ` : ''}${tr('Agora a chance é só do outro lado.')}</small>`;
  l.append(x); $('.cab i', l).textContent = S.times[t].p;
};
const paraRebote = () => {
  if (Q.fase === 'rebote' || Q.lv === 1) return revela(-1, 0);
  if (Q.tipo !== 'ordem' && Q.pick[Q.vez].length) Q.fora.push(Q.pick[Q.vez][0]);
  Q.vez = 1 - Q.vez; Q.pick = [[], []]; Q.pistas = 3; Q.total = Q.resta = Math.round(Q.total * 0.6); Q.fase = 'rebote';
  Som.play('rebote', 0.45); desenha(); valendo('rebote');
};
const acabou = () => S.modo === 'tv' ? (Som.play('errado'), Q.pick[Q.vez] = [], paraRebote()) : revela(-1, 0);

const certaHtml = () => {
  const { q, lv } = Q;
  if (Q.tipo === 'ordem') return `<ol>${q.o.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
  if (Q.tipo === 'palavra') return `<div class="cert"><s>${esc(q.f)}</s> <mark>${esc(q.c)}</mark></div>`;
  if (lv === 1) return `<div class="cert"><mark>${q.o[0] === tr('Certo') ? tr('A frase está certa') : tr('A frase está errada')}</mark></div>`;
  return `<div class="cert"><mark>${esc(q.o[0])}</mark></div>`;
};
const revela = (t, pts) => {
  if (!Q || Q.fase === 'fim') return;
  Q.fase = 'fim'; cancelAnimationFrame(raf);
  if (t >= 0) S.times[t].p += pts;
  S.log.push({ lv: Q.lv, t }); S.i++; salva();
  Som.play(t < 0 ? 'ninguem' : 'certo');
  const res = (i) => `<div class="res">${`<h3 class="${t === i ? 'sim' : 'nao'}">${t === i ? tr('Mais {0}!', pts) : t < 0 ? tr('Ninguém pontuou') : tr('Ponto de {0}', esc(S.times[t].n))}</h3>`}${certaHtml()}<p>${esc(Q.q.w)}</p><small>${esc(Q.q.ref)}</small></div>`;
  if (S.modo === 'face') $$('.lado', app).forEach((l) => { const i = +l.dataset.l; l.innerHTML = cab(i) + res(i); $('.cab .masc', l).outerHTML = mascote(S.times[i].m, t === i ? 'feliz' : t < 0 ? 'normal' : 'triste'); });
  else {
    const l = $('.lado', app); $('.placar', app).outerHTML = placar(t);
    if (t >= 0) l.classList.toggle('b', t === 1);
    l.innerHTML = `<div class="cab">${mascote(S.times[Math.max(t, 0)].m, t < 0 ? 'triste' : 'feliz')}<b>${t < 0 ? tr('Ninguém pontuou') : tr('Ponto de {0}!', esc(S.times[t].n))}</b></div>` + res(t);
    if (t >= 0) $('.res h3', l).textContent = tr('Mais {0}!', pts); else $('.res h3', l).remove();
  }
  $('.meio', app).innerHTML = `<button class="redondo" data-a="pausa" aria-label="${tr('Pausar')}">${ico('pausa')}</button><button class="bt" data-a="proxima">${S.i < S.plano.length ? tr('Próxima') : tr('Resultado')}</button>`;
  Q.pronto = performance.now() + 500; // evita passar sem querer com o toque da resposta
  cabe();
};
const proxima = () => {
  if (Q?.pronto > performance.now()) return;
  if (S.i >= S.plano.length) {
    // Empatou no fim: desempate em montes difíceis (no telão, uma pergunta para cada igreja)
    if (S.times[0].p === S.times[1].p && S.des < 3) {
      S.des++; const lv = S.tipo === 'subida' ? 6 + Math.floor(Math.random() * 5) : S.lv;
      const n = S.modo === 'tv' ? 2 : 1; S.plano.push(...tira(lv, n, S.plano.map((x) => x.id)).map((x) => ({ ...x, des: 1 })));
      return vai('entrada');
    }
    return vai('final');
  }
  vai(S.plano[S.i].lv !== S.plano[S.i - 1].lv ? 'entrada' : 'jogo');
};

/* ─── pausa e toques ─── */
const pausa = () => {
  if ($('.pausa', app)) return; paused = true;
  const d = document.createElement('div'); d.className = 'pausa';
  d.innerHTML = `<div role="dialog" aria-label="${tr('Pausa')}"><h2>${tr('Pausa')}</h2><button class="bt" data-a="volta">${tr('Continuar')}</button><button class="liga" data-a="liga" data-k="fx">${tr('Sons do jogo')}<b>${Som.on.fx ? tr('ligados') : tr('desligados')}</b></button><button class="liga" data-a="liga" data-k="music">${tr('Música')}<b>${Som.on.music ? tr('ligada') : tr('desligada')}</b></button><button class="bt claro" data-a="sai">${tr('Sair do duelo')}</button></div>`;
  app.append(d);
};
const A = {
  aovivo: () => { limpa(); AoVivo.abre(); },
  inicio: () => vai('inicio'), preparo: () => vai('preparo'), montes: () => vai('montes'),
  continua: () => vai(S.i > 0 && S.plano[S.i].lv === S.plano[S.i - 1].lv ? 'jogo' : 'entrada'),
  subida: () => inicia('subida'), um: (b) => inicia('monte', +b.dataset.lv), revanche: () => inicia(S.tipo, S.lv),
  valendo: () => vai('jogo'), proxima, pausa,
  volta: () => { $('.pausa', app)?.remove(); paused = false; last = performance.now(); },
  sai: () => vai('inicio'),
  passa: () => { if (Q?.fase === 'vale') { Q.pick[Q.vez] = []; paraRebote(); } },
  confirma: () => { if (Q && ['vale', 'rebote'].includes(Q.fase)) julga(Q.vez); },
  liga: (b) => { const on = Som.toggle(b.dataset.k); $('b', b).textContent = b.dataset.k === 'fx' ? (on ? tr('ligados') : tr('desligados')) : (on ? tr('ligada') : tr('desligada')); },
  som: (b) => { const m = mudo(); if (Som.on.fx !== m) Som.toggle('fx'); if (Som.on.music !== m) Som.toggle('music'); b.outerHTML = btSom(); },
  mascote: (b) => { const i = +b.dataset.i; let k = KINDS.indexOf(S.times[i].m); do k = (k + 1) % KINDS.length; while (KINDS[k] === S.times[1 - i].m); S.times[i].m = KINDS[k]; b.innerHTML = mascote(KINDS[k], 'feliz'); b.setAttribute('aria-label', tr('Trocar mascote ({0})', NOMES[KINDS[k]])); salva(); },
  modo: (b) => { S.modo = b.dataset.m; $$('.modo', app).forEach((x) => x.setAttribute('aria-pressed', x === b)); salva(); },
};
// As respostas valem no instante em que o dedo encosta, para os dois lados poderem tocar juntos
app.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-o]'); if (b) toca(+b.dataset.t, +b.dataset.o); });
app.addEventListener('click', (e) => {
  const o = e.target.closest('[data-o]'); if (o) { if (e.detail === 0) toca(+o.dataset.t, +o.dataset.o); return; }
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  Som.wake(); if (!['valendo', 'proxima', 'confirma'].includes(b.dataset.a)) Som.play('toque');
  A[b.dataset.a](b);
});
app.addEventListener('input', (e) => { const m = /^nome([01])$/.exec(e.target.id); if (m) { S.times[m[1]].n = e.target.value.trim() || tr('Igreja {0}', +m[1] + 1); salva(); } });
addEventListener('resize', () => cabe());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Q && Q.fase !== 'fim') pausa(); Som.dorme?.(); } });
document.addEventListener('gesturestart', (e) => e.preventDefault());

const abre = (d) => {
  const g = d?.S || store.get('duelo-estado', null);
  if (g?.times?.length === 2 && g.plano?.every((x) => P[x.lv]?.some((q) => q.id === x.id))) { S = { ...S, ...g }; if (Date.now() - (g.em || Date.now()) > 432e5) S.plano = []; }
  S.tela = 'inicio'; TELAS.inicio(); document.fonts?.ready.then(() => cabe());
};
window.claude?.hot?.snapshot?.(() => ({ S }));
window.claude?.hot?.ready ? window.claude.hot.ready(abre) : abre(window.claude?.hot?.data);
window.__duelo = { get S() { return S; }, get Q() { return Q; }, inicia, vai, cabe, btSom }; // usado pelo ao vivo e nos testes
// Veio pelo link de um desafio (…/jogos/duelo/?d=…): abre direto no ao vivo
const desafio = naFourux && new URLSearchParams(location.search).get('d');
if (desafio) AoVivo.abre(desafio);
}
