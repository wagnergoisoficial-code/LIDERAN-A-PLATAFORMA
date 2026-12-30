import { devotionalOpened } from './feedViews';

// O que conta no "Meu dia" de hoje: só o que existe para esta pessoa (Chama Viva, pergunta do dia, devocional).
export interface DayTask { kind: 'flame' | 'question' | 'devotional'; done: boolean }

interface FlameToday { mission: { done: boolean }; pair: { forming: boolean; people: { counts?: boolean }[] } | null }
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

/** Para "Continue de onde parou": o devocional publicado hoje e ainda por abrir. */
export const devotionalOfToday = <T extends DevotionalToday>(list: T[], userId: string, seen: Set<string> | null) =>
  unreadDevotional(list.filter(d => isToday(d.createdAt)), userId, seen);

/**
 * As tarefas de hoje, na ordem da barra.
 * Chama Viva: só com dupla ou grupo completo que já conta hoje (grupo por completar, ou quem entrou hoje, não deve nada).
 */
export const dayTasks = (flame: FlameToday | null, question: QuestionToday | null | undefined, unread: unknown, read: unknown): DayTask[] => {
  const tasks: DayTask[] = [];
  const pair = flame?.pair;
  if (flame && pair && !pair.forming && (flame.mission.done || pair.people[0]?.counts !== false)) tasks.push({ kind: 'flame', done: flame.mission.done });
  if (question && question.options.length > 0) tasks.push({ kind: 'question', done: question.myAnswer !== null });
  if (unread || read) tasks.push({ kind: 'devotional', done: !unread });
  return tasks;
};
