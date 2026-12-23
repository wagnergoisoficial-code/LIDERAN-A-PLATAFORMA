// Menções nos comentários: o app grava "@[Nome](id)" e mostra só "@Nome" com link para o perfil.
const MENTION = /@\[([^\]\n]{1,60})\]\(([A-Za-z0-9_-]{1,40})\)/g;
const MAX_MENTIONS = 10;

/** Os ids mencionados, sem repetir (no máximo 10). */
const mentionedIds = (text) => {
  const ids = [];
  for (const m of String(text || '').matchAll(MENTION)) if (!ids.includes(m[2])) ids.push(m[2]);
  return ids.slice(0, MAX_MENTIONS);
};

/** O texto como as pessoas leem: "@Nome" (para avisos, prévias e contagem de letras). */
const plainText = (text) => String(text || '').replace(MENTION, (_, name) => `@${name}`);

/** Quem não pode ser mencionado vira texto simples "@Nome" (sem link). */
const keepOnly = (text, allowedIds) => String(text || '').replace(MENTION, (all, name, id) => (allowedIds.includes(id) ? all : `@${name}`));

module.exports = { MENTION, MAX_MENTIONS, mentionedIds, plainText, keepOnly };
