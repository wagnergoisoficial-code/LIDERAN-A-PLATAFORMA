// Menções nos comentários: o app grava "@[Nome](id)" e mostra "@Nome" com link para o perfil.
export const MENTION = /@\[([^\]\n]{1,60})\]\(([A-Za-z0-9_-]{1,40})\)/g;

/** O texto como as pessoas leem (prévias, contagem de letras). */
export const plainMentions = (text: string) => String(text || '').replace(MENTION, (_, name) => `@${name}`);

/** Troca cada "@Nome" escolhido na lista pela menção gravada (os nomes maiores primeiro). */
export const encodeMentions = (text: string, picked: Map<string, string>) => {
  let out = text;
  [...picked.entries()].sort((a, b) => b[0].length - a[0].length).forEach(([name, id]) => {
    out = out.split(`@${name}`).join(`@[${name}](${id})`);
  });
  return out;
};

/** Sem acento e em minúsculas, para achar "jose" em "José". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
