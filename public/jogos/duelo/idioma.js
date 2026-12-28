// O idioma do jogo: o mesmo deste aparelho na Fourux (web/src/lib/i18n.ts), fixo enquanto a página está aberta.
// A chave é a frase em português: tr('Jogar') devolve "Jogar" ou "Play" (en.js). Sem inglês, fica em português.
(() => {
  let escolhido = 'pt';
  try { if (localStorage.getItem('fourux:idioma') === 'en') escolhido = 'en'; } catch { /* sem armazenamento: português */ }
  window.IDIOMA = escolhido;
  window.LOCALE_JOGO = escolhido === 'en' ? 'en-US' : 'pt-BR';
  const EN = window.EN_DUELO || {};
  /** A frase no idioma da pessoa. {0}, {1}… são trocados pelos valores; o que vem depois de ## não aparece. */
  window.tr = (frase, ...valores) => {
    const texto = escolhido === 'en' && Object.prototype.hasOwnProperty.call(EN, frase) ? EN[frase] : frase;
    return texto.split('##')[0].replace(/\{(\d+)\}/g, (tudo, i) => (+i < valores.length ? String(valores[i] ?? '') : tudo));
  };
  document.documentElement.lang = window.LOCALE_JOGO;
  document.title = tr('Duelo de igrejas');
  const abrindo = document.querySelector('.abrindo');
  if (abrindo) abrindo.textContent = document.title;
})();
