// Conquista de Canaã: o idioma da tela, português ou inglês. Carrega antes dos outros ficheiros, logo depois de en.js.
// A pessoa escolhe na Fourux, que guarda em 'fourux:idioma'. Sem escolha, ou fora da Fourux, fica em português.
// regras.js, cpu.js e mapa.js são também do servidor: guardam os nomes em português, e a tela traduz com trData.
(() => {
  let idioma = 'pt';
  try { if (localStorage.getItem('fourux:idioma') === 'en') idioma = 'en'; } catch {}
  const EN = window.EN_CANAA || {}, tem = (frase) => Object.prototype.hasOwnProperty.call(EN, frase);
  const acha = (frase) => (idioma === 'en' && tem(frase) ? EN[frase] : frase);
  window.IDIOMA = idioma;
  window.LOCALE_JOGO = idioma === 'en' ? 'en-US' : 'pt-BR';
  /** A frase no idioma da pessoa; {0}, {1}… viram os valores. Sem inglês, sai em português. */
  window.tr = (frase, ...valores) => acha(frase).replace(/\{(\d+)\}/g, (tudo, i) => (+i < valores.length ? String(valores[+i] ?? '') : tudo));
  /** Um nome que vem dos dados (terra, carta, posto, notícia, rei): traduz só o que conhece. */
  window.trData = (texto) => (typeof texto === 'string' ? acha(texto) : texto);
  /** A hora do resultado: 21h ou 9 PM. */
  window.horaJogo = (h) => (idioma === 'en' ? `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}` : `${h}h`);
  if (idioma === 'pt') return;
  document.documentElement.lang = window.LOCALE_JOGO;
  document.title = tr('Conquista de Canaã');
  const abrindo = document.querySelector('.abrindo'); if (abrindo) abrindo.textContent = document.title;
})();
