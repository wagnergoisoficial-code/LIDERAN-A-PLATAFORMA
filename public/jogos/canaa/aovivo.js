// Conquista de Canaã ao vivo, dentro da Fourux: a semana entre duas igrejas, uma jogada por jovem a cada noite.
// O servidor guarda o mapa e faz a noite passar (api/src/modules/games/canaa.service.js); aqui só se mostra e se toca.
window.AoVivo = (K) => {
  const { R, T, app, $, esc, plural, ic, escudo, est } = K;
  let V = null, on = false, relogio = 0, tique = 0, fim = 0, enviando = false, erro = '', carta = null, pos = [0, 1, 2, 3];

  /* ─── servidor ─── */
  const token = () => { try { return localStorage.getItem('auth_token'); } catch { return null; } };
  const lembra = (k, v) => { try { if (v === undefined) return localStorage.getItem('canaa-vivo-' + k); localStorage.setItem('canaa-vivo-' + k, v); } catch {} return null; };
  const exemplo = window.CanaaExemplo; // só na página de demonstração: faz o papel do servidor
  const pede = async (caminho = '', corpo) => {
    if (exemplo) return exemplo.pede(caminho, corpo);
    let r;
    try {
      r = await fetch(`/api/games/canaa${caminho}`, { method: corpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Idioma': IDIOMA, Authorization: `Bearer ${token() || ''}` }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    } catch { throw { rede: true, message: tr('Sem internet agora. Tente de novo.') }; }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw { status: r.status, message: j?.message || tr('Não deu certo. Tente de novo.') };
    return j.data;
  };

  /* ─── a minha igreja é sempre o lado 0 nesta tela ─── */
  const troca = (s) => (s >= 0 ? pos[s] : s);
  const mapa = (e) => {
    const n = R.clone(e); n.lados = []; e.lados.forEach((l, s) => { n.lados[troca(s)] = l; });
    for (const t of Object.keys(n.terras)) n.terras[t].o = troca(n.terras[t].o);
    n.sol = n.sol.map((o) => ({ ...o, s: troca(o.s) })); return n;
  };
  const encurta = (nomes) => { // "UMADBRÁS Sede" x "UMADBRÁS Waterbury": aparece só o que muda
    const [x, y] = nomes.map((n) => n.split(' '));
    while (x.length > 1 && y.length > 1 && x[0].toLowerCase() === y[0].toLowerCase()) { x.shift(); y.shift(); }
    return [x.join(' '), y.join(' ')];
  };
  const jogo = (e, ordens = []) => {
    const w = V.war, curtos = encurta(w.sides.slice(0, 2).map((s) => s.name)), nomes = [], m = [];
    w.sides.forEach((s, i) => { nomes[troca(i)] = i < 2 ? curtos[i] : trData(s.name); m[troca(i)] = s.mascot; });
    return { vivo: true, n: 0, e: mapa(e), m, nomes, ordens, mao: -1, cartas: [], usada: null, viu: [], recados: [], minhas: [], cada: w.eachWithMe || 10 };
  };
  const atual = () => {
    const w = V.war, j = jogo(w.state, w.moves.map((o) => ({ s: 0, t: o.land, f: w.each, c: o.card })));
    if (w.side < 0) j.ordens = [];
    j.viu = (w.spies?.seen || []).map((o) => ({ s: troca(o.s), t: o.t, i: troca(o.s) }));
    return j;
  };
  const minha = () => V.war.moves.find((m) => m.me);

  /* ─── entrar ─── */
  const casca = (dentro) => { K.J = null; app.innerHTML = `<section class="tela areia"><div class="topo"><button class="redondo" data-a="inicio" aria-label="${tr('Voltar')}">${ic('volta')}</button><h2>${tr('Ao vivo')}</h2>${K.btSom()}</div><div class="rola">${dentro}</div></section>`; };
  const recado = (titulo, texto, botao = '') => casca(`<div class="recado"><img src="img/jer.webp" alt=""><h2>${titulo}</h2><p>${texto}</p>${botao}</div>`);
  const abre = async () => {
    on = true;
    if (!exemplo && !token()) return recado(tr('Entre na Fourux'), tr('Para jogar pela sua igreja, entre na sua conta e volte aqui.'), `<a class="bt" href="/">${tr('Entrar')}</a>`);
    casca(`<div class="recado"><p>${tr('Abrindo o mapa…')}</p></div>`);
    try { V = await pede(); } catch (e) { return recado(tr('Não abriu'), esc(e.message), `<button class="bt" data-a="vivo">${tr('Tentar de novo')}</button>`); }
    if (on) mostra();
  };
  const sai = () => { if (K.ocupado) return; para(); K.inicio(); };
  const para = () => { on = false; K.Guia.quieta = false; clearTimeout(relogio); clearInterval(tique); };

  const mostra = async () => {
    const w = V.war;
    if (!w) return vazio();
    K.Guia.quieta = true;
    pos = w.side === 1 ? [1, 0, 2, 3] : [0, 1, 2, 3]; fim = performance.now() + w.left;
    // Quem chega pela primeira vez vê a explicação antes de tudo, mesmo no meio da semana
    if (!w.finished && K.Guia.falta('vivo')) { K.J = atual(); K.arena(); await K.Guia.telas('vivo', tr('Ver o mapa')); if (!on) return; }
    const chave = `${w.id}:${w.last?.night || 0}`;
    if (w.last && lembra('visto') !== chave) { lembra('visto', chave); await revela(w); if (!on) return; }
    if (w.finished) { K.Guia.quieta = false; return acabou(); }
    K.J = atual(); K.arena();
    if (w.last && K.aviso) { app.querySelector('.arena').insertAdjacentHTML('beforeend', K.aviso); K.aviso = null; subiu(); }
    K.Guia.quieta = false; K.Guia.olha(); marca();
  };
  const vazio = () => {
    if (!V.leader) return recado(tr('Ainda não começou'), tr('A liderança vai marcar a primeira semana de Canaã. Enquanto isso, treine sozinho.'), `<button class="bt" data-a="caminho">${tr('Treinar')}</button>`);
    casca(forma(tr('Começar uma semana')));
  };
  const forma = (titulo) => {
    const op = (i) => V.teams.map((t, k) => `<option value="${esc(t.id)}" ${k === i ? 'selected' : ''}>${esc(t.name)}</option>`).join(''), h = V.hours;
    return `<div class="forma"><h2>${titulo}</h2><label>${tr('Uma igreja')}<select id="ta">${op(0)}</select></label><label>${tr('Contra')}<select id="tb">${op(1)}</select></label><label>${tr('Hora do resultado, todo dia')}<select id="hora">${Array.from({ length: h[1] - h[0] + 1 }, (_, i) => h[0] + i).map((x) => `<option value="${x}" ${x === 21 ? 'selected' : ''}>${horaJogo(x)}</option>`).join('')}</select></label><p>${tr('São 7 noites. Dois reis do computador também disputam o mapa.')}</p><p>${tr('<b>Junte pelo menos 5 jovens em cada igreja.</b> Ao tocar em Começar, os jovens das duas já podem jogar.')}</p>${erro ? `<p class="erro">${esc(erro)}</p>` : ''}<button class="bt" data-a="comeca">${tr('Começar')}</button></div>`;
  };

  /* ─── a noite que passou ─── */
  const revela = async (w) => {
    const l = w.last, j = jogo(l.state), ordens = l.orders.map((o) => ({ ...o, s: troca(o.s) })), e0 = j.e, r = R.noite(e0, ordens, [-1, -1, -1, -1]);
    clearTimeout(relogio); clearInterval(tique); K.J = j; K.arena();
    await K.pausa(500); await K.passa(e0, ordens, [-1, -1, -1, -1], r, []);
    const de = (f) => r.batalhas.filter(f).map((b) => trData(T[b.t].n)), ganhei = de((b) => b.novo === 0 && b.dono !== 0), perdi = de((b) => b.dono === 0 && b.novo !== 0);
    K.aviso = w.side < 0 || w.finished ? null : `<div class="veu leve" data-a="fecha"><div class="aviso manha"><h2>+${r.ganho[0]} ${est(1)}</h2><p class="pos">${l.players[w.side] ? plural(l.players[w.side], tr('jovem jogou pela sua igreja'), tr('jovens jogaram pela sua igreja')) : tr('Ninguém jogou pela sua igreja')}</p>
      ${ganhei.length ? `<p class="bom">${tr('Conquistou {0}', K.lista(ganhei))}</p>` : ''}${perdi.length ? `<p class="ruim">${tr('Perdeu {0}', K.lista(perdi))}</p>` : ''}<p>${K.licao(e0, r)}</p>${l.played ? `<p class="nova">${tr('<b>A sua jogada valeu {0} pontos</b> para a sua igreja no campeonato.', V.points.night)}</p>` : ''}<button class="bt" data-a="fecha">${tr('Noite {0}', w.night)}</button></div></div>`;
    await K.pausa(700);
  };
  const subiu = () => { const antes = +(lembra('honra') ?? V.honor), agora = V.honor; lembra('honra', agora); if (R.posto(agora) > R.posto(antes)) K.promove(agora); };
  const acabou = () => {
    clearTimeout(relogio); clearInterval(tique); const w = V.war, j = jogo(w.state), p = R.placar(j.e), venceu = w.winner !== null && troca(w.winner) === 0 && w.side >= 0, max = p[0].pts || 1; K.J = null;
    const nome = w.winner === null ? null : j.nomes[troca(w.winner)];
    app.innerHTML = `<section class="tela fim ${venceu ? 'venceu' : ''}"><div class="rola"><h1>${venceu ? tr('Vitória!') : nome ? tr('{0} venceu', esc(nome)) : tr('Empate')}</h1><p>${venceu ? tr('Quem jogou {0} noites ou mais ganhou {1} pontos para a igreja.', V.points.minNights, V.points.win) : nome ? tr('Ficou {0} na frente de {1}.', plural(Math.abs(j.e.lados[0].pts - j.e.lados[1].pts), tr('estrela'), tr('estrelas')), esc(j.nomes[1 - troca(w.winner)])) : tr('As duas igrejas terminaram iguais.')}${w.repeat ? ` ${tr('O mapa recomeça amanhã, com todos do zero.')}` : ''}</p>
      <div class="barras">${p.map((x) => `<div style="--c:${K.CORES[j.m[x.s]].cor}">${escudo(j.m[x.s])}<span><b>${esc(j.nomes[x.s])}</b><i style="width:${Math.max(6, x.pts / max * 100)}%"></i></span><em>${x.pts}</em></div>`).join('')}</div>${w.side >= 0 ? K.faixaPosto(V.honor) : ''}${V.leader ? `<div class="recado">${volta(w)}<button class="bt claro" data-a="nova">${tr('Nova semana')}</button></div>` : ''}</div>
      <div class="pe"><button class="bt" data-a="caminho">${tr('Treinar sozinho')}</button><button class="bt claro" data-a="inicio">${tr('Início')}</button></div></section>`;
    if (w.side >= 0) { subiu(); setTimeout(() => K.Guia.olha('fim'), 1200); }
  };

  /* ─── de dia ─── */
  const falta = () => Math.max(0, fim - performance.now());
  const tempo = () => { const s = Math.ceil(falta() / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h >= 24 ? tr('{0} e {1}h', plural(Math.floor(h / 24), tr('dia'), tr('dias')), h % 24) : h ? tr('{0}h {1}min', h, String(m).padStart(2, '0')) : m ? tr('{0}min {1}s', m, String(s % 60).padStart(2, '0')) : `${s}`; };
  const marca = () => {
    clearTimeout(relogio); clearInterval(tique); if (!on) return;
    let batida = -1;
    tique = setInterval(() => { const b = $('.conta-regressiva b'); if (!b) return; b.textContent = tempo(); const s = Math.ceil(falta() / 1000); b.parentElement.classList.toggle('ja', s <= 10); if (s <= 10 && s > 0 && s !== batida) { batida = s; window.Som.play('companhia'); } }, 250);
    // Pergunta de novo de 20 em 20 segundos; quando a hora chega, logo depois dela
    relogio = setTimeout(atualiza, falta() < 20000 ? falta() + 400 + Math.random() * 1500 : 20000);
  };
  const atualiza = async () => {
    if (!on) return; if (document.hidden || K.ocupado || enviando) return marca();
    try { recebe(await pede()); } catch { marca(); }
  };
  const recebe = (v) => {
    const antes = V?.war; V = v; if (!on) return; const w = v.war;
    if (!w || !antes || w.id !== antes.id || w.night !== antes.night || w.finished) return void mostra();
    fim = performance.now() + w.left; K.atualiza(atual()); marca();
  };

  const volta = (w) => { const b = w.back; if (!b) return ''; return `<p>${b.all.due ? tr('<b>Voltaram no 3º dia:</b> {0} de {1} ({2}%).', b.all.back, b.all.due, Math.round(b.all.back / b.all.due * 100)) : tr('<b>Voltaram no 3º dia:</b> ainda não dá para saber.')}<br>${tr('Já jogaram nesta semana: {0}.', b.all.players)}</p>`; };
  const cartas = (t) => {
    const w = V.war, L = K.J.e.terras[t], outra = w.moves.find((m) => m.card && !m.me), minhas = R.cartasDo(R.posto(V.honor)).filter((c) => !w.cardsUsed.includes(c));
    if (L.casa || outra || !w.cardsLeft || !minhas.length) return '';
    const vale = (c) => (c === 'espias' || c === 'sol' ? R.podeIr(K.J.e, 0, t) : c === 'marcha' ? L.o !== 0 && !R.podeIr(K.J.e, 0, t) && R.podeIr(K.J.e, 0, t, c) : c === 'cordao' ? L.o === 0 : c === 'trombetas' ? L.o !== 0 && L.m >= 15 && R.podeIr(K.J.e, 0, t) : L.o > 0 && R.podeIr(K.J.e, 0, t));
    return `<div class="cartas">${minhas.map((c) => `<button data-a="cartaVivo" data-c="${c}" aria-pressed="${carta === c}" class="${vale(c) ? '' : 'nao'}" data-vale="${vale(c) ? 1 : ''}"><img src="img/c-${c}.webp" alt=""><b>${trData(R.CARTAS[c].nome)}</b></button>`).join('')}</div>`;
  };
  const painel = (folha, sel) => {
    const w = V?.war; if (!w || K.ocupado) return ''; const eu = minha(), nomes = K.J.nomes;
    if (folha !== 'terra') carta = null;
    if (folha === 'terra') {
      const t = sel, L = K.J.e.terras[t], vao = w.moves.filter((m) => m.land === t), aqui = eu?.land === t && (eu.card || null) === carta, pode = w.side >= 0 && R.podeIr(K.J.e, 0, t, carta);
      if (eu?.land === t && carta === null && eu.card) carta = eu.card;
      return `<div class="foto"><img src="img/${t}.webp" alt=""><button class="redondo" data-a="solta" aria-label="${tr('Fechar')}">${ic('fecha')}</button><h3>${trData(T[t].n)}${L.casa ? '' : est(R.estrelas(K.J.e, t))}</h3><span style="--c:${L.o < 0 ? '#6b4a2a' : K.corDe(L.o)}">${L.o < 0 ? tr('Sem dono') : L.o === 0 && w.side >= 0 ? tr('Sua igreja') : esc(nomes[L.o])}</span></div>
        <p class="conta">${erro ? `<span class="erro">${esc(erro)}</span>` : carta ? `<b>${trData(R.CARTAS[carta].nome)}.</b> ${trData(R.CARTAS[carta].texto)}` : K.contaDe(t)}</p>
        ${vao.length ? `<div class="quem">${vao.map((m) => `<span class="${m.me ? 'eu' : ''}">${m.me ? tr('Você') : esc(m.name)}</span>`).join('')}</div>` : ''}${w.side >= 0 ? cartas(t) : ''}
        <div class="linha">${pode ? `<button class="bt" data-a="manda" ${aqui && eu?.land === t || enviando ? 'disabled' : ''}>${enviando ? tr('Mandando…') : aqui ? tr('Sua companhia está aqui') : eu ? tr('Mudar para cá') : L.o === 0 ? tr('Defender aqui') : tr('Mandar minha companhia')}</button>` : `<button class="bt mini" data-a="solta">${tr('Fechar')}</button>`}</div>`;
    }
    if (folha === 'plano') return `<div class="cab"><h3>${tr('Plano da igreja')}</h3><button class="redondo" data-a="solta" aria-label="${tr('Fechar')}">${ic('fecha')}</button></div>
      ${w.moves.length ? `<ul class="plano">${w.moves.map((m) => `<li class="${m.me ? 'eu' : ''}"><img src="img/${m.land}.webp" alt=""><b>${m.me ? tr('Você') : esc(m.name)}</b><span>${K.J.e.terras[m.land].o === 0 ? tr('defende {0}', trData(T[m.land].n)) : tr('ataca {0}', trData(T[m.land].n))}${m.card ? tr(', com {0}', trData(R.CARTAS[m.card].nome)) : ''}</span></li>`).join('')}</ul>` : `<p class="conta">${tr('Ninguém da sua igreja jogou ainda. Comece você.')}</p>`}
      ${V.leader ? `<div class="lider">${volta(w)}<button class="bt mini claro" data-a="repete">${w.repeat ? tr('Recomeça sozinho toda semana: ligado') : tr('Recomeça sozinho toda semana: desligado')}</button></div>` : ''}`;
    const p = w.sides.filter((s) => !s.king).map((s) => s.played), [a, b] = w.side === 1 ? [p[1], p[0]] : p;
    return `<div class="conta-regressiva"><span>${tr('A noite passa em')}</span><b>${tempo()}</b></div><p class="dica">${w.side < 0 ? tr('Esta semana é entre {0} e {1}. Você está assistindo.', esc(nomes[0]), esc(nomes[1])) : eu?.card === 'espias' && w.spies ? (w.spies.seen.length ? tr('Os espias viram {0} perto de <b>{1}</b>.', plural(w.spies.seen.length, tr('jogada'), tr('jogadas')), trData(T[w.spies.land].n)) : tr('Os espias ainda não viram ninguém perto de <b>{0}</b>.', trData(T[w.spies.land].n))) : eu ? tr('Você vai para <b>{0}</b>. Dá para trocar até as {1}.', trData(T[eu.land].n), horaJogo(w.hour)) : tr('Toque numa terra e mande a sua companhia.')}</p>
      <div class="linha"><p style="flex:1">${w.side < 0 ? tr('Já jogaram: <b>{0}</b> de {1}, <b>{2}</b> de {3}', a, esc(nomes[0]), b, esc(nomes[1])) : tr('Já jogaram: <b>{0}</b> da sua igreja, <b>{1}</b> de {2}', a, b, esc(nomes[1]))}</p>${w.side >= 0 ? `<button class="bt mini" data-a="plano">${tr('Plano')}</button>` : ''}</div>`;
  };

  const A = {
    manda: async () => {
      if (enviando) return; const t = K.sel; enviando = true; erro = ''; K.pintaPainel();
      try { const v = await pede('/play', { land: t, card: carta, night: V.war.night }); enviando = false; window.Som.play(carta ? 'carta' : 'companhia'); carta = null; K.fecha(); recebe(v); }
      catch (e) { enviando = false; erro = e.message; window.Som.play('nega'); K.pintaPainel(); erro = ''; if (e.status) atualiza(); }
    },
    cartaVivo: (b) => { const c = b.dataset.c; if (!b.dataset.vale) { erro = ''; $('.conta').innerHTML = `<b>${trData(R.CARTAS[c].nome)}.</b> ${trData(R.CARTAS[c].texto)}`; return; } carta = carta === c ? null : c; window.Som.play('carta'); K.pintaPainel(); },
    plano: () => K.folha('plano'),
    repete: async () => { try { recebe(await pede('/repeat', { repeat: !V.war.repeat })); } catch {} },
    nova: () => casca(forma(tr('Nova semana'))),
    comeca: async (b) => {
      const corpo = { teamA: $('#ta').value, teamB: $('#tb').value, hour: +$('#hora').value }; b.disabled = true;
      try { V = await pede('/start', corpo); erro = ''; mostra(); } catch (e) { erro = e.message; casca(forma(tr('Começar uma semana'))); erro = ''; }
    },
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && on && V?.war && !K.ocupado) atualiza(); });
  return { painel, abre, sai, para, A, get V() { return V; } };
};
