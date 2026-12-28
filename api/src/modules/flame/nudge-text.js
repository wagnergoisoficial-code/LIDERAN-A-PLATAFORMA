// "Chamar" da Chama Viva: a mensagem do PV fica gravada em português (como todas as automáticas) e cada um
// a lê no seu idioma. Fica num ficheiro à parte para as conversas a poderem usar sem depender da chama.
const { inLang, tr } = require('../../shared/i18n');

const leftText = (hours) => (hours >= 2 ? tr('Faltam {0} horas', hours) : hours === 1 ? tr('Falta 1 hora') : tr('Falta menos de 1 hora'));
const build = (hours) => tr('Salva a chama! 🔥 {0} para a meia-noite. Faz a missão de hoje na Fourux (1 minuto) 🙏', leftText(hours));

/** O texto a gravar. */
const storedNudge = (hours) => inLang('pt', () => build(hours));

/** A mensagem para quem lê (message: { kind, content }). Qualquer outro texto volta como está. */
const nudgeText = ({ kind, content }) => {
  if (kind !== 'chama' || typeof content !== 'string') return content;
  const many = Number(/^\D+(\d+) /.exec(content)?.[1]);
  const hours = [many, 1, 0].find((h) => h <= 24 && storedNudge(h) === content);
  return hours === undefined ? content : build(hours);
};

module.exports = { leftText, storedNudge, nudgeText };
