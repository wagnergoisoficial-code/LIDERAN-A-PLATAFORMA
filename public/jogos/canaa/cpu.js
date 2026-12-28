// As igrejas do computador. Não trapaceiam: decidem de manhã, antes de quem joga, só com o que está no mapa.
// Quanto mais esperta, mais jogadas ela imagina e mais respostas dos outros ela testa antes de escolher.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./regras'));
  else raiz.Cpu = fabrica(raiz.Regras);
})(typeof self !== 'undefined' ? self : this, function (R) {
  const { T } = R;
  // ideias: jogadas imaginadas; futuros: respostas testadas; erro: tremida na escolha
  const ESPERTEZA = [null, { ideias: 1, futuros: 0, erro: 1 }, { ideias: 3, futuros: 2, erro: 6 }, { ideias: 6, futuros: 4, erro: 4 }, { ideias: 10, futuros: 6, erro: 3 }, { ideias: 16, futuros: 8, erro: 2 }, { ideias: 24, futuros: 12, erro: 1 }, { ideias: 36, futuros: 16, erro: 0.5 }, { ideias: 60, futuros: 24, erro: 0 }, { ideias: 90, futuros: 32, erro: 0 }, { ideias: 130, futuros: 40, erro: 0 }];

  const alvos = (e, s) => Object.keys(e.terras).filter((t) => e.terras[t].o !== s && R.podeIr(e, s, t));
  const ameaca = (e, s, t) => R.vizinhas(e, t).some((v) => e.terras[v].o >= 0 && e.terras[v].o !== s);

  /** Um plano de olho: gasta as companhias nos melhores negócios, com um pouco de acaso. */
  const rascunho = (e, s, rnd, { cautela = 0.5, paz = -1, solto = 1 } = {}) => {
    const f = e.lados[s].f ?? R.COMPANHIA; let n = R.exercito(e, s).total;
    const plano = [], resta = e.dias - e.dia + 1, negocios = [];
    for (const t of alvos(e, s)) {
      const L = e.terras[t]; if (L.o >= 0 && L.o === paz) continue;
      const vale = R.estrelas(e, t) + 0.25 * R.vizinhas(e, t).length, k = R.alcance(e, s, t) || 1;
      const guarda = L.o >= 0 ? (rnd() < cautela ? f : 0) : 0;
      const c = Math.floor((L.m + guarda) / (f * k)) + 1;
      if (c <= n) negocios.push({ t, c, u: vale * Math.min(resta, 3) / c * (0.5 + solto * rnd()) });
      else if (resta > 1) negocios.push({ t, c: Math.min(n, 1 + Math.floor(rnd() * 3)), u: vale * 0.35 * rnd() * solto });
    }
    for (const t of R.dasTerras(e, s)) {
      if (e.terras[t].casa || !ameaca(e, s, t)) continue;
      const c = 1 + (rnd() < 0.3 ? 1 : 0);
      negocios.push({ t, c, u: R.estrelas(e, t) * (cautela + 0.4) / c * (0.4 + solto * rnd()) * (e.terras[t].m < 15 ? 1.4 : 0.7) });
    }
    negocios.sort((a, b) => b.u - a.u);
    for (const g of negocios) { if (g.c <= n) { for (let i = 0; i < g.c; i++) plano.push({ s, t: g.t, f, c: null }); n -= g.c; } if (!n) break; }
    while (n > 0 && plano.length) { const p = plano[Math.floor(rnd() * plano.length)]; plano.push({ ...p }); n--; }
    return plano;
  };

  /** Quanto o mapa está bom para a igreja s. */
  const nota = (e, s) => {
    const resta = Math.min(3, e.dias - e.dia + 1) * (e.dia > e.dias - 2 && e.regras.final ? 1.6 : 1);
    const v = e.lados.map((l) => l.pts);
    for (const t of Object.keys(e.terras)) {
      const L = e.terras[t]; if (L.o < 0) { if (R.podeIr(e, s, t)) v[s] += T[t].v * 0.35 * (1 - L.m / Math.max(5, T[t].w)); continue; }
      v[L.o] += resta * (T[t].v * 0.75 + (L.casa ? 0 : L.m * 0.03)) + 0.12 * R.vizinhas(e, t).length;
    }
    if (e.regras.arca && e.terras.sil?.o === s) v[s] += resta;
    const outros = v.filter((_, i) => i !== s);
    return v[s] - 0.5 * Math.max(...outros) - 0.5 * outros.reduce((a, b) => a + b, 0) / outros.length;
  };

  /**
   * A decisão da noite. jeito: { nivel, cautela, estudo }. estudo[i]: o quanto cada igreja costuma defender (0 a 1).
   * mao: para quem s estende a mão; aceita: chance de o outro também estender. cartas: a mão de cartas.
   */
  const decide = (e, s, { nivel = 5, rnd = Math.random, cautela = 0.5, estudo = [], mao = -1, aceita = 0.7, cartas = [] } = {}) => {
    const q = ESPERTEZA[nivel];
    const novo = (solto) => rascunho(e, s, rnd, { cautela, paz: mao, solto });
    if (!q.futuros) return novo(2.5);
    const outros = e.lados.map((_, i) => i).filter((i) => i !== s);
    const futuros = Array.from({ length: q.futuros }, () => {
      const maos = e.lados.map(() => -1); maos[s] = mao;
      if (mao >= 0 && rnd() < aceita) maos[mao] = s;
      return { maos, ordens: outros.flatMap((i) => rascunho(e, i, rnd, { cautela: estudo[i] ?? 0.5, paz: maos[i], solto: 1.2 })) };
    });
    const mede = (plano) => futuros.reduce((x, fu) => x + nota(R.noite(e, [...plano, ...fu.ordens], fu.maos).e, s), 0) / futuros.length + rnd() * q.erro;
    let melhor = null, m = -Infinity;
    for (let i = 0; i < q.ideias; i++) { const p = novo(1 + (i % 3)); const x = mede(p); if (x > m) { m = x; melhor = p; } }
    // Ajuste fino: tenta mudar uma companhia de lugar
    if (nivel >= 7) {
      const lugares = [...alvos(e, s), ...R.dasTerras(e, s).filter((t) => !e.terras[t].casa)];
      for (let i = 0; i < q.ideias / 2; i++) { const p = melhor.map((o) => ({ ...o })); if (!p.length) break; p[Math.floor(rnd() * p.length)].t = lugares[Math.floor(rnd() * lugares.length)]; const x = mede(p); if (x > m) { m = x; melhor = p; } }
    }
    // Uma carta por noite, só se ajudar de verdade
    let extra = e.dia >= e.dias - 1 ? 0.2 : 1.2, comCarta = null;
    for (const c of new Set(cartas)) {
      if (c === 'espias') continue;
      for (let i = 0; i < melhor.length; i++) {
        const muda = c === 'marcha' ? Object.keys(e.terras).filter((t) => e.terras[t].o !== s && !R.podeIr(e, s, t) && R.podeIr(e, s, t, c)) : [melhor[i].t];
        for (const t of muda) { const p = melhor.map((o, j) => (j === i ? { ...o, t, c } : o)); const x = mede(p); if (x > m + extra) { m = x; extra = 0; comCarta = p; } }
      }
    }
    return comCarta || melhor;
  };

  // Jeitos: como cada mascote lida com alianças
  const JEITOS = {
    leal: { oferece: 0.75, trai: 0, cautela: 0.6 },
    esperto: { oferece: 0.6, trai: 0.3, cautela: 0.5 },
    bravo: { oferece: 0.2, trai: 0.05, cautela: 0.25 },
    vingativo: { oferece: 0.5, trai: 0.1, cautela: 0.5 },
  };
  /** Para quem estender a mão hoje, e o que ela diz de manhã (pode ser mentira). */
  const maoDe = (e, s, jeito, rnd = Math.random) => {
    const j = JEITOS[jeito] || JEITOS.leal, eu = R.dasTerras(e, s), lider = R.placar(e)[0].s;
    if (!e.regras.alianca) return { mao: -1, diz: -1 };
    const pares = e.lados.map((_, i) => i).filter((i) => i !== s).map((i) => {
      const fronteira = eu.reduce((n, t) => n + R.vizinhas(e, t).filter((v) => e.terras[v].o === i).length, 0);
      return { i, u: e.confia[s][i] * 1.2 + Math.min(3, fronteira) - (i === lider && e.dia > 2 ? 2 : 0) + rnd() * 2 };
    }).filter((p) => e.confia[s][p.i] >= 0).sort((a, b) => b.u - a.u);
    if (!pares.length || rnd() > j.oferece + 0.1 * e.confia[s][pares[0].i] || (lider === s && jeito === 'bravo')) return { mao: -1, diz: -1 };
    const alvo = pares[0].i, fim = e.dia >= e.dias - 1;
    const mente = rnd() < j.trai * (fim ? 2 : 1);
    return { mao: mente ? -1 : alvo, diz: alvo, mente };
  };
  return { decide, rascunho, nota, maoDe, JEITOS, ESPERTEZA };
});
