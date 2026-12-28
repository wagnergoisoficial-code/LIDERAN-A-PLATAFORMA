// Duelo ao vivo: cada jovem no próprio celular, somando para a igreja dele.
// O servidor manda no relógio e nas respostas (api/src/modules/games/duel.service.js); aqui só se mostra e se toca.
window.AoVivo = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app'), { mascote, monte, lugar, COR } = Desenho;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const naFourux = location.pathname.startsWith('/jogos/');
  const SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="#1b1035" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7l7 7"/></svg>';

  let on = false;        // esta tela está aberta
  let L = null;          // a entrada: igreja, adversárias e desafios abertos
  let V = null;          // o duelo, como o servidor mostrou da última vez
  let tela = '';         // o que está desenhado agora (só redesenha quando muda)
  let lugarAtual = '';   // a tela, sem os detalhes: entrada, espera, pergunta 3…
  let fim = 0;           // quando a fase atual acaba, no relógio deste celular
  let vez = 0;           // cada pedido novo invalida as respostas dos antigos
  let relogio = 0, bip = 0, raf = 0;
  let escolha = { rival: '', nivel: 0 };
  let ordem = [];        // linha do tempo: a ordem tocada até agora
  let enviada = null;    // { index, choice }: resposta a caminho do servidor
  let falhas = 0, trava = null;

  /* ─── servidor ─── */
  const token = () => { try { return localStorage.getItem('auth_token'); } catch { return null; } };
  const pede = async (caminho = '', corpo) => {
    let r;
    try {
      r = await fetch(`/api/games/duel${caminho}`, {
        method: corpo ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token() || ''}`, 'X-Idioma': IDIOMA },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      });
    } catch { throw { rede: true, message: tr('Sem internet. Tentando de novo…') }; }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw { status: r.status, rede: r.status >= 500 || r.status === 429, message: j?.message || tr('Não deu certo. Tente de novo.') };
    return j.data;
  };
  const doDuelo = (acao = '') => `/${encodeURIComponent(V.id)}${acao}`;

  const aviso = (texto) => {
    let a = $('.aviso', app);
    if (!texto) return a?.remove();
    if (!a) { a = document.createElement('div'); a.className = 'aviso'; a.setAttribute('role', 'status'); app.append(a); }
    a.textContent = texto;
  };
  const avisa = (texto) => { aviso(texto); setTimeout(() => { if ($('.aviso', app)?.textContent === texto) aviso(''); }, 3500); };

  /* ─── ritmo: quando perguntar de novo ─── */
  const espera = () => {
    if (!V) return 4000;
    const resta = fim - performance.now();
    const base = V.phase === 'espera' ? 2000 : V.phase === 'pergunta' || V.phase === 'fechando' ? (V.mine || V.monte.lv === 10 || !V.side ? 1200 : 3000) : 4000;
    // Um pouco depois de a fase acabar, e não todos os celulares no mesmo instante
    return V.phase === 'espera' ? base : Math.max(150, Math.min(base, resta + 60 + Math.random() * 200));
  };
  const marca = (ms = espera()) => { clearTimeout(relogio); if (on && V?.phase !== 'fim') relogio = setTimeout(atualiza, ms); };
  const voltou = () => { if (falhas) { falhas = 0; aviso(''); } };
  // "UMADBRÁS Sede" x "UMADBRÁS Waterbury": na partida aparece só o que muda, que cabe na tela
  const encurta = (a, b) => {
    const x = a.split(' '), y = b.split(' ');
    while (x.length > 1 && y.length > 1 && x[0].toLowerCase() === y[0].toLowerCase()) { x.shift(); y.shift(); }
    return [x.join(' '), y.join(' ')];
  };
  const recebe = (v) => {
    voltou();
    if (v.b) [v.a.name, v.b.name] = encurta(v.a.name, v.b.name);
    V = v; fim = performance.now() + v.left;
    if (enviada && (v.mine || v.index !== enviada.index || !['pergunta', 'fechando'].includes(v.phase))) enviada = null;
    pinta(); marca();
  };
  const atualiza = async () => {
    const n = ++vez, id = V?.id;
    try {
      const d = await pede(id ? doDuelo() : '');
      if (!on || n !== vez) return;
      if (id) return recebe(d);
      voltou(); L = d; pinta(); marca();
    } catch (e) { if (on && n === vez) falhou(e); }
  };
  const falhou = (e) => {
    if (e.status === 401 || e.status === 403) return semConta(e.status === 401 ? tr('Entre na sua conta da Fourux para jogar ao vivo.') : e.message, e.status === 401);
    if (e.status === 404 && V) { V = null; entrada(); return avisa(tr('Este duelo foi cancelado.')); }
    falhas += 1; aviso(e.message); marca(Math.min(8000, 1000 * 2 ** Math.min(3, falhas)));
  };
  /** Um toque que muda algo no servidor (criar, entrar, começar…). */
  const faz = async (caminho, corpo) => {
    if (trava) return null;
    clearTimeout(relogio); vez += 1; trava = true;
    try { return await pede(caminho, corpo); } catch (e) { if (e.status === 401) falhou(e); else avisa(e.message); marca(1500); return null; } finally { trava = null; }
  };

  /* ─── telas ─── */
  const barra = (titulo, acao = 'entrada') => `<div class="barra"><button class="redondo" data-v="${acao}" aria-label="${tr('Voltar')}">${SETA}</button><h2>${titulo}</h2>${window.__duelo.btSom()}</div>`;
  const semConta = (texto, login) => {
    clearTimeout(relogio); tela = 'conta'; lugarAtual = '';
    app.innerHTML = `<section class="tela painel"><div class="dentro">${barra(tr('Duelo ao vivo'), 'sai')}<p class="recado">${esc(texto)}</p>${login ? `<a class="bt" href="/login">${tr('Entrar##conta')}</a>` : ''}</div></section>`;
  };

  const lado = (t) => t ? `<div class="mini">${mascote(t.mascot, 'feliz')}<b>${esc(t.name)}</b><small>${t.players === 1 ? tr('{0} jovem', t.players) : tr('{0} jovens', t.players)}</small></div>` : `<div class="mini vazio"><b>?</b><small>${tr('Qualquer igreja')}</small></div>`;
  const T = {
    entrada() {
      const p = L.prize, niveis = [{ lv: 0, name: tr('Subir os 10 montes'), kind: tr('10 perguntas, do fácil ao dificílimo') }, ...L.montes.map((m) => ({ ...m, name: `${m.lv}. ${m.name}` }))];
      const rivais = [{ id: '', name: tr('Qualquer igreja') }, ...L.rivals];
      return `<section class="tela painel"><div class="dentro">${barra(tr('Duelo ao vivo'), 'sai')}
        ${!L.team ? `<p class="recado">${tr('Para jogar, escolha a sua igreja no placar, no início da Fourux. Enquanto isso, você pode assistir.')}</p><a class="bt" href="/">${tr('Escolher a minha igreja')}</a>`
    : `<p class="recado">${tr('Você joga por <strong>{0}</strong>. Jogar até o fim vale {1} pontos para a sua igreja, e vencer vale mais {2}.', esc(L.team.name), p.play, p.win)}</p>`}
        ${L.open.length ? `<div class="barra"><h2>${tr('Desafios abertos')}</h2></div><div class="desafios">${L.open.map((d) => `<button class="desafio" data-v="${d.mine || !d.forMe ? 'abre' : 'entra'}" data-id="${esc(d.id)}"><div class="contra">${lado(d.a)}<i>${tr('x')}</i>${lado(d.b)}</div><span><em class="${d.live ? 'vivo' : ''}">${d.live ? tr('Acontecendo agora') : tr('Esperando jogadores')}</em><strong>${d.mine ? tr('Voltar##duelo') : d.forMe ? tr('Entrar##duelo') : tr('Assistir')}</strong></span></button>`).join('')}</div>` : ''}
        ${L.team ? `<div class="barra"><h2>${tr('Desafiar')}</h2></div>
        <div class="fichas" role="group" aria-label="${tr('Contra quem')}">${rivais.map((r) => `<button class="ficha" data-v="rival" data-id="${esc(r.id)}" aria-pressed="${escolha.rival === r.id}">${esc(r.name)}</button>`).join('')}</div>
        <label class="escolhe">${tr('Monte')}<select id="nivel">${niveis.map((m) => `<option value="${m.lv}" ${escolha.nivel === m.lv ? 'selected' : ''}>${esc(m.name)}${m.lv ? ': ' + esc(m.kind) : ''}</option>`).join('')}</select></label>
        <button class="bt" data-v="cria">${tr('Criar o desafio')}</button>` : ''}
        <p class="credito">${tr('Versículos da Bíblia Livre, © Diego Santos, Mario Sérgio e Marco Teles, licença Creative Commons Atribuição 3.0 Brasil.')}</p></div></section>`;
    },
    espera() {
      const grupo = (t, s) => `<div class="grupo ${s}">${t ? `<div class="cab">${mascote(t.mascot, 'feliz')}<b>${esc(t.name)}</b><i>${t.players.length}</i></div><p>${t.players.length ? t.players.map((p) => `<span class="${p.me ? 'eu' : ''} ${p.away ? 'longe' : ''}">${esc(p.name)}</span>`).join('') : tr('Ninguém entrou ainda.')}</p>` : `<div class="cab"><b>${tr('Qualquer igreja')}</b></div><p>${tr('A primeira igreja que entrar vira a adversária.')}</p>`}</div>`;
      return `<section class="tela painel"><div class="dentro">${barra(V.level ? tr('Um monte') : tr('Subida completa'), V.side && !V.host ? 'desiste' : 'entrada')}
        ${grupo(V.a, 'a')}<div class="versus">${tr('x')}</div>${grupo(V.b, 'b')}
        ${V.canStart ? `<button class="bt" data-v="comeca">${tr('Começar o duelo')}</button>`
    : `<p class="recado">${V.host ? tr('Falta alguém da outra igreja entrar. Chame pelo grupo!') : V.side ? tr('Quem criou o desafio dá a largada.') : V.canJoin ? tr('Entre para jogar pela sua igreja.') : tr('Você está assistindo.')}</p>`}
        ${V.canJoin ? `<button class="bt" data-v="entra">${tr('Entrar##duelo')}</button>` : ''}
        <button class="bt claro" data-v="chama">${tr('Chamar a galera')}</button>
        ${V.host ? `<button class="bt claro" data-v="desiste">${tr('Cancelar o desafio')}</button>` : ''}</div></section>`;
    },
    largada() { return `<section class="tela inicio">${monte(1, { a: V.a.mascot, b: V.b.mascot, pa: 0.5, pb: 0.5, ma: 'feliz', mb: 'feliz', big: 1, tam: 1.5, encaixe: 'meet' })}<div class="conta"><span></span></div></section>`; },
    monte() {
      const m = V.monte;
      return `<section class="tela entrada" style="--chao:${COR[m.lv][6]}"><div class="vista">${monte(m.lv, { a: V.a.mascot, b: V.b.mascot, big: 1, tam: 1.7, encaixe: 'meet' })}${placar()}</div>
        <div class="cartao"><span class="selo">${tr('Pergunta {0} de {1}', V.index + 1, V.total)}</span><h2>${esc(m.name)}</h2><h3>${esc(m.kind)}</h3>
        <p><strong>${tr('Acerto vale {0}, e até {1} a mais se for rápido.', m.worth, m.worth / 2)}</strong> ${m.penalty ? tr('Errar tira {0}. Quem não responde não perde.', m.penalty) : tr('Errar não tira pontos.')}</p></div></section>`;
    },
    pergunta() {
      return `<section class="tela vivo" style="--ceu:${COR[V.monte.lv][5]}">${monte(V.monte.lv, { big: 1 })}${placar()}
        <div class="meio"><span class="vale">${V.index + 1}/${V.total}</span><div class="tempo"><i></i></div><span class="vale seg"></span></div>
        <div class="corpo">${perguntaHtml()}</div><p class="rodape"></p></section>`;
    },
    resposta() {
      const r = V.reveal, m = V.mine;
      const certa = Array.isArray(r.answer) ? `<ol>${r.answer.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`
        : V.monte.lv === 8 ? `<div class="cert"><s>${esc(r.wrong)}</s> <mark>${esc(r.answer)}</mark></div>`
          : V.monte.lv === 1 ? `<div class="cert"><mark>${r.answer === tr('Certo') ? tr('A frase está certa') : tr('A frase está errada')}</mark></div>` : `<div class="cert"><mark>${esc(r.answer)}</mark></div>`;
      const titulo = !V.side ? tr('Resposta') : !m ? tr('Você não respondeu') : m.ok ? tr('Mais {0}!', m.points) : m.points ? tr('Errou, menos {0}', -m.points) : tr('Errou');
      return `<section class="tela vivo" style="--ceu:${COR[V.monte.lv][5]}">${monte(V.monte.lv, { big: 1 })}${placar()}
        <div class="corpo"><div class="res"><h3 class="${m?.ok ? 'sim' : 'nao'}">${titulo}</h3>${certa}<p>${esc(r.why)}</p><small>${esc(r.ref)}</small></div>
        <div class="acertos">${['a', 'b'].map((s) => `<div class="${s}">${mascote(V[s].mascot, r[s].right ? 'feliz' : 'triste')}<span><b>${tr('{0} de {1}', r[s].right, r[s].answered)}</b>${tr('acertaram')}</span></div>`).join('')}</div></div>
        <div class="meio"><div class="tempo"><i></i></div></div></section>`;
    },
    fim() {
      const r = V.result, w = r.winner, lv = V.monte.lv, nome = w === 'empate' ? '' : V[w].name, pos = (s) => (w === s ? 1 : w === 'empate' ? 0.6 : 0.3), humor = (s) => (w === s || w === 'empate' ? 'feliz' : 'triste');
      const premio = !V.side ? '' : r.prize ? `<p class="premio">${tr('Mais {0} pontos no campeonato!', r.prize)}</p>`
        : `<p class="premio nada">${r.mine.enough ? tr('Você já ganhou todos os pontos de duelo que podia hoje.') : tr('Para ganhar pontos no campeonato, responda pelo menos {0} perguntas.', r.need)}</p>`;
      return `<section class="tela final" style="--chao:${COR[lv][6]}"><div class="vista">${monte(lv, { a: V.a.mascot, b: V.b.mascot, tam: 1.9, encaixe: 'meet', pa: pos('a'), pb: pos('b'), ma: humor('a'), mb: humor('b'), big: 1 })}</div>
        ${w === 'empate' ? '' : `<div class="papel">${Array.from({ length: 46 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#ffd23f', '#e5195f', '#4be39d', '#0b63e5', '#d3a5ff', '#ff9d4d'][i % 6]};animation-delay:-${(i * 0.37) % 3.4}s"></i>`).join('')}</div>`}
        <div class="cartao"><span class="selo">${tr('Fim do duelo')}</span><h2>${w === 'empate' ? tr('Empate!') : tr('{0} venceu!', esc(nome))}</h2>
        <div class="pontos"><span>${V.a.score}</span><span>${V.b.score}</span></div>${premio}
        ${r.best.length ? `<ol class="melhores">${r.best.map((p) => `<li class="${p.side}"><b>${esc(p.name)}</b><span>${p.score}</span></li>`).join('')}</ol>` : ''}
        <div class="dois"><button class="bt" data-v="entrada">${tr('Outro duelo')}</button><button class="bt claro" data-v="sai">${tr('Início')}</button></div></div></section>`;
    },
  };
  const placar = () => `<div class="placar">${['a', 'b'].map((s) => `<div class="pl ${s} ${V.side === s ? 'vez' : ''}">${mascote(V[s].mascot)}<div><span>${esc(V[s].name)}</span><b>${V[s].score}</b></div></div>`).join('')}</div>`;
  const perguntaHtml = () => {
    const q = V.question, lv = V.monte.lv, parado = !V.side;
    const bot = (cls, i, dentro) => `<button class="${cls}" data-r="${i}" ${parado ? 'disabled' : ''}>${dentro}</button>`;
    if (q.type === 'palavra') return `<div class="perg toque"><small>${tr('{0}, Bíblia Livre. Toque na palavra trocada', esc(q.ref))}</small><div class="verso">${q.words.map((w, i) => bot('pal', i, esc(w))).join('')}</div></div>`;
    let corpo;
    if (q.clues) corpo = `<small>${tr('Quem é?')}</small>${Array.from({ length: q.clueCount }, (_, i) => `<span class="pista ${q.clues[i] ? '' : 'oculta'}">${q.clues[i] ? esc(q.clues[i]) : tr('Mais uma pista vem aí')}</span>`).join('')}`;
    else if (q.type === 'ordem') corpo = `<small>${tr('Linha do tempo')}</small><span>${tr('Toque na ordem em que aconteceu, do primeiro ao último.')}</span>`;
    else if (lv === 4) corpo = `<small>${tr('Complete o versículo (Bíblia Livre)')}</small><span>“${esc(q.text).replace('___', '<span class="falta"></span>')}”</span>`;
    else if (lv === 3 || lv === 7) corpo = `<small>${tr('{0} (Bíblia Livre)', esc(V.monte.kind))}</small><span>“${esc(q.text)}”</span>`;
    else corpo = `<small>${esc(V.monte.kind)}</small><span>${esc(q.text)}</span>`;
    return `<div class="perg">${corpo}</div><div class="ops">${q.options.map((o, i) => bot('op', i, `${q.type === 'ordem' ? '<u></u>' : ''}<span>${esc(o)}</span>`)).join('')}</div>`;
  };

  // Letra do maior tamanho que couber
  const cabe = () => {
    const c = $('.vivo .corpo', app); if (!c) return;
    for (let f = Math.min(34, Math.max(22, c.clientWidth / 15)); f > 12; f -= 0.5) {
      c.style.setProperty('--fs', f + 'px');
      if (c.scrollHeight <= c.clientHeight + 1 && $$('.perg,.op,.res', c).every((k) => k.scrollHeight <= k.clientHeight + 2 && k.scrollWidth <= k.clientWidth + 2)) break;
    }
  };

  /* ─── desenhar só o que mudou ─── */
  const minha = () => (V.mine && ['pergunta', 'fechando'].includes(V.phase) ? V.mine.choice : enviada?.index === V.index ? enviada.choice : null);
  const pinta = () => {
    if (!on) return;
    const fase = !V ? 'entrada' : V.phase === 'fechando' ? 'pergunta' : V.phase;
    const chave = !V ? `entrada:${JSON.stringify(L)}` : fase === 'espera' ? `espera:${JSON.stringify([V.a, V.b, V.canStart, V.canJoin, V.side])}` : `${fase}:${V.id}:${V.index}:${fase === 'pergunta' ? V.question.clues?.length || 0 : ''}`;
    if (chave !== tela) {
      const base = !V ? 'entrada' : fase === 'espera' ? `espera:${V.id}` : `${fase}:${V.id}:${V.index}`;
      const nova = base !== lugarAtual;
      // Escolhendo o monte: não troca a lista debaixo do dedo
      if (!V && tela.startsWith('entrada') && document.activeElement?.id === 'nivel') return;
      const rola = $('.painel', app)?.scrollTop || 0, nota = $('.aviso', app)?.textContent;
      tela = chave; lugarAtual = base;
      app.innerHTML = T[fase]();
      if (nota) aviso(nota);
      if ($('.painel', app) && !nova) $('.painel', app).scrollTop = rola;
      if (nova) chegou(fase); else if (fase === 'pergunta' && V.question.clues) { Som.play('pista'); $$('.pista:not(.oculta)', app).at(-1)?.classList.add('nova'); }
      cabe();
    }
    if (fase === 'pergunta') resposta();
    anda();
  };
  const chegou = (fase) => {
    if (fase === 'entrada' || fase === 'espera') return Som.music(0);
    if (fase === 'largada') { bip = 0; return Som.music(1); }
    if (fase === 'monte') {
      ordem = []; Som.music(V.monte.lv); Som.play('monte', 0.1);
      const maior = Math.max(60, V.a.score, V.b.score), onde = (t) => Math.min(0.92, (V.index / V.total) * 0.35 + (t.score / maior) * 0.5 * Math.min(1, V.index / 3)), g = $$('.sobe', app);
      setTimeout(() => ['a', 'b'].forEach((s, i) => { if (!g[i]) return; const [x, y] = lugar(V.monte.lv, i, V.level ? V.index / V.total : onde(V[s])); g[i].style.transform = `translate(${x}px,${y}px)`; }), 250);
      return undefined;
    }
    if (fase === 'pergunta') { bip = 0; if (V.index !== enviada?.index) ordem = []; return Som.play('vai'); }
    if (fase === 'resposta') return Som.play(!V.side ? 'pista' : V.mine?.ok ? 'certo' : V.mine ? 'errado' : 'ninguem');
    if (fase === 'fim') { Som.music(0); acorda(false); return Som.play(!V.side || V.result.winner === V.side || V.result.winner === 'empate' ? 'vitoria' : 'ninguem', 0.1); }
    return undefined;
  };
  /** Marca o que foi tocado e diz quantos já responderam. */
  const resposta = () => {
    const c = minha(), ja = c !== null, seq = Array.isArray(c) ? c : V.question.type === 'ordem' ? ordem : null;
    $$('[data-r]', app).forEach((b) => {
      const i = +b.dataset.r, sel = seq ? seq.includes(i) : c === i;
      b.classList.toggle('sel', sel); b.classList.toggle('apaga', ja && !sel);
      if (seq) $('u', b).textContent = sel ? seq.indexOf(i) + 1 : '';
    });
    const todos = [...V.a.players, ...V.b.players].filter((p) => !p.away || p.answered), n = todos.filter((p) => p.answered).length;
    $('.rodape', app).textContent = !V.side ? tr('Você está assistindo. {0} de {1} já responderam.', n, todos.length) : ja ? tr('Resposta enviada. {0} de {1} já responderam.', n, todos.length) : V.question.type === 'ordem' ? tr('O 4º toque envia a resposta.') : V.monte.penalty ? tr('Errar tira {0}. Na dúvida, dá para não responder.', V.monte.penalty) : tr('Quem responde mais rápido ganha mais.');
  };
  // Barra do tempo, contagem e tique-taque
  const anda = () => {
    cancelAnimationFrame(raf);
    if (!on || !V || ['espera', 'fim'].includes(V.phase)) return;
    const resta = Math.max(0, fim - performance.now()), seg = Math.ceil(resta / 1000);
    const barraTempo = $('.tempo i', app);
    if (barraTempo) barraTempo.style.transform = `scaleX(${V.phase === 'fechando' ? 0 : Math.min(1, resta / V.phaseTotal)})`;
    if (V.phase === 'largada') { const n = $('.conta span', app), t = seg > 3 ? tr('Já!') : String(seg || ''); if (n && bip !== seg) { bip = seg; n.outerHTML = `<span>${seg > 3 ? tr('Vai começar') : t}</span>`; if (seg <= 3 && seg) Som.play('conta'); $('.conta', app).classList.toggle('texto', seg > 3); } }
    if (V.phase === 'pergunta') {
      const s = $('.seg', app); if (s) s.textContent = seg;
      if (seg <= 5 && seg && bip !== seg) { bip = seg; $('.tempo', app)?.classList.add('fim'); if (minha() === null && V.side) Som.play('relogio'); }
    }
    raf = requestAnimationFrame(anda);
  };

  /* ─── toques ─── */
  const responde = async (choice) => {
    const index = V.index, id = V.id;
    enviada = { index, choice }; Som.play('escolhe'); resposta();
    for (let n = 0; n < 6; n += 1) {
      clearTimeout(relogio); const m = ++vez;
      try {
        const v = await pede(doDuelo('/answer'), { index, choice });
        if (on && m === vez) recebe(v);
        return;
      } catch (e) {
        if (!on || V?.id !== id || V.index !== index) return;
        if (!e.rede) { if (!/já respondeu|already answered/.test(e.message)) { enviada = null; avisa(e.message); } return void atualiza(); }
        aviso(e.message);
        await new Promise((ok) => setTimeout(ok, 700));
        if (performance.now() > fim + 900) { enviada = null; return void atualiza(); }
      }
    }
    enviada = null; atualiza();
  };
  const toca = (i) => {
    if (!V?.side || V.phase !== 'pergunta' || minha() !== null || performance.now() > fim) return;
    if (V.question.type !== 'ordem') return void responde(i);
    const at = ordem.indexOf(i);
    if (at >= 0) { ordem.splice(at); Som.play('desfaz'); } else { ordem.push(i); if (ordem.length === 4) return void responde([...ordem]); Som.play('escolhe'); }
    resposta();
  };
  let tranca = null; // a tela não apaga durante o duelo
  const acorda = async (liga) => { try { if (liga && !tranca) { tranca = await navigator.wakeLock?.request('screen') || null; tranca?.addEventListener('release', () => { tranca = null; }); } else if (!liga) { await tranca?.release(); tranca = null; } } catch { /* sem suporte */ } };

  const mostra = (v) => { try { history.replaceState(null, '', `?d=${encodeURIComponent(v.id)}`); } catch {} acorda(true); recebe(v); };
  const entrada = () => { V = null; tela = ''; lugarAtual = ''; enviada = null; try { history.replaceState(null, '', location.pathname); } catch {} acorda(false); if (L) pinta(); else carregando(); atualiza(); };
  const carregando = () => { app.innerHTML = `<section class="tela painel"><div class="dentro">${barra(tr('Duelo ao vivo'), 'sai')}<p class="recado">${tr('Abrindo…')}</p></div></section>`; };
  const B = {
    entrada,
    sai() { on = false; clearTimeout(relogio); cancelAnimationFrame(raf); vez += 1; V = null; tela = ''; lugarAtual = ''; acorda(false); try { history.replaceState(null, '', location.pathname); } catch {} window.__duelo.vai('inicio'); },
    rival(b) { escolha.rival = b.dataset.id; $$('.ficha', app).forEach((x) => x.setAttribute('aria-pressed', x === b)); },
    async cria() { const v = await faz('', { rivalId: escolha.rival || null, level: escolha.nivel }); if (v) mostra(v); },
    async abre(b) { V = { id: b.dataset.id, phase: 'espera' }; const v = await faz(doDuelo()).catch(() => null); if (v) mostra(v); else entrada(); },
    async entra(b) { const id = b.dataset.id || V.id; const antes = V; V = { id, phase: 'espera' }; const v = await faz(doDuelo('/join'), {}); if (v) return mostra(v); V = antes; if (!antes) entrada(); return undefined; },
    async comeca() { const v = await faz(doDuelo('/start'), {}); if (v) recebe(v); },
    async desiste() { const v = await faz(doDuelo('/leave'), {}); if (!v) return; if (v.left) { L = null; entrada(); } else atualiza(); },
    async chama() {
      const url = `${location.origin}${location.pathname}?d=${encodeURIComponent(V.id)}`, eu = V.side === 'b' ? V.b : V.a, outro = V.side === 'b' ? V.a : V.b;
      const text = tr('{0} x {1}: vem para o Duelo de igrejas na Fourux!', eu.name, outro ? outro.name : tr('qualquer igreja'));
      try { if (navigator.share) await navigator.share({ title: tr('Duelo de igrejas'), text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); avisa(tr('Link copiado. Cole no grupo da sua igreja.')); } } catch (e) { if (e?.name !== 'AbortError') avisa(url); }
    },
  };
  app.addEventListener('pointerdown', (e) => { const b = on && e.target.closest('[data-r]'); if (b && !b.disabled) toca(+b.dataset.r); });
  app.addEventListener('click', (e) => {
    if (!on) return;
    const r = e.target.closest('[data-r]'); if (r) { if (e.detail === 0 && !r.disabled) toca(+r.dataset.r); return; }
    const b = e.target.closest('[data-v]'); if (!b) return;
    Som.wake(); Som.play('toque'); B[b.dataset.v](b);
  });
  app.addEventListener('change', (e) => { if (on && e.target.id === 'nivel') { escolha.nivel = +e.target.value; e.target.blur(); } });
  addEventListener('resize', () => on && cabe());
  document.addEventListener('visibilitychange', () => { if (on && !document.hidden) { if (V && V.phase !== 'fim' && V.phase !== 'espera') acorda(true); atualiza(); } });

  const abre = (id) => {
    on = true; tela = ''; lugarAtual = ''; L = null; V = null;
    if (!token()) return semConta(tr('Entre na sua conta da Fourux para jogar ao vivo.'), true);
    if (!id) return entrada();
    V = { id, phase: 'espera' }; carregando();
    // Veio pelo link: entra direto; se não for da igreja dele, assiste
    pede(doDuelo()).then((v) => (v.canJoin && !v.side ? pede(doDuelo('/join'), {}).catch(() => v) : v)).then((v) => on && mostra(v)).catch((e) => on && falhou(e));
    return undefined;
  };
  return { abre, naFourux, get V() { return V; }, get on() { return on; }, cabe };
})();
