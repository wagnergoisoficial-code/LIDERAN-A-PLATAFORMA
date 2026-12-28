// A Fourux inteira nos dois idiomas: nenhuma frase nova pode ficar sem inglês.
// Para ver a lista do que falta: node api/scripts/idiomas.js --faltam
const { check } = require('../scripts/idiomas');

describe.each(['site', 'servidor'])('Idiomas: %s', (part) => {
  const result = check(part);
  test.each(Object.keys(result).filter((k) => Array.isArray(result[k])))('nada em "%s"', (list) => {
    expect(result[list]).toEqual([]);
  });
  test('tem frases a conferir', () => expect(result.keys.size).toBeGreaterThan(900));
});
