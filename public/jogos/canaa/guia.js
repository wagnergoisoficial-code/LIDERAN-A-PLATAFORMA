// Conquista de Canaã: a explicação do jogo. Três partes, usadas sozinho e ao vivo:
// 1) as telas de "Como funciona", antes da primeira jogada; 2) o passo a passo, que mostra cada botão na hora em que
// ele aparece; 3) a ajuda (botão "?"), para rever tudo quando quiser.
window.AoGuia = (K) => {
  const { R, T, app, $, esc, ic, escudo, est, ESTRELA } = K;
  const visto = Object.assign({ v: {}, fora: false }, K.lembra('guia') || {});
  const salva = () => K.lembra('guia', visto), viu = (id) => { visto.v[id] = 1; salva(); };

  /* ─── 1. como funciona ─── */
  const CENA = ['bes', 'gil', 'siq', 'sil', 'suc', 'gez', 'bet', 'jer', 'hes', 'jeb', 'laq', 'heb', 'dib'];
  /** Um pedaço do mapa de verdade, com as terras pintadas e o que mais a tela quiser mostrar. */
  // Duas camadas: o mapa parado embaixo e o que se mexe em cima, para não redesenhar o mapa a cada quadro
  const VB = 'viewBox="64 196 292 206" preserveAspectRatio="xMidYMid slice" aria-hidden="true"';
  const cena = ({ donos, casas = {}, cores, m, extra = '', noite, estrelas }) => `<svg class="cena" ${VB}><image href="img/mapa.webp" x="-60" y="-60" width="480" height="660"/>
    ${CENA.map((t) => `<path class="terra ${donos[t] === undefined ? '' : 'dona'}" d="${T[t].d}" ${donos[t] === undefined ? '' : `style="--c:${cores[donos[t]]}"`}/>`).join('')}${noite ? '<rect class="breu" x="-60" y="-60" width="600" height="700"/>' : ''}
    ${Object.entries(donos).map(([t, s]) => { const g = casas[t] ? 32 : 21; return `<image href="img/${m[s]}.webp" x="${T[t].x - g / 2}" y="${T[t].y - g / 2 - (estrelas ? 6 : 0)}" width="${g}" height="${g}"/>`; }).join('')}</svg>
    <svg class="cena mexe" ${VB}>${estrelas ? Object.keys(donos).map((t, i) => { const n = casas[t] ? 2 : T[t].v; return `<g class="pinga" style="--i:${i}">${Array.from({ length: n }, (_, k) => `<path d="${ESTRELA}" transform="translate(${T[t].x + (k - (n - 1) / 2) * 12} ${T[t].y + 16}) scale(1.25)"/>`).join('')}</g>`; }).join('') : ''}${extra}</svg>`;
  const placarDe = (m, cores, a, b) => `<div class="pontinhos"><span style="--c:${cores[0]}">${escudo(m[0])}<b>${a}</b>${est(1)}</span><span style="--c:${cores[1]}">${escudo(m[1])}<b>${b}</b>${est(1)}</span></div>`;
  const telas = (modo) => {
    const J = K.J, m = modo !== 'sozinho' && J ? [J.m[0], J.m[1]] : [K.eu.m || 'leao', (K.eu.m || 'leao') === 'aguia' ? 'leao' : 'aguia'], cores = m.map((x) => K.CORES[x].cor), casas = { hes: 1, gez: 1 };
    const ini = { hes: 0, gez: 1 }, meio = { hes: 0, suc: 0, sil: 0, gez: 1, bet: 1 }, seta = (a, b, s, i) => K.seta(a, b, cores[s], i), n = (t, dx, v, c, k) => K.numero(T[t].x + dx, T[t].y - 2, v, c, k);
    const c = {
      mapa: cena({ donos: ini, casas, cores, m }), dia: cena({ donos: { ...ini, suc: 0 }, casas, cores, m, extra: seta('hes', 'jer', 0) + `<circle class="guarda" cx="${T.suc.x}" cy="${T.suc.y}" r="17" stroke="${cores[0]}"/>` }),
      noite: cena({ donos: { hes: 0, suc: 0, gez: 1, bet: 1 }, casas, cores, m, noite: true, extra: seta('suc', 'sil', 0) + seta('bet', 'sil', 1) + n('sil', -16, 20, cores[0]) + n('sil', 16, 10, cores[1]) }),
      juntos: cena({ donos: { hes: 0, suc: 0, gez: 1, bet: 1 }, casas, cores, m, extra: seta('suc', 'sil', 0) + seta('hes', 'jer', 0, 0) + seta('suc', 'jer', 0, 1) }),
      fim: cena({ donos: meio, casas, cores, m, estrelas: true }),
    };
    if (modo === 'partida') return [
      [c.mapa, 'Dois times, uma igreja', 'Jovens da mesma igreja, um time contra o outro. São 7 noites disputando as terras de Canaã.'],
      [c.dia, 'Uma jogada por dia', 'Mande a sua companhia atacar uma terra vizinha, ou guardar uma do seu time. Às <b>21h</b>, todas as jogadas acontecem juntas.'],
      [c.juntos, 'Quem manda mais força leva', 'Quem vai para a mesma terra soma força. Passou da muralha e dos outros, a terra é de vocês.'],
      [c.fim + placarDe(m, cores, 26, 19), 'Vence quem somar mais estrelas', 'Toda noite, cada terra dá estrelas para o time que é dono dela. As duas últimas noites valem o dobro.'],
    ];
    if (modo === 'vivo') {
      const w = window.Vivo.V?.war, h = w?.hour || 21, [a, b] = J?.nomes ? J.nomes.map(esc) : ['A sua igreja', 'a outra'];
      return [
        [c.mapa, `${a} contra ${b}`, `São 7 noites disputando as terras de Canaã. Precisa de <b>5 jovens jogando em cada igreja</b>. Chame os seus!`],
        [c.dia, 'Uma jogada por dia', `Mande a sua companhia atacar uma terra vizinha, ou guardar uma da sua igreja. Às <b>${h}h</b>, todas as jogadas acontecem juntas.`],
        [c.juntos, 'Quem manda mais força leva', 'Quem vai para a mesma terra soma força. Passou da muralha e das outras igrejas, a terra é de vocês.'],
        [c.fim + placarDe(m, cores, 26, 19), 'Vence quem somar mais estrelas', 'Toda noite, cada terra dá estrelas para a igreja que é dona dela. As duas últimas noites valem o dobro.'],
      ];
    }
    return [
      [c.mapa, 'Conquiste Canaã', 'Cada igreja começa com um acampamento. A partir dele, você ganha as terras em volta.'],
      [c.dia, 'De dia, você decide', 'Mande companhias para atacar uma terra vizinha, ou para guardar uma terra sua.'],
      [c.noite, 'De noite, tudo acontece junto', 'Quem mandou mais força fica com a terra. Mas precisa passar da muralha também.'],
      [c.fim + placarDe(m, cores, 14, 9), 'Vence quem somar mais estrelas', 'Toda noite, cada terra sua dá estrelas. Depois da última noite, quem tiver mais ganha.'],
    ];
  };
  let I = null; // as telas abertas: { lista, i, pronto, ultimo }
  const pintaTela = () => {
    const [arte, titulo, texto] = I.lista[I.i], fim = I.i === I.lista.length - 1, v = $('.veu.telas');
    v.innerHTML = `<div class="aviso cartao" role="dialog" aria-label="Como funciona"><div class="arte">${arte}</div><h2>${titulo}</h2><p>${texto}</p><div class="pontos" aria-label="Tela ${I.i + 1} de ${I.lista.length}">${I.lista.map((_, i) => `<i class="${i === I.i ? 'aqui' : ''}"></i>`).join('')}</div>
      <div class="duplo">${I.i ? '<button class="bt claro" data-a="telaVolta">Voltar</button>' : ''}<button class="bt" data-a="telaPassa">${fim ? I.ultimo : 'Próximo'}</button></div></div>`;
  };
  /** Abre as telas e só continua quando a pessoa terminar. */
  const telasDe = (modo, ultimo = 'Entendi') => new Promise((ok) => {
    fecha(); app.querySelectorAll('.veu').forEach((v) => v.remove()); app.insertAdjacentHTML('beforeend', '<div class="veu telas"></div>');
    I = { lista: telas(modo), i: 0, ultimo, pronto: () => { I = null; $('.veu.telas')?.remove(); viu('telas-' + modo); ok(); } }; pintaTela();
    const v = $('.veu.telas'); let x0 = null;
    v.addEventListener('pointerdown', (e) => { x0 = e.clientX; }); v.addEventListener('pointerup', (e) => { const d = x0 === null ? 0 : e.clientX - x0; x0 = null; if (!I || Math.abs(d) < 60) return; const i = I.i + (d < 0 ? 1 : -1); if (i >= 0 && i < I.lista.length) { I.i = i; pintaTela(); } });
  });

  /* ─── 2. o passo a passo: cada botão na hora em que ele aparece ─── */
  const vivo = () => !!K.J?.vivo, minhaVez = () => vivo() && window.Vivo.V?.war?.side >= 0, jaJoguei = () => K.J.ordens.length > 0 && window.Vivo.V.war.moves.some((m) => m.me);
  const facil = () => Object.keys(K.J.e.terras).filter((t) => K.J.e.terras[t].o < 0 && R.podeIr(K.J.e, 0, t)).sort((a, b) => K.J.e.terras[a].m - K.J.e.terras[b].m || T[a].v - T[b].v)[0];
  const doMapa = (t) => (t ? $(`.terra[data-t=${t}]`) : null), minhaTerra = () => Object.keys(K.J.e.terras).find((t) => K.J.e.terras[t].o === 0 && !K.J.e.terras[t].casa);
  const dia = (n) => K.J.e.dia >= n, mapaLivre = () => !K.folhaAberta;
  // toca: o passo pede o toque no próprio botão; firme: não some com um toque fora (só com "Pular tutorial")
  const PASSOS = [
    { id: 'noite', em: 'noite', alvo: '.pula', texto: () => 'Agora as batalhas acontecem, uma de cada vez. Com pressa? Toque em <b>Pular</b>.' },
    // ao vivo
    { id: 'v-relogio', se: () => vivo() && mapaLivre(), alvo: '.conta-regressiva', texto: () => `Quando este relógio zerar, às ${window.Vivo.V.war.hour}h, a noite passa e o mapa muda para todos.` },
    { id: 'v-terra', se: () => minhaVez() && mapaLivre() && !jaJoguei(), alvo: () => doMapa(facil()), toca: true, firme: true, texto: () => `Toque em <b>${T[facil()].n}</b>. Ela é vizinha ${window.Vivo.da()}.` },
    // sozinho
    { id: 'terra', se: () => !vivo() && mapaLivre() && K.livres(), alvo: () => doMapa(facil()), toca: true, firme: true, texto: () => `Toque em <b>${T[facil()].n}</b>. Ela é vizinha do seu acampamento.` },
    // a terra aberta
    { id: 'estrelas', se: () => K.folhaAberta === 'terra' && !K.J.e.terras[K.sel].casa, alvo: '.foto h3', texto: () => 'As estrelas mostram quanto esta terra dá por noite. São elas que fazem você vencer.' },
    { id: 'cartas', se: () => !vivo() && K.folhaAberta === 'terra', alvo: '.cartas', texto: () => 'Cartas dão um poder especial. Toque para usar. Vale <b>uma por noite</b>.' },
    { id: 'v-cartas', se: () => minhaVez() && K.folhaAberta === 'terra' && (jaJoguei() || K.J.e.dia > 1), alvo: '.cartas', texto: () => (window.Vivo.P ? 'A carta é do time todo' : 'A carta é da igreja toda') + ': <b>uma por noite</b> e três na semana. Combinem antes de usar.' },
    { id: 'mais', se: () => !vivo() && K.folhaAberta === 'terra' && K.J.e.terras[K.sel].o < 0, alvo: '[data-a=mais]:not([disabled])', toca: true, firme: true, texto: () => `Cada toque no <b>+</b> manda uma companhia, com força 10. A muralha aqui é ${K.J.e.terras[K.sel].m}.` },
    { id: 'menos', se: () => !vivo() && K.folhaAberta === 'terra', alvo: '[data-a=menos]:not([disabled])', texto: () => 'Mudou de ideia? O <b>−</b> traz a companhia de volta.' },
    { id: 'pronto', se: () => !vivo() && K.folhaAberta === 'terra' && K.J.ordens.length, alvo: '.linha [data-a=solta]', toca: true, texto: () => '<b>Pronto</b> fecha a terra e volta para o mapa.' },
    { id: 'v-manda', se: () => minhaVez() && K.folhaAberta === 'terra', alvo: '[data-a=manda]:not([disabled])', toca: true, texto: () => 'Este botão manda a sua companhia para cá. Você tem <b>uma por noite</b>.' },
    { id: 'v-troca', se: () => minhaVez() && mapaLivre() && jaJoguei(), alvo: '.dica', texto: () => `Pronto, você já jogou! Quer trocar? Toque em outra terra até as ${window.Vivo.V.war.hour}h.` },
    { id: 'v-plano', se: () => minhaVez() && mapaLivre() && jaJoguei(), alvo: '[data-a=plano]', texto: () => `Em <b>Plano</b> você vê a jogada de cada um ${window.Vivo.da()}. ${window.Vivo.O()} não vê.` },
    { id: 'sobra', se: () => !vivo() && mapaLivre() && K.J.ordens.length && K.livres(), alvo: '.comps', texto: () => `Ainda ${K.livres() === 1 ? 'falta 1 companhia' : `faltam ${K.livres()} companhias`}. Mande para outras terras, ou reforce a mesma.` },
    { id: 'anoitecer', se: () => !vivo() && mapaLivre() && K.J.ordens.length && !K.livres(), alvo: '[data-a=noite]', toca: true, texto: () => 'Todas saíram. Toque em <b>Anoitecer</b> para as batalhas começarem.' },
    // depois da primeira noite
    { id: 'placar', se: () => mapaLivre() && dia(2), alvo: '.placar', texto: () => (vivo() ? (window.Vivo.P ? 'As estrelas dos dois times e dos dois reis. Depois da noite 7, o time com mais estrelas vence.' : 'As estrelas das duas igrejas e dos dois reis. Depois da noite 7, a igreja com mais estrelas vence.') : `Estas são as estrelas de cada igreja. Depois da noite ${K.J.e.dias}, quem tiver mais vence.`) },
    { id: 'defesa', se: () => mapaLivre() && dia(2) && minhaTerra(), alvo: () => doMapa(minhaTerra()), texto: () => `${T[minhaTerra()].n} é ${vivo() ? window.Vivo.da() : 'sua'}, mas podem tomar. Toque nela quando quiser deixar guarda.` },
    { id: 'dobro', se: () => mapaLivre() && R.finais(K.J.e), alvo: '.dia em', texto: () => 'Nas duas últimas noites, cada estrela vale o dobro.' },
    { id: 'alianca', se: () => !vivo() && mapaLivre() && K.J.e.regras.alianca, alvo: '[data-a=alianca]', texto: () => 'Em <b>Aliança</b> você oferece ajuda a outra igreja. Só vale se ela também quiser.' },
    { id: 'noticia', se: () => mapaLivre(), alvo: '.dia button', texto: () => 'Hoje tem uma regra diferente. Toque aqui para ver a de hoje e a de amanhã.' },
    { id: 'ajuda', se: () => mapaLivre() && (vivo() ? jaJoguei() : dia(2)), alvo: '.hud-ajuda', texto: () => 'Esqueceu alguma coisa? Toque no <b>?</b> e veja tudo de novo.' },
    { id: 'capa-partida', em: 'capa', se: () => Object.keys(visto.v).length > 3, alvo: '[data-a=partida]', texto: () => 'Novo: jogue com os amigos da sua igreja, em dois times de 5.' },
    { id: 'posto', em: 'fim', alvo: '.fim .posto', texto: () => 'Jogar dá honra, mesmo quando você perde. Com ela você sobe de posto e ganha cartas novas.' },
  ];
  let P = null, quieta = false; // P: o passo na tela; quieta: enquanto o ao vivo mostra a noite que passou
  const alvoDe = (p) => { const x = typeof p.alvo === 'function' ? p.alvo() : $(p.alvo); return x && x.getBoundingClientRect().width ? x : null; };
  const serve = (p, quando) => { try { return !visto.v[p.id] && (p.em || '') === quando && (!p.se || p.se()) ? alvoDe(p) : null; } catch { return null; } };
  const fecha = () => { P = null; $('.guia')?.remove(); };
  const poe = () => { // a luz em volta do botão e o balão ao lado
    const a = alvoDe(P), g = $('.guia'); if (!a || !g) return fecha();
    const q = app.getBoundingClientRect(), r = a.getBoundingClientRect(), f = 6, x = Math.max(4, r.left - q.left - f), y = Math.max(4, r.top - q.top - f), w = Math.min(q.width - 4 - x, r.width + 2 * f), h = r.height + 2 * f, luz = $('.luz', g), b = $('.balao', g), embaixo = y + h / 2 < q.height * 0.5;
    luz.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
    const bw = Math.min(340, q.width - 24), bx = Math.max(12, Math.min(q.width - bw - 12, x + w / 2 - bw / 2)); b.style.cssText = `left:${bx}px;width:${bw}px;${embaixo ? `top:${y + h + 16}px` : `bottom:${q.height - y + 16}px`};--p:${Math.max(22, Math.min(bw - 22, x + w / 2 - bx))}px`; b.classList.toggle('sobe', embaixo);
    P.caixa = [r.left - f, r.top - f, r.right + f, r.bottom + f];
  };
  /** Procura o próximo botão que ainda não foi explicado e aparece agora. */
  const olha = (quando = '') => {
    if (P) { if (alvoDe(P) && ((P.em || '') || P.se?.())) return poe(); fecha(); }
    if ((quieta && !quando) || visto.fora || I || $('.veu') || (!quando && (!K.J || K.ocupado || !$('.arena')))) return;
    const p = PASSOS.find((x) => serve(x, quando)); if (!p) return;
    P = p; app.insertAdjacentHTML('beforeend', `<div class="guia ${p.toca ? 'toca' : ''}"><div class="luz"></div><div class="balao" role="dialog" aria-live="polite"><p>${p.texto()}</p><div><button data-g="fora">Pular tutorial</button>${p.toca ? '' : '<button class="bt mini" data-g="ok">Entendi</button>'}</div></div></div>`); poe();
  };
  const passou = () => { const p = P; viu(p.id); fecha(); return p; };
  app.addEventListener('click', (ev) => {
    if (!P || !ev.target.closest('.guia')) return; ev.stopImmediatePropagation(); ev.preventDefault();
    const g = ev.target.closest('[data-g]')?.dataset.g;
    if (g === 'fora') { visto.fora = true; salva(); fecha(); window.Som.play('toque'); return; }
    const [a, b, c, d] = P.caixa, dentro = ev.clientX >= a && ev.clientX <= c && ev.clientY >= b && ev.clientY <= d;
    if (P.toca && dentro) { const x = alvoDe(P); passou(); x?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); setTimeout(() => olha(), 60); return; }
    if (P.firme) { const l = $('.guia .balao'); l.classList.remove('chama'); void l.offsetWidth; l.classList.add('chama'); return; }
    if (ev.target.closest('.balao') && !g) return;
    const p = passou(); window.Som.play('toque'); if (!p.em) olha();
  }, true);
  addEventListener('resize', () => { if (P) poe(); });

  /* ─── 3. a ajuda ─── */
  const LINHAS = {
    sozinho: [
      ['<b>+</b>', 'Mandar companhia', 'Ataca a terra aberta. Se ela já é sua, fica de guarda.'], ['<b>−</b>', 'Tirar companhia', 'Traz de volta uma que você mandou.'], ['<b class="t">Pronto</b>', '', 'Fecha a terra e volta para o mapa.'],
      [ic('lua'), 'Anoitecer', 'Termina o seu dia. As batalhas acontecem.', 'azul'], ['<img src="img/c-espias.webp" alt="">', 'Cartas', 'Um poder especial. Toque para usar e toque de novo para devolver. Vale uma por noite.'],
      [ic('mao'), 'Aliança', 'Oferece a mão a outra igreja. Se ela também oferecer, vocês somam força. A partir da batalha 4.'], ['<b class="t">Granizo</b>', 'Faixa branca no alto', 'A regra diferente de hoje e a de amanhã. A partir da batalha 5.'],
    ],
    vivo: [
      ['<b class="t">Mandar</b>', 'Mandar minha companhia', 'Faz a sua jogada da noite: ataca a terra aberta ou defende uma da sua igreja.'], ['<b class="t">Mudar</b>', 'Mudar para cá', 'Troca a sua jogada para outra terra. Vale até a hora do resultado.'],
      ['<b class="t">Plano</b>', '', 'A jogada de cada um da sua igreja. A outra igreja não vê.'], ['<img src="img/c-espias.webp" alt="">', 'Cartas', 'Um poder especial, da igreja toda. Uma por noite, três na semana, sem repetir.'],
      ['<b class="t">Granizo</b>', 'Faixa branca no alto', 'A regra diferente de hoje e a de amanhã.'],
    ],
    capa: [['<b class="t">Ao vivo</b>', 'Minha igreja, ao vivo', 'A sua igreja contra outra, durante uma semana.'], ['<b class="t">5 x 5</b>', 'Entre nós, 5 contra 5', 'Jovens da mesma igreja. Entre na lista: com 10, os times são sorteados e a partida começa.'], ['<b class="t">Treinar</b>', 'Treinar sozinho', 'Dez batalhas contra o computador, da mais fácil à mais difícil.']],
    lider: [['<b class="t">Semana</b>', 'Recomeça sozinho toda semana', 'Só a liderança vê, dentro de Plano. Ligado, a próxima semana começa sozinha com as mesmas igrejas.']],
    todos: [['<img src="img/c-cordao.webp" alt="">', 'Posto', 'Jogar dá honra, mesmo quando você perde. Com ela você sobe de Espia até General, e cada posto libera uma carta.'], ['<b class="t">Pular</b>', '', 'Durante a noite, vai direto ao resultado.'], [ic('som'), 'Som', 'Liga e desliga a música e os sons.'], [ic('volta'), 'Voltar', 'Sai do mapa. O jogo fica guardado.'], [ic('ajuda'), 'Ajuda', 'Abre esta explicação.']],
  };
  const modo = () => (K.J ? (vivo() ? 'vivo' : 'sozinho') : 'inicio');
  const veu = (dentro) => { fecha(); app.querySelectorAll('.veu').forEach((v) => v.remove()); app.insertAdjacentHTML('beforeend', `<div class="veu" data-a="fecha">${dentro}</div>`); };
  const ajuda = () => veu(`<div class="aviso" role="dialog" aria-label="Como se joga"><h2>Como se joga</h2><button class="bt" data-a="guiaTelas">Como funciona</button><button class="bt claro" data-a="guiaBotoes">O que faz cada botão</button><button class="bt claro" data-a="guiaDeNovo">Ver o passo a passo de novo</button><button class="bt mini claro so" data-a="fecha">Fechar</button></div>`);
  const linha = ([marca, nome, texto, cor = '']) => `<li><span class="marca ${cor}">${marca}</span><p>${nome ? `<b>${nome}.</b> ` : ''}${texto}</p></li>`;
  const botoes = () => {
    const m = modo(), temVivo = K.temVivo, grupos = m === 'sozinho' ? [['', LINHAS.sozinho]] : m === 'vivo' ? [['', LINHAS.vivo]] : [...(temVivo ? [['No início', LINHAS.capa]] : []), ['Treinar sozinho', LINHAS.sozinho], ...(temVivo ? [['Com a igreja', LINHAS.vivo]] : [])];
    if (m === 'vivo' && window.Vivo.V?.leader) grupos.push(['', LINHAS.lider]);
    veu(`<div class="aviso alto" role="dialog" aria-label="O que faz cada botão"><h2>O que faz cada botão</h2><div class="lista">${grupos.map(([t, l]) => `${t ? `<h3>${t}</h3>` : ''}<ul>${l.map(linha).join('')}</ul>`).join('').replace(/da sua igreja/g, m === 'vivo' ? window.Vivo.da() : 'da sua igreja').replace(/da igreja toda/g, m === 'vivo' && window.Vivo.P ? 'do time todo' : 'da igreja toda').replace(/A outra igreja/g, m === 'vivo' ? window.Vivo.O() : 'A outra igreja')}${m === 'inicio' ? '<h3>Em todos</h3>' : ''}<ul>${LINHAS.todos.filter((l) => l[1] !== 'Posto' || m !== 'vivo' || !window.Vivo.P).map(linha).join('')}</ul></div><button class="bt" data-a="fecha">Entendi</button></div>`);
  };
  const A = {
    ajuda, guiaBotoes: botoes,
    guiaTelas: async () => { const m = modo(); await telasDe(m === 'vivo' ? (window.Vivo.P ? 'partida' : 'vivo') : 'sozinho'); olha(); },
    guiaDeNovo: () => { const t = visto.v; visto.fora = false; visto.v = Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith('telas-') && K.J)); salva(); if (K.J) { $('.veu')?.remove(); K.fecha(); K.pinta(); return olha(); } veu('<div class="aviso" role="dialog"><h2>Tudo certo</h2><p>O passo a passo aparece na próxima vez que você abrir o mapa.</p><button class="bt" data-a="fecha">Entendi</button></div>'); },
    telaPassa: () => { if (I.i === I.lista.length - 1) return I.pronto(); I.i++; pintaTela(); }, telaVolta: () => { I.i = Math.max(0, I.i - 1); pintaTela(); },
  };
  return { A, olha, fecha, telas: telasDe, falta: (m) => !visto.v['telas-' + m], get on() { return !!P; }, set quieta(x) { quieta = x; if (x) fecha(); } };
};
