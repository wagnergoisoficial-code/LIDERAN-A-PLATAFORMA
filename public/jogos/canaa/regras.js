// Conquista de Canaã: as regras, iguais no celular, na simulação e no servidor da Fourux. Sem tela e sem sorte:
// a mesma noite, com as mesmas jogadas, dá sempre o mesmo resultado.
//
// A regra que resume tudo: quem manda mais força para um lugar fica com ele. Empate não muda nada.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./mapa'));
  else raiz.Regras = fabrica(raiz.Mapa);
})(typeof self !== 'undefined' ? self : this, function (Mapa) {
  const T = Mapa.TERRAS;
  const COMPANHIA = 10;        // força de uma companhia
  const EXERCITO = 4;          // companhias por noite, para qualquer igreja
  const MURO_NOVO = 5;         // muralha de uma terra que acabou de mudar de dono
  const MURO_NOITE = 5;        // quanto a muralha se refaz numa noite sem ataque
  const CASA = 2;              // todo acampamento vale o mesmo, não importa onde fica
  const DAVI_DIA = 3;          // desde este dia, quem está em último recebe uma companhia a mais
  const FINAL = 2;             // as últimas noites valem o dobro
  const ORIENTE = new Set(['bas', 'gil', 'suc', 'hes', 'dib', 'moa']);

  const CARTAS = {
    espias: { nome: 'Espias', ref: 'Josué 2', texto: 'Mostra quem vai agir nesta terra e nas vizinhas, antes da noite.' },
    trombetas: { nome: 'Trombetas', ref: 'Josué 6', texto: 'A companhia vale por duas contra muralha de 15 ou mais.' },
    emboscada: { nome: 'Emboscada', ref: 'Josué 8', texto: 'A companhia vale por três, se o adversário deixou a terra sem defesa.' },
    cordao: { nome: 'Cordão vermelho', ref: 'Josué 2:18', texto: 'A companhia vale por duas ao defender uma terra sua.' },
    marcha: { nome: 'Marcha da noite', ref: 'Josué 10:9', texto: 'Ataca uma terra que fica a duas de distância.' },
    sol: { nome: 'Sol parado', ref: 'Josué 10:13', texto: 'A companhia luta hoje e luta de novo amanhã no mesmo lugar.' },
  };
  const NOTICIAS = {
    calma: { nome: 'Noite calma', texto: 'Nada de diferente nesta noite.' },
    jordao: { nome: 'Jordão cheio', ref: 'Josué 3:15', texto: 'Quem precisar atravessar o rio para atacar vale metade.' },
    granizo: { nome: 'Chuva de granizo', ref: 'Josué 10:11', texto: 'Quem defende vale o dobro.' },
    colheita: { nome: 'Colheita', ref: 'Josué 5:12', texto: 'A terra marcada dá 3 estrelas a mais nesta noite.' },
  };

  // Postos: cada um libera uma carta. É mais escolha, não mais força: continua valendo uma carta por noite.
  const POSTOS = [
    { nome: 'Espia', honra: 0, carta: 'espias' },
    { nome: 'Sentinela', honra: 15, carta: 'cordao' },
    { nome: 'Guerreiro', honra: 35, carta: 'trombetas' },
    { nome: 'Capitão', honra: 60, carta: 'emboscada' },
    { nome: 'Comandante', honra: 90, carta: 'marcha' },
    { nome: 'General', honra: 120, carta: 'sol' },
  ];
  const posto = (honra) => { let i = 0; while (POSTOS[i + 1] && honra >= POSTOS[i + 1].honra) i++; return i; };
  const cartasDo = (p) => POSTOS.slice(0, p + 1).map((x) => x.carta);

  const clone = (x) => JSON.parse(JSON.stringify(x));
  /** Sorteio com semente: a partida pode ser repetida igualzinha. */
  const sorteio = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  const vizinhas = (e, t) => T[t].viz.filter((v) => e.terras[v]);
  const dasTerras = (e, s) => Object.keys(e.terras).filter((t) => e.terras[t].o === s);
  const estrelas = (e, t) => (e.terras[t].casa ? CASA : T[t].v) + (e.noticia.tipo === 'colheita' && e.noticia.terra === t ? 3 : 0);
  const muroCheio = (e, t) => (e.terras[t].casa ? 99 : T[t].w);
  const finais = (e) => e.regras.final && e.dia > e.dias - FINAL;

  /** De onde sai o ataque: 0 longe demais, 1 vizinha, 0.5 só atravessando o rio (no Jordão cheio). */
  const alcance = (e, s, t, longe) => {
    let melhor = 0;
    for (const v of vizinhas(e, t)) {
      let tem = e.terras[v].o === s;
      if (!tem && longe) tem = vizinhas(e, v).some((w) => w !== t && e.terras[w].o === s);
      if (tem) melhor = Math.max(melhor, e.noticia.tipo === 'jordao' && ORIENTE.has(v) !== ORIENTE.has(t) ? 0.5 : 1);
    }
    return melhor;
  };
  /** A jogada vale? Defender uma terra sua ou atacar uma vizinha. O acampamento de ninguém é tomado. */
  const podeIr = (e, s, t, carta) => {
    const L = e.terras[t];
    if (!L || L.casa) return false;
    return L.o === s || alcance(e, s, t, carta === 'marcha') > 0;
  };

  const ultimo = (e) => {
    const min = Math.min(...e.lados.map((l) => l.pts)), quem = e.lados.map((l, i) => i).filter((i) => e.lados[i].pts === min);
    return quem.length === 1 ? quem[0] : -1;
  };
  /** Quantas companhias a igreja tem hoje, e por quê. */
  const exercito = (e, s) => {
    const mais = [];
    if (e.regras.arca && e.terras.sil?.o === s) mais.push('arca');
    if (e.regras.davi && e.dia >= DAVI_DIA && ultimo(e) === s) mais.push('davi');
    return { total: (e.lados[s].exercito ?? EXERCITO) + mais.length, mais };
  };
  /** Na Fourux: 1 jovem já traz 15 de força, cada um a mais traz 5, e com 6 o exército está completo. */
  const forcaDaIgreja = (n) => (n <= 0 ? 0 : Math.min(EXERCITO * COMPANHIA, 15 + 5 * (n - 1)));

  const nova = ({ terras, casas, dias, lados, regras = {}, seed = 1, donos = {} }) => {
    const e = { v: 1, dia: 1, dias, seed, regras, lados: lados.map((l) => ({ ...l, pts: 0 })), terras: {}, sol: [], confia: lados.map(() => lados.map(() => 1)), noticia: { tipo: 'calma' }, amanha: { tipo: 'calma' } };
    for (const t of terras) e.terras[t] = { o: -1, m: T[t].w };
    casas.forEach((t, s) => { e.terras[t] = { o: s, m: 0, casa: true }; });
    for (const [t, s] of Object.entries(donos)) e.terras[t] = { o: s, m: Math.min(T[t].w, 15) };
    e.amanha = noticiaDe(e, 2);
    return e;
  };
  const noticiaDe = (e, dia) => {
    if (!e.regras.noticias || dia < 2 || dia > e.dias) return { tipo: 'calma' };
    const r = sorteio(e.seed * 97 + dia * 7919), x = r();
    if (x < 0.22) return { tipo: 'calma' };
    if (x < 0.44) return { tipo: 'jordao' };
    if (x < 0.62) return { tipo: 'granizo' };
    const alvos = Object.keys(e.terras).filter((t) => !e.terras[t].casa && T[t].v < 3);
    return { tipo: 'colheita', terra: alvos[Math.floor(r() * alvos.length)] };
  };

  /**
   * A noite. ordens: [{ s, t, f, c }] (igreja, terra, força, carta); maos[s]: para quem a igreja s estendeu a mão (-1 ninguém).
   * Devolve { e: estado de amanhã, batalhas, alianca, ganho }. Não mexe no estado recebido.
   */
  const noite = (antes, ordens, maos = []) => {
    const e = clone(antes), n = e.lados.length;
    const aliado = (a, b) => a !== b && a >= 0 && b >= 0 && maos[a] === b && maos[b] === a;
    const todas = [...ordens.filter((o) => podeIr(antes, o.s, o.t, o.c)), ...antes.sol.filter((o) => antes.terras[o.t]).map((o) => ({ ...o, c: 'sol2' }))];
    const porTerra = {};
    for (const o of todas) (porTerra[o.t] ||= []).push(o);
    const batalhas = [];
    for (const t of Object.keys(e.terras)) {
      const L = antes.terras[t], lista = porTerra[t];
      if (L.casa) continue;
      if (!lista) { e.terras[t].m = Math.min(muroCheio(antes, t), L.m + MURO_NOITE); continue; }
      const dono = L.o, forca = Array(n).fill(0), volta = [];
      const guardada = dono >= 0 && lista.some((o) => o.s === dono);
      for (const o of lista) {
        if (o.s !== dono && aliado(o.s, dono)) { volta.push(o.s); continue; } // aliados não se atacam
        let m = 1;
        if (o.s === dono) { if (o.c === 'cordao') m = 2; if (antes.noticia.tipo === 'granizo') m *= 2; }
        else {
          m = alcance(antes, o.s, t, o.c === 'marcha') || 1;
          if (o.c === 'trombetas' && L.m >= 15) m *= 2;
          if (o.c === 'emboscada' && dono >= 0 && !guardada) m *= 3;
        }
        forca[o.s] += o.f * m;
      }
      // Aliados que atacam o mesmo lugar somam; a terra fica com quem mandou mais
      const grupos = [];
      for (let s = 0; s < n; s++) {
        if (s === dono || !forca[s]) continue;
        const g = grupos.find((x) => aliado(x.quem[0], s));
        if (g) { g.quem.push(s); g.forca += forca[s]; } else grupos.push({ quem: [s], forca: forca[s] });
      }
      grupos.sort((a, b) => b.forca - a.forca);
      const defesa = L.m + (dono >= 0 ? forca[dono] : 0), eps = 1e-6;
      const g1 = grupos[0], g2 = grupos[1];
      let novo = dono;
      if (g1 && g1.forca > defesa + eps && !(g2 && g2.forca >= g1.forca - eps)) {
        novo = [...g1.quem].sort((a, b) => forca[b] - forca[a] || antes.lados[a].pts - antes.lados[b].pts || a - b)[0];
        e.terras[t] = { o: novo, m: Math.min(MURO_NOVO, T[t].w) };
      } else if (g1) e.terras[t].m = Math.max(0, L.m - Math.floor(g1.forca / 2)); // a muralha racha
      else e.terras[t].m = Math.min(muroCheio(antes, t), L.m + MURO_NOITE);
      batalhas.push({ t, dono, novo, muro: L.m, forca, defesa, grupos: grupos.map((g) => ({ quem: g.quem, forca: g.forca })), volta, muroDepois: e.terras[t].m });
    }
    e.sol = ordens.filter((o) => o.c === 'sol' && podeIr(antes, o.s, o.t)).map(({ s, t, f }) => ({ s, t, f }));
    const vezes = finais(antes) ? 2 : 1, ganho = Array(n).fill(0);
    for (const t of Object.keys(e.terras)) if (e.terras[t].o >= 0) ganho[e.terras[t].o] += estrelas(antes, t) * vezes;
    ganho.forEach((g, s) => { e.lados[s].pts += g; });
    // Confiança: mão dada dos dois lados aumenta; atacar quem estendeu a mão derruba
    const alianca = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const atacou = todas.some((o) => o.s === b && antes.terras[o.t].o === a);
      if (aliado(a, b)) { if (a < b) alianca.push([a, b]); e.confia[a][b] = Math.min(3, e.confia[a][b] + 1); }
      else if (maos[a] === b && atacou) e.confia[a][b] = Math.max(-2, e.confia[a][b] - 3);
      else if (atacou) e.confia[a][b] = Math.max(-1, e.confia[a][b] - 1);
    }
    e.dia += 1; e.noticia = antes.amanha; e.amanha = noticiaDe(e, e.dia + 1);
    return { e, batalhas, alianca, ganho, vezes, acabou: antes.dia >= antes.dias };
  };

  const placar = (e) => e.lados.map((l, s) => ({ s, pts: l.pts, terras: dasTerras(e, s).length })).sort((a, b) => b.pts - a.pts || b.terras - a.terras || a.s - b.s);

  return { T, RIO: Mapa.RIO, CARTAS, NOTICIAS, POSTOS, posto, cartasDo, COMPANHIA, EXERCITO, FINAL, DAVI_DIA, ORIENTE, sorteio, vizinhas, dasTerras, estrelas, alcance, podeIr, exercito, forcaDaIgreja, finais, ultimo, nova, noite, placar, clone };
});
