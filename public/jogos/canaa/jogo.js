// Conquista de Canaã: a tela do jogo. As regras estão em regras.js; aqui só se mostra, se toca e se anima.
(() => {
  const R = Regras, { T } = R, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms)), calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, naFourux = location.pathname.startsWith('/jogos/'), temVivo = naFourux || !!window.CanaaExemplo;
  const IGREJAS = { leao: { nome: tr('Leão'), o: tr('o Leão'), cor: '#ff7a00', escura: '#a84a00' }, aguia: { nome: tr('Águia'), o: tr('a Águia'), cor: '#1677ff', escura: '#0b469e' }, cordeiro: { nome: tr('Cordeiro'), o: tr('o Cordeiro'), cor: '#ee1c5c', escura: '#98093a' }, peixe: { nome: tr('Peixe'), o: tr('o Peixe'), cor: '#9a3dff', escura: '#5b1aa6' } };
  const IC = {
    volta: '<path d="M15 5l-7 7l7 7"/>', som: '<path d="M4 9.500h3.500l4.500 -4v13l-4.500 -4h-3.500zM15.500 9q1.800 3 0 6M18 6.500q3.500 5.500 0 11"/>', mudo: '<path d="M4 9.500h3.500l4.500 -4v13l-4.500 -4h-3.500zM16 9.500l5 5M21 9.500l-5 5"/>',
    mao: '<path d="M7 12v-5a1.500 1.500 0 0 1 3 0v4M10 10.500v-6a1.500 1.500 0 0 1 3 0v6M13 10.500v-5a1.500 1.500 0 0 1 3 0v6M16 9a1.500 1.500 0 0 1 3 0v5q0 7 -6.500 7q-4 0 -6 -3.500l-2.800 -4.700a1.500 1.500 0 0 1 2.600 -1.500l1.700 2.200"/>',
    muro: '<path d="M3 20v-13h3v3h3v-3h3v3h3v-3h3v3h3v10zM3 15h18M9 10v5M15 10v5M12 15v5M6 15v5M18 15v5" transform="translate(0 -1.500)"/>', fecha: '<path d="M6 6l12 12M18 6l-12 12"/>', lua: '<path d="M19 14.500a8 8 0 1 1 -8.500 -10.500a6.500 6.500 0 0 0 8.500 10.500z"/>', ajuda: '<path d="M8 9a4 4 0 1 1 6 3.500q-2 1.200 -2 3M12 19.500v.01"/>',
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const ESTRELA = 'M0 -5L1.500 -1.700L5 -1.400L2.300 0.900L3.200 4.400L0 2.500L-3.200 4.400L-2.300 0.900L-5 -1.400L-1.500 -1.700z';
  const est = (n) => `<svg class="est" viewBox="${-5.5} -5.500 ${11 * n} 11" style="width:${n}em" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<path d="${ESTRELA}" transform="translate(${i * 11})"/>`).join('')}</svg>`;
  const escudo = (m, cls = '') => `<img class="escudo ${cls}" src="img/${m}.webp" alt="" draggable="false">`;

  /* ─── o que fica guardado neste aparelho ─── */
  const lembra = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('canaa-' + k)); if (v === null) localStorage.removeItem('canaa-' + k); else localStorage.setItem('canaa-' + k, JSON.stringify(v)); } catch {} return null; };
  const eu = Object.assign({ nome: '', m: '', estrelas: {}, honra: 0 }, lembra('eu') || {});
  const salvaEu = () => lembra('eu', eu);

  let J = null;       // a batalha: { nivel, e, m: mascotes, ordens, mao, cartas, carta usada, planos, recados… }
  let sel = null;     // terra escolhida
  let folha = '';     // painel aberto: '', terra, alianca
  let ocupado = false, pular = false, vezPlanos = 0;

  const meuPosto = () => R.posto(eu.honra);
  /** O posto, com a barra até o próximo. */
  const faixaPosto = (honra = eu.honra) => { const p = R.posto(honra), a = R.POSTOS[p], b = R.POSTOS[p + 1]; return `<div class="posto"><img src="img/c-${a.carta}.webp" alt=""><div><b>${trData(a.nome)}</b><i><u style="width:${b ? Math.round((honra - a.honra) / (b.honra - a.honra) * 100) : 100}%"></u></i><small>${b ? tr('Faltam {0} de honra para {1}', b.honra - honra, trData(b.nome)) : tr('O posto mais alto de Canaã')}</small></div></div>`; };
  const btSom = () => `<button class="redondo" data-a="som" aria-label="${tr('Som')}">${ic(Som.on.fx || Som.on.music ? 'som' : 'mudo')}</button>`;
  const B = (nivel) => Niveis[nivel - 1], lib = () => { let n = 1; while (n < 10 && eu.estrelas[n]) n++; return n; };

  /* ─── início e caminho ─── */
  const inicio = () => {
    J = null; window.Vivo?.para(); Som.music(null); const tem = lembra('jogo');
    app.innerHTML = `<section class="tela capa"><div class="topo">${naFourux ? `<a class="redondo" href="/jogos" aria-label="${tr('Voltar aos jogos')}">${ic('volta')}</a>` : ''}<span></span>${btSom()}</div>
      <h1>${tr('Conquista<small>de</small>Canaã')}</h1>
      <div class="fundo">${tem ? `<button class="bt ${temVivo ? 'claro' : ''}" data-a="continua">${tr('Continuar a batalha')}</button>` : ''}${temVivo ? `<button class="bt" data-a="vivo">${tr('Minha igreja, ao vivo')}${naFourux ? '' : `<small>${tr('exemplo')}</small>`}</button>` : ''}<button class="bt ${tem || temVivo ? 'claro' : ''}" data-a="caminho">${temVivo ? tr('Treinar sozinho') : tem ? tr('Escolher batalha') : tr('Jogar')}</button><button class="bt claro" data-a="ajuda">${tr('Como se joga')}</button></div></section>`;
  };
  const quem = () => {
    app.innerHTML = `<section class="tela areia"><div class="topo"><button class="redondo" data-a="inicio" aria-label="${tr('Voltar')}">${ic('volta')}</button><h2>${tr('Sua igreja')}</h2>${btSom()}</div>
      <div class="rola"><label class="campo">${tr('Nome da igreja')}<input id="nome" maxlength="18" autocomplete="off" value="${esc(eu.nome)}" placeholder="${tr('Minha igreja')}"></label>
      <p class="sub">${tr('Escolha o seu escudo')}</p><div class="escudos">${Object.entries(IGREJAS).map(([k, g]) => `<button data-a="escudo" data-m="${k}" aria-pressed="${(eu.m || 'leao') === k}" style="--c:${g.cor}">${escudo(k)}<b>${g.nome}</b></button>`).join('')}</div></div>
      <div class="pe"><button class="bt" data-a="guarda">${tr('Pronto')}</button></div></section>`;
  };
  const caminho = () => {
    if (!eu.m) return quem();
    const ate = lib();
    app.innerHTML = `<section class="tela areia"><div class="topo"><button class="redondo" data-a="inicio" aria-label="${tr('Voltar')}">${ic('volta')}</button><h2>${tr('Batalhas')}</h2>${btSom()}</div>
      <div class="rola"><button class="faixa" data-a="quem" style="--c:${IGREJAS[eu.m].cor}">${escudo(eu.m)}<b>${esc(eu.nome || tr('Minha igreja'))}</b><span>${tr('Trocar')}</span></button>${faixaPosto()}
      <ol class="batalhas">${Niveis.map((b) => { const preso = b.n > ate; return `<li><button data-a="luta" data-n="${b.n}" ${preso ? 'disabled' : ''} class="${preso ? 'presa' : b.n === ate ? 'atual' : ''}"><img src="img/${b.foto}.webp" alt="" loading="lazy"><span><i>${b.n}</i><b>${b.nome}</b><small>${preso ? tr('{0}, vença a anterior', b.forca) : b.forca}</small></span><em>${[1, 2, 3].map((i) => `<svg viewBox="-6 -6 12 12" class="${(eu.estrelas[b.n] || 0) >= i ? 'sim' : ''}"><path d="${ESTRELA}"/></svg>`).join('')}</em></button></li>`; }).join('')}</ol></div></section>`;
    $('.batalhas .atual')?.scrollIntoView({ block: 'center' });
  };

  /* ─── começar e guardar a batalha ─── */
  const comeca = (n) => {
    const b = B(n), outros = Object.keys(IGREJAS).filter((k) => k !== eu.m), seed = (Date.now() % 1e9) | 0, rnd = R.sorteio(seed);
    for (let i = outros.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [outros[i], outros[j]] = [outros[j], outros[i]]; }
    const m = [eu.m, ...outros.slice(0, b.rivais.length)];
    const e = R.nova({ terras: b.terras, casas: b.casas, dias: b.dias, regras: b.regras, seed, lados: m.map(() => ({})) });
    if (b.contra) for (let a = 1; a < m.length; a++) { e.confia[a][0] = 0; for (let c = 1; c < m.length; c++) if (a !== c) e.confia[a][c] = 3; }
    J = { n, e, m, posto: meuPosto(), ordens: [], mao: -1, cartas: [], usada: null, viu: [], planos: null, defesa: 0.5, ganhos: [], minhas: m.map(() => []) };
    manha(true); arena(); primeira(() => novidade(b));
  };
  /** Antes da primeira jogada da vida, o jogo explica como funciona. */
  const primeira = async (depois) => { if (Guia.falta('sozinho')) await Guia.telas('sozinho', tr('Jogar')); Guia.fecha(); depois?.(); Guia.olha(); };
  const guarda = () => J && lembra('jogo', { ...J, planos: null, geo: undefined });
  const continua = () => { J = lembra('jogo'); if (!J) return caminho(); planeja(); arena(); primeira(); };
  /** Começo do dia: carta nova e os rivais decidem (antes de você, sem ver as suas ordens). */
  const manha = () => {
    J.ordens = []; J.usada = null; J.viu = []; J.mao = -1; sel = null; folha = '';
    if (J.e.regras.cartas) { const nomes = R.cartasDo(J.posto); J.m.forEach((_, s) => { const lista = s ? nomes.filter((c) => c !== 'espias') : nomes, mao = s ? J.minhas[s] : J.cartas; if (lista.length && mao.length < 3) mao.push(lista[Math.floor(Math.random() * lista.length)]); }); }
    const b = B(J.n); J.recados = J.m.map((_, s) => (s ? Cpu.maoDe(J.e, s, b.rivais[s - 1].jeito) : null));
    planeja(); guarda();
  };
  const planeja = () => {
    const vez = ++vezPlanos, b = B(J.n); J.planos = [];
    const faz = (s) => { if (!J || vez !== vezPlanos || J.planos[s]) return; const r = J.recados[s]; J.planos[s] = Cpu.decide(J.e, s, { nivel: b.rivais[s - 1].nivel, mao: r.mao, cartas: J.minhas[s], estudo: [J.n >= 7 ? J.defesa : 0.5], cautela: (Cpu.JEITOS[b.rivais[s - 1].jeito] || {}).cautela }); };
    J.pronto = () => { for (let s = 1; s < J.m.length; s++) faz(s); };
    for (let s = 1; s < J.m.length; s++) setTimeout(() => faz(s), 350 * s);
  };

  /* ─── o mapa ─── */
  const nomeDe = (s) => J.nomes?.[s] ?? (s === 0 ? eu.nome || tr('Minha igreja') : IGREJAS[J.m[s]].nome), quemE = (s) => (J.nomes ? J.nomes[s] : IGREJAS[J.m[s]].o), corDe = (s) => IGREJAS[J.m[s]].cor;
  const exercito = () => R.exercito(J.e, 0), livres = () => exercito().total - J.ordens.length, no = (t) => J.ordens.filter((o) => o.t === t);
  const centro = (t) => [T[t].x, T[t].y + 1];
  const origem = (e, s, t) => { const L = R.vizinhas(e, t).filter((v) => e.terras[v].o === s); if (L.length) return L.sort((a, b) => Math.hypot(T[a].x - T[t].x, T[a].y - T[t].y) - Math.hypot(T[b].x - T[t].x, T[b].y - T[t].y))[0]; return R.dasTerras(e, s).sort((a, b) => Math.hypot(T[a].x - T[t].x, T[a].y - T[t].y) - Math.hypot(T[b].x - T[t].x, T[b].y - T[t].y))[0]; };
  const seta = (de, para, cor, i = 0, cls = '') => {
    const [x1, y1] = centro(de), [x2, y2] = centro(para), dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1, k = 0.18 + i * 0.12, a = 10 / d, b = 15 / d;
    const p1 = [x1 + dx * a, y1 + dy * a], p2 = [x2 - dx * b, y2 - dy * b], q = [(x1 + x2) / 2 - dy * k, (y1 + y2) / 2 + dx * k], g = Math.atan2(p2[1] - q[1], p2[0] - q[0]) * 57.3;
    const c = `M${p1.map((v) => v.toFixed(1))}Q${q.map((v) => v.toFixed(1))} ${p2.map((v) => v.toFixed(1))}`;
    return `<g class="seta ${cls}"><path d="${c}" stroke="#1c0f05" stroke-width="8.500"/><path d="${c}" stroke="${cor}" stroke-width="5.500" class="corpo"/><path d="M-6 -7L7 0L-6 7L-3 0z" transform="translate(${p2.map((v) => v.toFixed(1))}) rotate(${g.toFixed(0)})" fill="${cor}" stroke="#1c0f05" stroke-width="1.500"/></g>`;
  };
  const placa = (t, L, e) => { // muralha e estrelas da terra
    const v = R.estrelas(e, t), extra = v > T[t].v, txt = L.casa ? '' : String(L.m), w = L.casa ? 0 : 17 + txt.length * 6.5;
    return `<g class="placa" transform="translate(${T[t].x} ${T[t].y + 19})"><text class="nome" y="0">${trData(T[t].n)}</text>
      ${L.casa ? '' : `<g transform="translate(0 9.500)"><rect x="${-w / 2}" y="-6.500" width="${w}" height="13" rx="4" class="${L.m < T[t].w ? 'rachada' : ''}"/><path d="M${-w / 2 + 4} 3.500v-7h2v1.800h2v-1.800h2v1.800h2v-1.800h2v7z" fill="#ffdf9e"/><text x="${w / 2 - 4}" y="4" text-anchor="end">${txt}</text></g>
      <g transform="translate(${-(v - 1) * 4.5} 22)" class="valor ${extra ? 'extra' : ''}">${Array.from({ length: v }, (_, i) => `<path d="${ESTRELA}" transform="translate(${i * 9}) scale(.86)"/>`).join('')}</g>`}</g>`;
  };
  const camadas = (e) => {
    const s = [];
    for (const t of Object.keys(T)) {
      const L = e.terras[t]; if (!L) { s.push(`<path class="fora" d="${T[t].d}"/>`); continue; }
      s.push(`<path class="terra ${L.o < 0 ? '' : 'dona'} ${L.o !== 0 && R.podeIr(e, 0, t) ? 'perto' : ''}" data-t="${t}" d="${T[t].d}" style="${L.o < 0 ? '' : `--c:${corDe(L.o)}`}"/>`);
    }
    return s.join('');
  };
  const marcas = (e) => Object.keys(e.terras).map((t) => { const L = e.terras[t]; return (L.o >= 0 ? `<image class="brasao" href="img/${J.m[L.o]}.webp" x="${T[t].x + (L.casa ? -15 : -24)}" y="${T[t].y - (L.casa ? 18 : 20)}" width="${L.casa ? 30 : 19}" height="${L.casa ? 30 : 19}"/>` : '') + placa(t, L, e); }).join('');
  const minhasOrdens = () => {
    const por = {}; for (const o of J.ordens) (por[o.t] ||= []).push(o);
    return Object.entries(por).map(([t, l]) => {
      const L = J.e.terras[t], def = L.o === 0, [x, y] = centro(t);
      return (def ? `<circle class="guarda" cx="${x}" cy="${y}" r="17" stroke="${corDe(0)}"/>` : seta(origem(J.e, 0, t), t, corDe(0))) + `<g class="ficha" transform="translate(${x + 17} ${y - 15})"><circle r="9.500" fill="${corDe(0)}"/><text y="4.500">${forca(t)}</text></g>`;
    }).join('') + J.viu.map((v) => {
      const L = J.e.terras[v.t], a = v.s === L.o;
      return a ? `<circle class="guarda visto" cx="${centro(v.t)[0]}" cy="${centro(v.t)[1]}" r="20" stroke="${corDe(v.s)}"/>` : seta(origem(J.e, v.s, v.t), v.t, corDe(v.s), v.i, 'visto');
    }).join('');
  };
  /** Força que as minhas companhias fazem nesta terra, com carta e notícia do dia. */
  const forca = (t) => {
    const L = J.e.terras[t], def = L.o === 0, k = def ? (J.e.noticia.tipo === 'granizo' ? 2 : 1) : 1;
    return Math.round(no(t).reduce((n, o) => n + o.f * k * (def ? (o.c === 'cordao' ? 2 : 1) : (R.alcance(J.e, 0, t, o.c === 'marcha') || 1) * (o.c === 'trombetas' && L.m >= 15 ? 2 : 1)), 0)) + J.e.sol.filter((o) => o.s === 0 && o.t === t).reduce((n, o) => n + o.f, 0);
  };

  const enquadra = () => {
    const svg = $('#mapa'); if (!svg || !J) return;
    const r = svg.getBoundingClientRect(), xs = [], ys = [];
    for (const t of Object.keys(J.e.terras)) for (const p of T[t].d.matchAll(/([\d.-]+) ([\d.-]+)/g)) { xs.push(+p[1]); ys.push(+p[2]); }
    const topo = 74, pe = folha ? Math.min(300, $('.painel')?.offsetHeight || 108) : 108, W = r.width;
    let [x0, x1, y0, y1] = [Math.min(...xs) - 4, Math.max(...xs) + 4, Math.min(...ys) - 6, Math.max(...ys) + 6];
    let z = Math.min(W / (x1 - x0), (r.height - topo - 108) / (y1 - y0), 2.2); z = Math.max(z, W / 470, (r.height - 104) / 650);
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, vw = W / z, vh = r.height / z, vx = cx - vw / 2, vy = cy - (topo + (r.height - topo - 108) / 2) / z;
    vy = Math.max(-54, Math.min(598 - (r.height - 104) / z, vy));
    if (folha === 'terra' && sel) { const ty = (T[sel].y + 34 - vy) * z, max = r.height - pe - 6; if (ty > max) vy += (ty - max) / z; }
    vx = Math.max(-59, Math.min(420 - vw, vx));
    const vb = [vx, vy, vw, vh].map((v) => v.toFixed(1)).join(' '); $$('.camada').forEach((c) => c.setAttribute('viewBox', vb)); J.geo = { vx, vy, z };
  };

  const arena = () => {
    Som.music('dia');
    app.innerHTML = `<section class="tela arena"><svg id="chao" class="camada" aria-hidden="true"><rect x="-900" y="-900" width="1200" height="2400" fill="#0c5c97"/><rect x="250" y="-900" width="1200" height="2400" fill="#a3764c"/><image href="img/mapa.webp" x="-60" y="-60" width="480" height="660"/></svg>
      <svg id="mapa" class="camada" role="group" aria-label="${tr('Mapa de Canaã')}"><g id="terras"></g><g id="escuro"><rect x="-900" y="-900" width="2400" height="2400"/></g><g id="luz"></g><g id="marcas"></g></svg>
      <svg id="cima" class="camada" aria-hidden="true"><g id="ordens"></g><g id="lutas"></g></svg>
      <button class="redondo hud-ajuda" data-a="ajuda" aria-label="${tr('Ajuda')}">${ic('ajuda')}</button><header class="hud"><button class="redondo" data-a="sair" aria-label="${tr('Sair da batalha')}">${ic('volta')}</button><div class="placar"></div>${btSom()}</header>
      <div class="dia"></div><div class="painel"></div></section>`;
    pinta();
  };
  const pinta = () => {
    const e = J.e; $('#terras').innerHTML = camadas(e); $('#marcas').innerHTML = marcas(e); $('#ordens').innerHTML = minhasOrdens();
    if (sel) $(`.terra[data-t=${sel}]`)?.classList.add('sel');
    pintaPlacar(e); pintaPainel(); enquadra(); Guia.olha();
  };
  const pintaPlacar = (e, ganho) => {
    const max = Math.max(...e.lados.map((l) => l.pts));
    $('.placar').innerHTML = e.lados.map((l, s) => `<div class="${s ? '' : 'eu'} ${max && l.pts === max ? 'lider' : ''}" style="--c:${corDe(s)}">${escudo(J.m[s])}<b>${l.pts}</b>${ganho ? `<i>+${ganho[s]}</i>` : ''}</div>`).join('');
    const f = R.finais(e), n = e.noticia, d = Math.min(e.dia, e.dias);
    $('.dia').innerHTML = `<b>${tr('Noite {0} de {1}', d, e.dias)}</b>${f ? `<em>${tr('Vale o dobro')}</em>` : ''}${n.tipo !== 'calma' ? `<button data-a="noticia">${noticiaTxt(n)}</button>` : ''}`;
  };

  /** A notícia pelo nome: "Colheita em Gaza". miudo: no meio de uma frase (em inglês, nomes próprios ficam com maiúscula). */
  const noticiaTxt = (n, miudo) => { const nome = trData(R.NOTICIAS[n.tipo].nome), x = miudo && IDIOMA !== 'en' ? nome.toLowerCase() : nome; return n.terra ? tr('{0} em {1}', x, trData(T[n.terra].n)) : x; };
  /* ─── o painel de baixo ─── */
  const comps = (cheias, total) => `<div class="comps" aria-label="${plural(cheias, tr('companhia livre'), tr('companhias livres'))}">${Array.from({ length: total }, (_, i) => `<img src="img/${J.m[0]}.webp" alt="" class="${i < cheias ? '' : 'gasta'}">`).join('')}</div>`;
  const pintaPainel = () => {
    const p = $('.painel'); p.className = `painel ${folha && 'f-' + folha}`; p.style.setProperty('--c', corDe(0));
    if (J.vivo) p.innerHTML = Vivo.painel(folha, sel); else if (folha === 'terra') p.innerHTML = folhaTerra(); else if (folha === 'alianca') p.innerHTML = folhaAlianca(); else p.innerHTML = folhaDia();
  };
  const dica = () => {
    const e = J.e, b = B(J.n), d = b.dicas[e.dia - 1], ex = exercito();
    if (!livres()) return tr('Tudo pronto. Quando quiser, faça anoitecer.');
    if (d && !J.ordens.length) return d;
    if (e.amanha.tipo !== 'calma' && !J.ordens.length) return tr('Amanhã: {0}.', noticiaTxt(e.amanha, true));
    if (ex.mais.includes('davi') && !J.ordens.length) return tr('Você está em último: a força de Davi trouxe uma companhia a mais.');
    return J.ordens.length ? (livres() === 1 ? tr('Falta 1 companhia para mandar.') : tr('Faltam {0} companhias para mandar.', livres())) : tr('Toque numa terra para mandar companhias.');
  };
  const folhaDia = () => `<p class="dica">${dica()}</p><div class="linha">${comps(livres(), exercito().total)}${J.e.regras.alianca ? `<button class="bt mini claro ${J.mao > 0 ? 'dada' : ''}" data-a="alianca">${ic('mao')}<span>${tr('Aliança')}</span>${J.mao < 0 && J.recados.some((r) => r?.diz === 0) ? '<i></i>' : ''}</button>` : ''}<button class="bt mini noite" data-a="noite">${ic('lua')}<span>${tr('Anoitecer')}</span></button></div>`;

  const contaDe = (t) => {
    const e = J.e, L = e.terras[t], f = forca(t);
    if (L.casa) return L.o === 0 ? tr('Seu acampamento. Ninguém pode tomar.') : J.nomes ? tr('Acampamento de {0}. Ninguém pode tomar.', nomeDe(L.o)) : J.m[L.o] === 'aguia' ? tr('Acampamento da {0}. Ninguém pode tomar.', nomeDe(L.o)) : tr('Acampamento do {0}. Ninguém pode tomar.', nomeDe(L.o));
    if (L.o === 0) return f ? tr('Sua defesa hoje é {0}. Para tomar, precisam passar disso.', L.m + f) : tr('Só a muralha de {0} protege esta terra hoje.', L.m);
    if (!R.podeIr(e, 0, t)) return J.cartas.includes('marcha') && !J.usada && R.podeIr(e, 0, t, 'marcha') ? tr('Longe demais. Só com a Marcha da noite.') : tr('Longe demais. Conquiste uma terra vizinha primeiro.');
    const falta = L.m - f, k = R.alcance(e, 0, t) * (J.cada || R.COMPANHIA), dono = L.o > 0;
    if (falta >= 0) { const c = Math.floor(falta / k) + 1; const quantos = J.vivo ? plural(c, tr('jovem'), tr('jovens')) : plural(c, tr('companhia'), tr('companhias'));
      if (f) return c === 1 ? tr('{0} de força contra {1}. Falta {2} para passar.', f, L.m, quantos) : tr('{0} de força contra {1}. Faltam {2} para passar.', f, L.m, quantos);
      const passam = J.vivo ? plural(c, tr('jovem passa'), tr('jovens passam')) : plural(c, tr('companhia passa'), tr('companhias passam'));
      return dono ? tr('A muralha é {0}. {1}, se {2} não defender.', L.m, passam, quemE(L.o)) : tr('A muralha é {0}. {1}.', L.m, passam); }
    return dono ? tr('{0} contra {1}: passa, se {2} defender com menos de {3}.', f, L.m, quemE(L.o), f - L.m) : tr('{0} contra {1}: passa, se nenhum rival mandar mais.', f, L.m);
  };
  const folhaTerra = () => {
    const t = sel, L = J.e.terras[t], n = no(t).length, pode = R.podeIr(J.e, 0, t), v = R.estrelas(J.e, t);
    const cartas = J.e.regras.cartas && !L.casa ? `<div class="cartas">${J.cartas.map((c, i) => { const uso = J.usada?.i === i, vale = valeCarta(c, t); return `<button data-a="carta" data-i="${i}" aria-pressed="${uso}" class="${vale || uso ? '' : 'nao'}"><img src="img/c-${c}.webp" alt=""><b>${trData(R.CARTAS[c].nome)}</b></button>`; }).join('')}</div>` : '';
    return `<div class="foto"><img src="img/${t}.webp" alt=""><button class="redondo" data-a="solta" aria-label="${tr('Fechar')}">${ic('fecha')}</button><h3>${trData(T[t].n)}${L.casa ? '' : est(v)}</h3><span style="--c:${L.o < 0 ? '#6b4a2a' : corDe(L.o)}">${L.o < 0 ? tr('Sem dono') : L.o === 0 ? tr('Sua') : esc(nomeDe(L.o))}</span></div>
      <p class="conta">${J.explica || contaDe(t)}</p>${cartas}
      <div class="linha">${L.casa || !pode ? '' : `<div class="passo"><button data-a="menos" aria-label="${tr('Tirar uma companhia')}" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button data-a="mais" aria-label="${L.o === 0 ? tr('Defender com mais uma companhia') : tr('Atacar com mais uma companhia')}" ${livres() ? '' : 'disabled'}>+</button></div>`}${comps(livres(), exercito().total)}<button class="bt mini" data-a="solta">${tr('Pronto')}</button></div>`;
  };
  const coracoes = (n) => (n < 0 ? `<em class="mal">${tr('Está com raiva de você')}</em>` : `<em>${tr('Confiança {0} de 3', n)}</em>`);
  const recado = (s) => {
    const r = J.recados[s], alvo = r.diz; if (alvo < 0) return tr('Hoje vou sozinho.');
    if (alvo > 0) return tr('Hoje estou com {0}.', IGREJAS[J.m[alvo]].o);
    const p = !r.mente && (J.planos?.[s] || []).find((o) => J.e.terras[o.t].o !== s && R.podeIr(J.e, 0, o.t) && J.e.terras[o.t].o !== 0);
    return p ? tr('Estou com você. Vou atacar {0}, vem junto?', trData(T[p.t].n)) : tr('Hoje estou com você. Pode confiar.');
  };
  const folhaAlianca = () => `<div class="cab"><h3>${tr('Estender a mão')}</h3><button class="redondo" data-a="solta" aria-label="${tr('Fechar')}">${ic('fecha')}</button></div><p class="conta">${tr('Só vale se a outra igreja também estender a mão para você nesta noite.')}</p>
    <div class="rivais">${J.m.map((m, s) => (s ? `<button data-a="mao" data-s="${s}" aria-pressed="${J.mao === s}" style="--c:${corDe(s)}">${escudo(m)}<span><b>${nomeDe(s)}</b>“${recado(s)}”${coracoes(J.e.confia[s][0])}</span></button>` : '')).join('')}</div>
    <div class="linha"><button class="bt mini" data-a="solta">${J.mao > 0 ? tr('Mão estendida para {0}', IGREJAS[J.m[J.mao]].o) : tr('Hoje vou sozinho')}</button></div>`;

  /* ─── cartas ─── */
  const valeCarta = (c, t) => {
    if (J.usada) return false; const e = J.e, L = e.terras[t]; if (L.casa) return false;
    if (c === 'espias') return true;
    if (c === 'marcha') return L.o !== 0 && !R.podeIr(e, 0, t) && R.podeIr(e, 0, t, 'marcha') && livres() > 0;
    if (!no(t).length && !livres()) return false;
    if (!R.podeIr(e, 0, t)) return false;
    if (c === 'cordao') return L.o === 0;
    if (c === 'trombetas') return L.o !== 0 && L.m >= 15;
    if (c === 'emboscada') return L.o > 0;
    return true;
  };
  const usaCarta = (i) => {
    const c = J.cartas[i];
    if (J.usada?.i === i && c !== 'espias') { // devolver a carta
      const o = J.ordens.find((x) => x.c); if (o) { if (c === 'marcha') J.ordens.splice(J.ordens.indexOf(o), 1); else o.c = null; }
      J.usada = null; J.explica = ''; Som.play('volta'); return pinta();
    }
    if (!valeCarta(c, sel)) { J.explica = J.usada ? tr('Só uma carta por noite.') : `<b>${trData(R.CARTAS[c].nome)}.</b> ${trData(R.CARTAS[c].texto)}`; Som.play('toque'); return pintaPainel(); }
    J.usada = { i, c }; J.explica = `<b>${trData(R.CARTAS[c].nome)}!</b> ${trData(R.CARTAS[c].texto)}`; Som.play('carta');
    if (c === 'espias') {
      J.pronto(); const area = [sel, ...R.vizinhas(J.e, sel)], vistos = {};
      J.viu = J.planos.flatMap((p, s) => (p ? p.filter((o) => area.includes(o.t)).filter((o) => { const k = s + o.t; if (vistos[k]) { vistos[k]++; return false; } vistos[k] = 1; return true; }).map((o) => ({ s, t: o.t, i: s })) : []));
      J.explica = J.viu.length ? tr('<b>Os espias voltaram.</b> As setas mostram o que os rivais vão fazer por aqui hoje.') : tr('<b>Os espias voltaram.</b> Nenhum rival vai agir por aqui hoje.');
    } else {
      let o = no(sel).find((x) => !x.c); if (!o || c === 'marcha') { o = { s: 0, t: sel, f: R.COMPANHIA, c: null }; J.ordens.push(o); } o.c = c;
    }
    guarda(); pinta();
  };

  /* ─── a noite ─── */
  const espera = async (ms) => { for (let t = 0; t < ms && !pular; t += 30) { await pausa(30); while (Guia.on) await pausa(60); } };
  const numero = (x, y, v, cor, cls = '') => `<g class="num ${cls}" transform="translate(${x} ${y})"><g><rect x="-13" y="-10" width="26" height="20" rx="6" fill="${cor}"/><text y="6">${v}</text></g></g>`;
  const anoitece = async () => {
    if (ocupado) return; ocupado = true; pular = false; sel = null; folha = ''; J.explica = '';
    J.pronto(); const e0 = J.e, planos = J.planos, ordens = [...J.ordens, ...planos.flatMap((p) => p || [])], maos = J.m.map((_, s) => (s ? J.recados[s].mao : J.mao));
    const r = R.noite(e0, ordens, maos);
    await passa(e0, ordens, maos, r, planos);
  };
  /** Mostra uma noite: o mapa de antes, as batalhas uma a uma e o que mudou. */
  const passa = async (e0, ordens, maos, r, planos) => {
    ocupado = true;
    const ds = J.ordens.filter((o) => e0.terras[o.t].o === 0).length; J.defesa = J.defesa * 0.7 + 0.3 * Math.min(1, ds / 2);
    J.ordens = []; J.viu = []; pinta(); $('.arena').classList.add('noite'); Som.music('noite'); Som.play('noite');
    const painel = $('.painel'); painel.className = 'painel contando'; const diz = (h) => { painel.innerHTML = `<p class="narra">${h}</p><button class="pula" data-a="pula">${tr('Pular')}</button>`; };
    diz(tr('Anoiteceu em Canaã…')); await pausa(700); Guia.olha('noite'); await espera(400);
    // Alianças primeiro
    for (const [a, b] of r.alianca) { Som.play('alianca'); diz(tr('<b>{0}</b> e <b>{1}</b> deram as mãos.', esc(nomeDe(a)), esc(nomeDe(b)))); await espera(1300); }
    if (J.mao > 0 && maos[J.mao] !== 0 && !J.vivo) { const mentiu = J.recados[J.mao].diz === 0; Som.play(mentiu ? 'traicao' : 'volta'); diz(mentiu ? tr('<b>Traição!</b> {0} prometeu e não estendeu a mão.', esc(nomeDe(J.mao))) : tr('{0} não estendeu a mão para você.', esc(nomeDe(J.mao)))); await espera(1500); }
    // As batalhas: primeiro as dos outros, depois as suas
    const minha = (b) => b.forca[0] > 0 || b.dono === 0 || b.novo === 0, lista = [...r.batalhas.filter((b) => b.grupos.length || b.volta.length || minha(b))].sort((a, b) => minha(a) - minha(b) || T[a.t].v - T[b.t].v);
    for (const b of lista) {
      const eh = minha(b), [x, y] = centro(b.t), quemMais = b.grupos[0], calor = eh ? 1 : 0.55;
      if (!b.grupos.length && b.dono === 0 && !b.volta.length) continue; // guardou à toa: fica no resumo
      $('#luz').innerHTML = `<path d="${T[b.t].d}" class="foco"/>`;
      const setas = b.forca.map((f, s) => (f && s !== b.dono ? seta(origem(e0, s, b.t), b.t, corDe(s), s, 'corre') : '')).join('');
      $('#lutas').innerHTML = setas; Som.play('marcha'); const nome = `<b>${trData(T[b.t].n)}</b>`;
      diz(b.grupos.length ? `${nome}: ${b.grupos.map((g) => g.quem.map((s) => `<i style="--c:${corDe(s)}">${esc(nomeDe(s))}</i>`).join(tr(' e '))).join(tr(' contra '))}${b.dono >= 0 ? `${tr(' contra ')}<i style="--c:${corDe(b.dono)}">${esc(nomeDe(b.dono))}</i>` : ''}` : tr('{0}: aliados se encontraram e voltaram.', nome));
      await espera(620 * calor);
      const disp = b.grupos.map((g) => [Math.round(g.forca), corDe(g.quem[0])]); if (b.defesa || !disp.length) disp.push([Math.round(b.defesa), b.dono < 0 ? '#6b4a2a' : corDe(b.dono), 'muro']);
      if (eh && b.grupos.length && !pular) { // suspense: só a sua força aparece; a dos outros vira depois do tambor
        const fila = [...b.grupos.map((g) => [g.quem.includes(0), g.forca, corDe(g.quem[0])]), ...(b.defesa || !b.grupos.length ? [[b.dono <= 0, b.defesa, b.dono < 0 ? '#6b4a2a' : corDe(b.dono), 'muro']] : [])];
        if (fila.some((f) => !f[0])) { $('#lutas').innerHTML = setas + fila.map(([meu, v, c, k], i) => numero(x + (i - (fila.length - 1) / 2) * 30, y - 4, meu ? Math.round(v) : '?', c, `${k || ''} ${meu ? '' : 'oculto'}`)).join(''); Som.play('suspense'); await espera(1050); }
      }
      $('#lutas').innerHTML = setas + disp.map(([v, c, k], i) => numero(x + (i - (disp.length - 1) / 2) * 30, y - 4, v, c, k)).join('');
      Som.play('choque'); await espera(780 * calor);
      const tomou = b.novo !== b.dono, rachou = !tomou && b.muroDepois < b.muro;
      if (tomou) {
        $(`.terra[data-t=${b.t}]`).classList.add('dona'); $(`.terra[data-t=${b.t}]`).style.setProperty('--c', corDe(b.novo)); $('#lutas').innerHTML = `<circle class="onda" cx="${x}" cy="${y}" r="10" stroke="${corDe(b.novo)}"/><image class="toma" href="img/${J.m[b.novo]}.webp" x="${x - 17}" y="${y - 17}" width="34" height="34"/>`;
        Som.play(b.novo === 0 ? 'conquista' : b.dono === 0 ? 'perdeu' : 'muralha'); if (b.muro >= 15) Som.play('muralha');
        diz(b.novo === 0 ? tr('{0} agora é {1}!', nome, `<i style="--c:${corDe(0)}">${tr('sua')}</i>`) : b.dono === 0 ? tr('Você perdeu {0} para {1}.', nome, `<i style="--c:${corDe(b.novo)}">${esc(nomeDe(b.novo))}</i>`) : tr('{0} tomou {1}.', `<i style="--c:${corDe(b.novo)}">${esc(nomeDe(b.novo))}</i>`, nome));
        if (b.grupos[0].quem.length > 1 && b.grupos[0].quem.includes(0) && b.novo !== 0) diz(tr('{0} caiu, mas ficou com {1}, que mandou mais.', nome, `<i style="--c:${corDe(b.novo)}">${esc(nomeDe(b.novo))}</i>`));
      } else {
        $('#lutas').innerHTML = `<circle class="onda" cx="${x}" cy="${y}" r="10" stroke="${b.dono < 0 ? '#ffdf9e' : corDe(b.dono)}"/>`;
        const empate = b.grupos[1] && Math.abs(b.grupos[0].forca - b.grupos[1].forca) < 0.01 && b.grupos[0].forca > b.defesa;
        if (quemMais) { Som.play(b.dono === 0 ? 'segurou' : 'muralha'); diz(empate ? tr('Empate em {0}: ninguém levou.', nome) : b.dono === 0 ? tr('Você segurou {0}!', nome) : rachou ? tr('{0} aguentou. A muralha rachou para {1}.', nome, b.muroDepois) : tr('{0} aguentou.', nome)); }
      }
      await espera(1000 * calor); $('#lutas').innerHTML = '';
    }
    $('#luz').innerHTML = '';
    // Amanhece
    if (J.vivo) { $('.arena').classList.remove('noite'); Som.play('dia'); Som.music('dia'); J.e = r.e; $('#terras').innerHTML = camadas(J.e); $('#marcas').innerHTML = marcas(J.e); pintaPlacar(J.e, r.ganho); $('.placar').classList.add('ganhou'); r.ganho.forEach((g, i) => g && Som.play('estrela', 0.12 * i)); await espera(900); ocupado = false; return; }
    J.e = r.e; J.ganhos.push(r.ganho); if (J.usada) J.cartas.splice(J.usada.i, 1);
    planos.forEach((p, s) => p?.forEach((o) => { if (o.c) { const i = J.minhas[s].indexOf(o.c); if (i >= 0) J.minhas[s].splice(i, 1); } }));
    $('.arena').classList.remove('noite'); Som.play('dia');
    if (r.acabou) { lembra('jogo', null); $('#terras').innerHTML = camadas(J.e); $('#marcas').innerHTML = marcas(J.e); pintaPlacar(J.e, r.ganho); diz(tr('A última noite passou…')); await pausa(1300); ocupado = false; return fim(); }
    manha(); Som.music('dia'); pinta(); pintaPlacar(J.e, r.ganho); $('.placar').classList.add('ganhou'); r.ganho.forEach((g, i) => g && Som.play('estrela', 0.12 * i));
    resumo(e0, r, ordens); ocupado = false;
  };
  /** Uma frase que ajuda a pensar na próxima noite. */
  const licao = (e0, r) => {
    const b = r.batalhas, quase = b.find((x) => x.novo !== 0 && x.dono !== 0 && x.forca[0] && x.defesa - x.forca[0] >= 0 && x.defesa - x.forca[0] < 10 && (!x.grupos[1] || x.grupos[0].quem.includes(0)));
    const perdeu = b.filter((x) => x.dono === 0 && x.novo !== 0), toa = b.find((x) => x.dono === 0 && x.forca[0] && !x.grupos.length), disputa = b.find((x) => x.forca[0] && x.dono !== 0 && x.novo > 0);
    if (disputa) return tr('{0} mandou {1} para {2} e você, {3}.', nomeDe(disputa.novo), Math.round(disputa.forca[disputa.novo]), trData(T[disputa.t].n), Math.round(disputa.forca[0]));
    if (quase) return J.vivo ? tr('Por pouco: mais um jovem e {0} era sua.', trData(T[quase.t].n)) : tr('Por pouco: mais uma companhia e {0} era sua.', trData(T[quase.t].n));
    if (perdeu.length) return tr('{0} estava com {1} de defesa e levou {2}.', trData(T[perdeu[0].t].n), Math.round(perdeu[0].defesa), Math.round(perdeu[0].grupos[0].forca));
    if (toa) return tr('Ninguém atacou {0}. Essa guarda poderia ter atacado.', trData(T[toa.t].n));
    return '';
  };
  const resumo = (e0, r, ordens) => {
    const ganhei = r.batalhas.filter((b) => b.novo === 0 && b.dono !== 0).map((b) => trData(T[b.t].n)), perdi = r.batalhas.filter((b) => b.dono === 0 && b.novo !== 0).map((b) => trData(T[b.t].n)), pos = R.placar(J.e).findIndex((p) => p.s === 0) + 1, l = licao(e0, r), am = J.e.noticia;
    void ordens;
    $('.arena').insertAdjacentHTML('beforeend', `<div class="veu leve" data-a="fecha"><div class="aviso manha"><h2>+${r.ganho[0]} ${est(1)}</h2><p class="pos">${tr('Você está em <b>{0} lugar</b>', lugar(pos))}</p>
      ${ganhei.length ? `<p class="bom">${tr('Conquistou {0}', lista(ganhei))}</p>` : ''}${perdi.length ? `<p class="ruim">${tr('Perdeu {0}', lista(perdi))}</p>` : ''}${l ? `<p>${l}</p>` : ''}
      ${am.tipo !== 'calma' ? `<p class="nova">${tr('<b>Hoje: {0}.</b> {1}', noticiaTxt(am, true), trData(R.NOTICIAS[am.tipo].texto))}</p>` : ''}<button class="bt" data-a="fecha">${tr('Noite {0}', J.e.dia)}</button></div></div>`);
  };
  const lista = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + tr(' e ') + l.at(-1));
  const lugar = (n) => (IDIOMA === 'en' ? `${n}${['th', 'st', 'nd', 'rd'][n] || 'th'}` : `${n}º`); // 1º, 2º… ou 1st, 2nd…

  const novidade = (b) => {
    $('.arena').insertAdjacentHTML('beforeend', `<div class="veu" data-a="fecha"><div class="aviso abre"><div class="foto"><img src="img/${b.foto}.webp" alt=""><h2><small>${tr('Batalha {0}, {1}', b.n, b.forca.toLowerCase())}</small>${b.nome}</h2></div><h3>${b.novo[0]}</h3><p>${b.novo[1]}</p>
      <div class="contra">${J.m.map((m, s) => `<div style="--c:${corDe(s)}">${escudo(m)}<b>${esc(nomeDe(s))}</b></div>`).join('')}</div><button class="bt" data-a="fecha">${tr('Começar')}</button></div></div>`);
  };
  const fim = () => {
    const p = R.placar(J.e), pos = p.findIndex((x) => x.s === 0), venceu = pos === 0 && p[0].pts > (p[1]?.pts ?? -1), dif = J.e.lados[0].pts - Math.max(...J.e.lados.slice(1).map((l) => l.pts)), n = J.n;
    const ganhas = venceu ? (dif >= J.e.lados[0].pts * 0.25 ? 3 : dif >= J.e.lados[0].pts * 0.1 ? 2 : 1) : 0, antes = eu.estrelas[n] || 0;
    const honra = ganhas && !antes ? 15 : 5, eraPosto = meuPosto(); eu.honra += honra; if (ganhas > antes) eu.estrelas[n] = ganhas; salvaEu();
    Som.music(null); Som.play(venceu ? 'vitoria' : 'derrota'); const max = p[0].pts || 1;
    app.innerHTML = `<section class="tela fim ${venceu ? 'venceu' : ''}"><div class="rola"><h1>${venceu ? tr('Vitória!') : pos === 0 ? tr('Empate') : tr('{0} lugar', lugar(pos + 1))}</h1>
      <div class="medalhas">${[1, 2, 3].map((i) => `<svg viewBox="-6 -6 12 12" class="${ganhas >= i ? 'sim' : ''}" style="--i:${i}"><path d="${ESTRELA}"/></svg>`).join('')}</div>
      <p>${venceu ? (n === 10 ? tr('Você venceu Hazor, a batalha mais difícil. Canaã é sua.') : tr('{0} é sua, e {1} está aberta.', B(n).nome, B(n + 1).nome)) : pos === 0 ? tr('Terminou empatado. Uma estrela a mais e a batalha era sua.') : tr('Faltaram {0}. O mapa é o mesmo, mas os rivais mudam de plano.', plural(-dif, tr('estrela'), tr('estrelas')))}</p>
      <div class="barras">${p.map((x) => `<div style="--c:${corDe(x.s)}">${escudo(J.m[x.s])}<span><b>${esc(nomeDe(x.s))}</b><i style="width:${Math.max(6, x.pts / max * 100)}%"></i></span><em>${x.pts}</em></div>`).join('')}</div>${faixaPosto(eu.honra - honra)}<p class="honra">${tr('+{0} de honra', honra)}</p></div>
      <div class="pe">${venceu && n < 10 ? `<button class="bt" data-a="luta" data-n="${n + 1}">${tr('Próxima batalha')}</button>` : ''}<button class="bt ${venceu && n < 10 ? 'claro' : ''}" data-a="luta" data-n="${n}">${tr('Jogar de novo')}</button><button class="bt claro" data-a="caminho">${tr('Batalhas')}</button></div></section>`;
    if (venceu && !calmo) $('.fim').insertAdjacentHTML('afterbegin', `<div class="festa">${Array.from({ length: 60 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${['#ff7a00', '#1677ff', '#ee1c5c', '#9a3dff', '#ffc400'][i % 5]};animation-delay:${(Math.random() * 1.6).toFixed(2)}s"></i>`).join('')}</div>`);
    J = null;
    setTimeout(() => { const f = $('.fim .posto'); if (f) { f.outerHTML = faixaPosto(); $('.fim .honra').classList.add('soma'); } if (f && meuPosto() > eraPosto) promove(); else setTimeout(() => Guia.olha('fim'), 1100); }, 1500);
  };
  const promove = (honra = eu.honra) => {
    const p = R.POSTOS[R.posto(honra)], c = R.CARTAS[p.carta]; Som.play('conquista'); Som.play('alianca', 0.7);
    app.insertAdjacentHTML('beforeend', `<div class="veu" data-a="fecha"><div class="aviso subiu" role="dialog" aria-label="${tr('Você subiu de posto')}"><p>${tr('Você subiu de posto')}</p><h2>${trData(p.nome)}</h2><img src="img/c-${p.carta}.webp" alt=""><h3>${tr('Nova carta: {0}', trData(c.nome))}</h3><p>${trData(c.texto)}</p><button class="bt" data-a="fecha">${tr('Continuar')}</button></div></div>`);
  };

  /* ─── toques ─── */
  const abre = (t) => { sel = t; folha = 'terra'; J.explica = ''; Som.play('terra'); pinta(); };
  const A = {
    inicio, caminho: () => { J = null; Vivo?.para(); Som.music(null); caminho(); }, quem, continua,
    fecha: (b, ev) => { if (ev.target.closest('.aviso') && !ev.target.closest('.bt')) return; $('.veu')?.remove(); $('.placar')?.classList.remove('ganhou'); if (J && $('.placar')) pintaPlacar(J.e); Guia.olha($('.fim') ? 'fim' : ''); },
    som: (b) => { b.innerHTML = ic(Som.toggle() ? 'som' : 'mudo'); },
    escudo: (b) => { eu.nome = $('#nome').value.trim(); eu.m = b.dataset.m; $$('.escudos button').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
    guarda: () => { eu.nome = $('#nome').value.trim(); eu.m ||= 'leao'; salvaEu(); caminho(); },
    luta: (b) => comeca(+b.dataset.n),
    sair: () => { if (J?.vivo) return Vivo.sai(); if (ocupado) return; guarda(); inicio(); },
    solta: () => { sel = null; folha = ''; J.explica = ''; pinta(); }, vivo: () => { J = null; Vivo.abre(); },
    mais: () => { if (!livres()) return Som.play('nega'); J.ordens.push({ s: 0, t: sel, f: R.COMPANHIA, c: null }); J.explica = ''; Som.play('companhia'); guarda(); pinta(); },
    menos: () => { const i = J.ordens.findLastIndex((o) => o.t === sel && !o.c), j = i >= 0 ? i : J.ordens.findLastIndex((o) => o.t === sel); if (j < 0) return; if (J.ordens[j].c) J.usada = null; J.ordens.splice(j, 1); J.explica = ''; Som.play('volta'); guarda(); pinta(); },
    carta: (b) => usaCarta(+b.dataset.i),
    alianca: () => { J.pronto(); sel = null; folha = 'alianca'; Som.play('toque'); pinta(); },
    mao: (b) => { const s = +b.dataset.s; J.mao = J.mao === s ? -1 : s; Som.play(J.mao > 0 ? 'alianca' : 'volta'); guarda(); pintaPainel(); },
    noticia: () => { const n = J.e.noticia, a = J.e.amanha, l = (x) => `<b>${noticiaTxt(x)}.</b> ${trData(R.NOTICIAS[x.tipo].texto)}`; $('.arena').insertAdjacentHTML('beforeend', `<div class="veu" data-a="fecha"><div class="aviso"><h3>${tr('Hoje')}</h3><p>${l(n)}</p><h3>${tr('Amanhã')}</h3><p>${l(a)}</p><button class="bt" data-a="fecha">${tr('Entendi')}</button></div></div>`); },
    noite: () => { if (livres() && !$('.painel .certeza')) { Som.play('nega'); $('.painel').insertAdjacentHTML('afterbegin', `<div class="certeza"><p>${tr('Ainda há {0}.', plural(livres(), tr('companhia parada'), tr('companhias paradas')))}</p><button class="bt mini claro" data-a="voltaDia">${tr('Voltar')}</button><button class="bt mini noite" data-a="noiteSim">${tr('Anoitecer assim')}</button></div>`); return; } anoitece(); },
    noiteSim: () => anoitece(), voltaDia: () => pintaPainel(), pula: () => { pular = true; },
  };
  app.addEventListener('click', (ev) => {
    const terra = ev.target.closest('.terra');
    if (terra && J?.vivo && !ocupado) return abre(terra.dataset.t);
    if (terra && J && !ocupado) return folha === 'terra' && sel === terra.dataset.t ? (livres() && R.podeIr(J.e, 0, sel) ? A.mais() : null) : abre(terra.dataset.t);
    const b = ev.target.closest('[data-a]'); if (!b) { if (J && !ocupado && folha && ev.target.closest('#mapa')) A.solta(); return; }
    if (b.disabled) return; const a = b.dataset.a;
    if (!['mais', 'menos', 'carta', 'alianca', 'mao', 'noite', 'noiteSim', 'som'].includes(a)) Som.play('toque');
    (A[a] || Guia.A[a] || Vivo?.A[a])?.(b, ev);
  });
  addEventListener('resize', enquadra);
  document.addEventListener('visibilitychange', () => { if (document.hidden) Som.dorme(); });
  // O que a versão ao vivo (aovivo.js) usa desta tela
  const K = { eu, lembra, temVivo, seta, numero, livres, get folhaAberta() { return folha; }, R, T, app, $, esc, plural, ic, est, escudo, comps: null, faixaPosto, promove, btSom, pausa, contaDe, forca, licao, lista, ESTRELA, CORES: IGREJAS, inicio, arena, pinta, pintaPainel, pintaPlacar, passa, nomeDe, corDe,
    get J() { return J; }, set J(x) { J = x; sel = null; folha = ''; }, get ocupado() { return ocupado; }, get sel() { return sel; }, fecha: () => { sel = null; folha = ''; }, folha: (f) => { sel = null; folha = f; Som.play('toque'); pinta(); }, atualiza: (j) => { J = j; if (!ocupado && $('#mapa')) pinta(); }, get honra() { return eu.honra; } };
  const Guia = window.AoGuia(K); K.Guia = Guia;
  const Vivo = window.AoVivo?.(K);
  window.Vivo = Vivo;
  window.__canaa = { get J() { return J; }, eu, comeca, anoitece, abre };
  // Quando a página se atualiza sozinha no meio da batalha, volta para onde estava
  const hot = window.claude?.hot; try { hot?.snapshot(() => ({ lutando: !!J })); } catch {}
  inicio(); hot?.ready?.((d) => { if (d?.lutando && lembra('jogo')) continua(); });
})();
