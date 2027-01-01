import { devotionalOpened } from './feedViews';

// Os botões de "Hoje", abaixo da Chama Viva e do Desafio do dia, e se cada um já foi feito.
export interface DayTask { kind: 'question' | 'bible' | 'quiz' | 'devotional'; done: boolean }

interface QuestionToday { options: string[]; myAnswer: number | null }
interface DevotionalToday { id: string; createdAt: string; hasLiked?: boolean; user?: { id: string } | null }

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** O devocional mais novo que esta pessoa ainda não abriu (o que ela mesma escreveu não conta); undefined: nenhum, ou ainda não se sabe. */
export const unreadDevotional = <T extends DevotionalToday>(list: T[], userId: string, seen: Set<string> | null): T | undefined =>
  (seen === null ? undefined : list.find(d => d.user?.id !== userId && !d.hasLiked && !devotionalOpened(d.id, seen)));

/** O devocional que ela já leu hoje: publicado hoje, ou de outro dia mas aberto agora. */
export const readDevotional = <T extends DevotionalToday>(list: T[], userId: string, seen: Set<string> | null): T | undefined =>
  (seen === null ? undefined : list.find(d => d.user?.id !== userId && (d.hasLiked || devotionalOpened(d.id, seen))
    && (isToday(d.createdAt) || devotionalOpened(d.id, null))));

/**
 * Sempre pela mesma ordem, para o dedo decorar o lugar. did: o que já deu pontos hoje.
 * A pergunta só sai se hoje não houver nenhuma (undefined: ainda não chegou); o devocional só entra quando há um.
 */
export const dayTasks = (question: QuestionToday | null | undefined, unread: unknown, devotional: unknown, did: Set<string>): DayTask[] => [
  ...(question === undefined || question?.options.length ? [{ kind: 'question' as const, done: !!question && question.myAnswer !== null }] : []),
  { kind: 'bible', done: did.has('biblia') },
  { kind: 'quiz', done: did.has('quiz') },
  ...(devotional ? [{ kind: 'devotional' as const, done: !unread }] : []),
];
