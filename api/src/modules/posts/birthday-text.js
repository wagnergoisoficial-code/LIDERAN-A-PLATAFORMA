// Post automático de aniversário: fica gravado em português e cada um lê-o no seu idioma.
const { inLang, tr } = require('../../shared/i18n');

const build = (name, tomorrow) => (tomorrow
  ? tr('Amanhã é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.', name)
  : tr('Hoje é aniversário de {0}! 🎂 Deixe sua mensagem de parabéns.', name));

/** O texto a gravar. */
const storedBirthday = (name, tomorrow) => inLang('pt', () => build(name, tomorrow));

const MOLD = /^(Amanhã|Hoje) é aniversário de ([\s\S]+)! 🎂 Deixe sua mensagem de parabéns\.$/; // idioma-ok

/** O texto da publicação para quem lê (post: { type, content }): só o aviso automático de aniversário se traduz. */
const postText = ({ type, content }) => {
  const found = type === 'birthday' && MOLD.exec(content || '');
  return found ? build(found[2], found[1] !== 'Hoje') : content;
};

module.exports = { storedBirthday, postText };
