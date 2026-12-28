// As dez batalhas, da mais fácil à mais difícil. Cada uma traz uma ideia nova e rivais mais espertos.
// Quem joga é sempre a igreja 0. jeito: como a rival trata alianças (cpu.js).
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.Niveis = fabrica(); })(typeof self !== 'undefined' ? self : this, function () {
  const tr = (typeof window !== 'undefined' && window.tr) || ((frase) => frase); // fora da página (testes), português
  const TODAS = ['aco', 'haz', 'da', 'bas', 'dor', 'meg', 'bes', 'gil', 'jop', 'siq', 'sil', 'suc', 'gez', 'bet', 'jer', 'hes', 'gaz', 'laq', 'jeb', 'dib', 'ber', 'heb', 'ara', 'moa'];
  const sem = (...x) => TODAS.filter((t) => !x.includes(t));
  return [
    { nome: tr('Gilgal'), foto: 'suc', forca: tr('Fácil'), dias: 4, terras: ['hes', 'suc', 'jer', 'sil', 'bet', 'siq', 'bes'], casas: ['bes', 'hes'], rivais: [{ nivel: 1 }], regras: {},
      novo: [tr('Quem manda mais força leva'), tr('Cada companhia tem força 10. Se você passar da muralha, a terra é sua.')],
      dicas: [tr('Toque em Sucote. A muralha é 5, então uma companhia já basta.'), tr('Agora pense: juntar as companhias num lugar forte ou espalhar?'), tr('O rival também quer as terras do meio. Quem chega antes?'), tr('Última noite. Olhe o placar e arrisque.')] },
    { nome: tr('Jericó'), foto: 'jer', forca: tr('Fácil'), dias: 5, terras: ['hes', 'suc', 'jer', 'sil', 'bet', 'jeb', 'gez', 'siq', 'laq'], casas: ['hes', 'gez'], rivais: [{ nivel: 2 }], regras: { cartas: true },
      novo: [tr('A muralha racha'), tr('Se o ataque não passar, a muralha perde metade da força dele. Na noite seguinte fica mais fácil.')],
      dicas: [tr('Jericó tem muralha 25: três companhias passam hoje, ou racham em duas noites.'), tr('Escolha uma terra e toque numa carta para ver o que ela faz. Vale uma por noite.'), tr('Terra que ninguém ataca recupera 5 de muralha por noite.')] },
    { nome: tr('Ai'), foto: 'bet', forca: tr('Médio'), dias: 6, terras: ['suc', 'sil', 'bes', 'siq', 'meg', 'bet', 'jer', 'gez', 'jop', 'dor'], casas: ['jop', 'suc'], rivais: [{ nivel: 4 }], regras: { final: true, cartas: true },
      novo: [tr('Defender também ganha'), tr('Terra nova fica com muralha 5. Toque numa terra sua para deixar companhias de guarda.')],
      dicas: [tr('As duas últimas noites valem o dobro. Guarde fôlego.'), tr('O rival vai querer tomar o que você acabou de ganhar. Onde ele vai bater?')] },
    { nome: tr('Gibeão'), foto: 'jeb', forca: tr('Médio'), dias: 6, terras: sem('aco', 'haz', 'da', 'bas', 'dor', 'meg', 'gil', 'dib', 'moa', 'ara'), casas: ['ber', 'hes', 'bes'], rivais: [{ nivel: 3, jeito: 'leal' }, { nivel: 3, jeito: 'leal' }], regras: { final: true, alianca: true, cartas: true },
      novo: [tr('Aliança'), tr('Se duas igrejas estendem a mão uma para a outra na mesma noite, elas não se atacam e somam forças.')],
      dicas: [tr('Toque em Aliança e veja o que cada rival está dizendo.'), tr('Atacando juntos, a terra fica com quem mandou mais.')] },
    { nome: tr('Azeca'), foto: 'laq', forca: tr('Médio'), dias: 7, terras: sem('aco', 'haz', 'da', 'bas', 'dor', 'gil', 'dib', 'moa'), casas: ['gaz', 'suc', 'meg'], rivais: [{ nivel: 6, jeito: 'leal' }, { nivel: 6, jeito: 'vingativo' }], regras: { final: true, alianca: true, noticias: true, cartas: true },
      novo: [tr('A noite muda tudo'), tr('Jordão cheio, granizo, colheita: a notícia de amanhã aparece hoje. Quem se prepara antes, ganha.')],
      dicas: [tr('Olhe a notícia de amanhã antes de decidir a de hoje.')] },
    { nome: tr('Siló'), foto: 'sil', forca: tr('Difícil'), dias: 7, terras: sem('gaz', 'ber', 'heb', 'ara', 'dib', 'moa', 'laq'), casas: ['hes', 'aco', 'bas'], rivais: [{ nivel: 7, jeito: 'bravo' }, { nivel: 7, jeito: 'leal' }], regras: { final: true, alianca: true, noticias: true, arca: true, davi: true, cartas: true },
      novo: [tr('A Arca e a força de Davi'), tr('Quem tem Siló ganha uma companhia a mais. Quem está em último também.')],
      dicas: [tr('Todos vão querer Siló. Vale brigar por ela ou deixar que os outros se cansem?')] },
    { nome: tr('Laquis'), foto: 'gaz', forca: tr('Difícil'), dias: 7, terras: sem('aco', 'da', 'bas', 'gil', 'haz'), casas: ['dor', 'gaz', 'moa'], rivais: [{ nivel: 8, jeito: 'vingativo' }, { nivel: 8, jeito: 'esperto' }], regras: { final: true, alianca: true, noticias: true, arca: true, davi: true, cartas: true },
      novo: [tr('Eles aprendem com você'), tr('Se você defende sempre, eles atacam em outro lugar. Se nunca defende, eles tomam. Mude o jeito de jogar.')],
      dicas: [tr('O que os rivais esperam de você hoje? Faça outra coisa.')] },
    { nome: tr('Hebrom'), foto: 'heb', forca: tr('Muito difícil'), dias: 8, terras: TODAS, casas: ['dib', 'aco', 'bas', 'gaz'], rivais: [{ nivel: 8, jeito: 'leal' }, { nivel: 8, jeito: 'bravo' }, { nivel: 8, jeito: 'vingativo' }], regras: { final: true, alianca: true, noticias: true, arca: true, davi: true, cartas: true },
      novo: [tr('Canaã inteira'), tr('São 24 terras e quatro igrejas. Com o mesmo exército para todos, quem espalha demais perde.')], dicas: [] },
    { nome: tr('Siquém'), foto: 'siq', forca: tr('Muito difícil'), dias: 8, terras: TODAS, casas: ['aco', 'gaz', 'dib', 'bas'], rivais: [{ nivel: 9, jeito: 'esperto' }, { nivel: 9, jeito: 'esperto' }, { nivel: 9, jeito: 'vingativo' }], regras: { final: true, alianca: true, noticias: true, arca: true, davi: true, cartas: true },
      novo: [tr('Nem toda mão é amiga'), tr('Aqui há igreja que promete aliança e ataca. Olhe quem já traiu antes de confiar.')], dicas: [] },
    { nome: tr('Hazor'), foto: 'haz', forca: tr('Dificílimo'), dias: 9, terras: TODAS, casas: ['gaz', 'aco', 'bas', 'dib'], rivais: [{ nivel: 10, jeito: 'bravo' }, { nivel: 10, jeito: 'esperto' }, { nivel: 10, jeito: 'vingativo' }], contra: true, regras: { final: true, alianca: true, noticias: true, arca: true, davi: true, cartas: true },
      novo: [tr('Os reis se uniram'), tr('Como em Josué 11, os outros começam desconfiando de você e confiando entre si.')], dicas: [] },
  ].map((b, i) => ({ n: i + 1, ...b }));
});
