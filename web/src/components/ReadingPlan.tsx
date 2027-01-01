import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UIkit from 'uikit';
import { api } from '../services/api';
import { categoryOf, findBook, nameWithChapter } from '../lib/bible';
import { symbolOf } from '../lib/constellations';
import { booksOf, leftInBook, Plan, PlanKind, portion, shortBook, Star } from '../lib/plan';
import { spokenName } from '../lib/race';
import { prefersReducedMotion } from '../lib/motion';
import { POINTS_EVENT, shortNames } from './Scoreboard';
import { useComposer } from './Composer';
import Avatar from './Avatar';
import Constellation from './Constellation';
import EmptyState from './EmptyState';
import Icon from './Icon';
import Modal from './Modal';
import { tr, trx, LOCALE } from '../lib/i18n';

// O plano de leitura do ano: cada capítulo acende uma estrela e cada livro vira um desenho no céu da pessoa.
// Ninguém "fica para trás": não há contagem de atraso, nem aviso, nem nome de quem parou.

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right' });
const number = (n: number) => n.toLocaleString(LOCALE);
const tint = (book: string) => ({ '--tint': categoryOf(book).color } as React.CSSProperties);
const PLAN_NAME: Record<PlanKind, string> = { nt: tr('Novo Testamento'), biblia: tr('Bíblia toda') };

/** O plano da pessoa, sempre atual: volta a pedir quando ela lê um capítulo ou regressa à aba. */
export const usePlan = (enabled = true) => {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!enabled) return;
    api.getBiblePlan().then(res => { setPlan(res.data); setError(null); }).catch(err => setError(err.message || tr('Não foi possível abrir o plano.')));
  }, [enabled]);
  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener(POINTS_EVENT, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener(POINTS_EVENT, load); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);
  return { plan, setPlan, error, load };
};

const StarIcon: React.FC<{ on: boolean }> = ({ on }) => (
  <svg className={`plan-star${on ? ' is-on' : ''}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5Q13 11 22.5 12Q13 13 12 22.5Q11 13 1.5 12Q11 11 12 1.5Z" /></svg>
);

/** As estrelas da semana: enchem da esquerda para a direita, seja qual for o dia em que a pessoa leu. */
const WeekStars: React.FC<{ done: number; goal: number }> = ({ done, goal }) => (
  <span className={`plan-stars${goal > 7 ? ' is-many' : ''}`} role="img" aria-label={tr('{0} de {1} capítulos nesta semana', Math.min(done, goal), goal)}>
    {Array.from({ length: goal }, (_, i) => <StarIcon key={i} on={i < done} />)}
  </span>
);

const weekText = ({ done, goal, bonus }: { done: number; goal: number; bonus: number }) => {
  const left = goal - done;
  if (left <= 0) return tr('Semana completa: +{0} pontos', bonus);
  return left === 1 ? tr('Falta 1 capítulo para +{0} pontos', bonus) : tr('Faltam {0} capítulos para +{1} pontos', left, bonus);
};

/** A medalha de quem lê o plano inteiro. */
export const BibleMedal: React.FC<{ year: number; off?: boolean }> = ({ year, off }) => (
  <svg className={`bible-medal${off ? ' is-off' : ''}`} viewBox="0 0 96 116" aria-hidden="true">
    <defs>
      <linearGradient id="bible-medal-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b8" /><stop offset=".5" stopColor="#ffd04a" /><stop offset="1" stopColor="#e08f0a" /></linearGradient>
      <linearGradient id="bible-medal-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#151a5c" /><stop offset="1" stopColor="#4b2f9c" /></linearGradient>
    </defs>
    <path d="M28 4h16l10 34H38zM68 4H52L42 38h16z" fill="#3b4cca" /><path d="M28 4h16l10 34H38z" fill="#5a6cf0" />
    <circle cx="48" cy="72" r="41" fill="url(#bible-medal-gold)" /><circle cx="48" cy="72" r="33" fill="url(#bible-medal-sky)" />
    <path d="M48 45Q49.4 54.6 59 56Q49.4 57.4 48 67Q46.6 57.4 37 56Q46.6 54.6 48 45Z" fill="#ffe28a" />
    <path d="M48 74c-5-4-13-4.500-20-2.500v14c7-2 15-1.500 20 2.500 5-4 13-4.500 20-2.500v-14c-7-2-15-1.500-20 2.500zv14" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinejoin="round" strokeLinecap="round" />
    <text x="48" y="99" textAnchor="middle" fontSize="9.500" fontWeight="800" fill="#ffe28a">{year}</text>
  </svg>
);

// ─── Escolher o plano ───────────────────────────────────────────────
const OPTIONS: { kind: PlanKind; pace: string; time: string }[] = [
  { kind: 'nt', pace: tr('1 capítulo por dia'), time: tr('Segunda a sexta · uns 5 minutos') },
  { kind: 'biblia', pace: tr('3 a 4 capítulos por dia'), time: tr('Todos os dias · uns 15 minutos') },
];
const CROWN = Array.from({ length: 28 }, (_, i) => i + 1);

const PlanChoice: React.FC<{ plan: Plan; onChosen: (plan: Plan) => void; onCancel?: () => void }> = ({ plan, onChosen, onCancel }) => {
  const [kind, setKind] = useState<PlanKind>(plan.kind || 'nt');
  const [saving, setSaving] = useState(false);
  const start = async () => {
    setSaving(true);
    try {
      onChosen((await api.chooseBiblePlan(kind)).data);
      window.scrollTo(0, 0);
    } catch (err: any) {
      notify(err.message || tr('Não foi possível começar o plano.'));
      setSaving(false);
    }
  };
  return (
    <section className="sky plan-choice" aria-labelledby="plan-title">
      <div className="plan-choice-top">
        <h1 id="plan-title">{tr('Encha o céu de {0}', plan.year)}</h1>
        <p>{tr('Cada capítulo acende uma estrela. Cada livro vira um desenho.')}</p>
        <Constellation book="MAT" read={CROWN} reveal />
      </div>
      <fieldset className="plan-options">
        <legend className="visually-hidden">{tr('Escolha um plano')}</legend>
        {OPTIONS.map(o => (
          <label key={o.kind} className={`plan-option${kind === o.kind ? ' is-active' : ''}`}>
            <input type="radio" name="plan-kind" className="visually-hidden" checked={kind === o.kind} onChange={() => setKind(o.kind)} />
            <span className="plan-option-mark" aria-hidden="true">{kind === o.kind && <Icon name="check" size={16} strokeWidth={3.5} />}</span>
            <span><strong>{PLAN_NAME[o.kind]}</strong><span>{o.pace}</span><span>{o.time}</span></span>
          </label>
        ))}
      </fieldset>
      <button type="button" className="sky-btn" disabled={saving} onClick={() => void start()}>{onCancel ? tr('Trocar') : tr('Começar')}</button>
      {onCancel && <button type="button" className="sky-link" onClick={onCancel}>{tr('Cancelar')}</button>}
      <p className="sky-hint">{tr('Dá para trocar depois. O que você já leu continua aceso.')}</p>
    </section>
  );
};

// ─── Um livro de perto ──────────────────────────────────────────────
const BookSky: React.FC<{ book: string; read: number[]; onClose: () => void }> = ({ book, read, onClose }) => {
  const navigate = useNavigate();
  const info = findBook(book)!;
  const symbol = symbolOf(book);
  const left = leftInBook(book, read);
  return (
    <Modal title={info.name} onClose={onClose} width={460}>
      <div className="sky plan-book" style={tint(book)}>
        <Constellation book={book} read={read} label={tr('{0}: {1} de {2} estrelas acesas', info.name, read.length, info.chapters)} />
        {left
          ? <p>{read.length ? (left === 1 ? tr('Falta 1 capítulo para o desenho ficar pronto') : tr('Faltam {0} capítulos para o desenho ficar pronto', left)) : tr('O desenho aparece conforme você lê')}</p>
          : <p><strong>{symbol.name}</strong> {info.name} {symbol.verse}</p>}
      </div>
      <div className="plan-chapters">
        {Array.from({ length: info.chapters }, (_, i) => i + 1).map(n => (
          <button key={n} type="button" className={read.includes(n) ? 'is-read' : ''} onClick={() => navigate(`/biblia/${book}/${n}`)}
            aria-label={`${nameWithChapter(info.name)} ${n}${read.includes(n) ? `, ${tr('lido')}` : ''}`}>{n}</button>
        ))}
      </div>
    </Modal>
  );
};

// ─── O plano em andamento ───────────────────────────────────────────
const Readers: React.FC<{ readers: Plan['readers'] }> = ({ readers }) => {
  if (!readers.total) return null;
  const names = readers.people.slice(0, 2).map(p => p.name.split(' ')[0]);
  const more = readers.total - names.length;
  return (
    <p className="plan-readers">
      <span aria-hidden="true">{readers.people.map(p => <Avatar key={p.id} name={p.name} profileImage={p.profileImage} size={30} />)}</span>
      {more > 0 ? tr('{0} e mais {1} leem com você', names.join(', '), more) : readers.total === 1 ? tr('{0} lê com você', names[0]) : tr('{0} e {1} leem com você', names[0], names[1])}
    </p>
  );
};

const PlanHome: React.FC<{ plan: Plan; kind: PlanKind; onChange: () => void; onLeft: (plan: Plan) => void }> = ({ plan, kind, onChange, onLeft }) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const { today, week, next, count = 0, total = 0 } = plan;
  const read = (book: string) => plan.read[book] || [];
  const readNow = today!.list.filter(c => c.read);
  const waiting = today!.list.filter(c => !c.read);
  // Hoje já foi: o título mostra o que a pessoa leu. Nos dias livres do plano, mostra o próximo
  const done = readNow.length > 0 && !waiting.length;
  const free = !today!.list.length;
  const shown = done ? readNow : waiting.length ? waiting : next ? [next] : [];
  const book = (done ? readNow[readNow.length - 1] : next)?.book || booksOf(kind)[0].id;
  const info = findBook(book)!;
  const openChapter = () => next && navigate(`/biblia/${next.book}/${next.chapter}`);
  const nextName = next && portion([next])[0];

  const leave = async () => {
    if (!confirm(tr('Sair do plano? O que você já leu continua guardado.'))) return;
    try { onLeft((await api.leaveBiblePlan()).data); window.scrollTo(0, 0); } catch (err: any) { notify(err.message || tr('Não foi possível sair do plano.')); }
  };

  const churches = shortNames(plan.churches.map(c => c.name)).map((label, i) => ({ ...plan.churches[i], label: spokenName(label) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const most = Math.max(1, ...churches.map(c => c.chapters));
  const together = churches.reduce((n, c) => n + c.chapters, 0);

  return (
    <div className="plan-home">
      <section className="sky plan-today" style={tint(book)} aria-labelledby="plan-today-title">
        <p className="plan-today-label">{done ? <><Icon name="check" size={16} strokeWidth={3.5} /> {tr('Leitura de hoje feita')}</> : !next ? tr('Plano completo') : free ? tr('Dia livre: leia se quiser') : tr('Leitura de hoje')}</p>
        <h1 id="plan-today-title">{next || done ? portion(shown).map(p => <span key={p}>{p}</span>) : PLAN_NAME[kind]}</h1>
        <Constellation key={book} book={book} read={read(book)} next={!done && next?.book === book ? next.chapter : null}
          label={tr('{0}: {1} de {2} estrelas acesas', info.name, read(book).length, info.chapters)} />
        <p className="plan-today-count">{trx('{0} de {1} estrelas em {2}', <strong>{read(book).length}</strong>, info.chapters, info.name)}</p>
        {next && <button type="button" className={`sky-btn${done ? ' is-quiet' : ''}`} onClick={openChapter}>{done ? tr('Ler mais: {0}', nextName) : tr('Ler {0}', nextName)}</button>}
      </section>

      {next && (
        <section className={`card plan-week${week!.done >= week!.goal ? ' is-done' : ''}`} aria-labelledby="plan-week-title">
          <h2 id="plan-week-title">{tr('Esta semana')}</h2>
          <span aria-hidden="true">{tr('{0} de {1}', Math.min(week!.done, week!.goal), week!.goal)}</span>
          <WeekStars done={week!.done} goal={week!.goal} />
          <p>{weekText(week!)}</p>
        </section>
      )}

      <section className="sky plan-sky" aria-labelledby="plan-sky-title">
        <div className="plan-sky-head">
          <h2 id="plan-sky-title">{tr('O seu céu de {0}', plan.year)}</h2>
          <span>{trx('{0} de {1}', <strong>{number(count)}</strong>, number(total))}</span>
        </div>
        <div className="plan-map">
          {booksOf(kind).map(b => (
            <button key={b.id} type="button" className={read(b.id).length ? (read(b.id).length >= b.chapters ? 'is-done' : 'is-started') : ''} onClick={() => setOpen(b.id)}
              aria-label={tr('{0}: {1} de {2} estrelas acesas', b.name, read(b.id).length, b.chapters)}>
              <Constellation book={b.id} read={read(b.id)} small />
              <span aria-hidden="true">{shortBook(b.name)}</span>
            </button>
          ))}
        </div>
        <blockquote>{tr('Os que conduzem muitos à justiça brilharão como as estrelas, para todo o sempre.')} <cite>{tr('Daniel 12:3')}</cite></blockquote>
      </section>

      <section className="card plan-together" aria-labelledby="plan-together-title">
        <h2 id="plan-together-title">{together === 1 ? tr('Juntos, 1 capítulo lido') : tr('Juntos, {0} capítulos lidos', number(together))}</h2>
        {churches.length > 1 && (
          <ul>
            {churches.map((c, i) => (
              <li key={c.id} className={`is-${i % 4}`}>
                <span>{c.label}</span><strong>{number(c.chapters)}</strong>
                <span className="plan-bar" aria-hidden="true"><span style={{ width: `${(c.chapters / most) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
        <Readers readers={plan.readers} />
      </section>

      <section className="card plan-prize">
        <BibleMedal year={plan.year} off={!!next} />
        <p><strong>{next ? tr('No fim, a medalha') : tr('A medalha é sua')}</strong>{tr('{0} {1}, no seu perfil', PLAN_NAME[kind], plan.year)}</p>
      </section>

      <p className="plan-foot">
        <button type="button" className="link-btn" onClick={onChange}>{tr('Trocar de plano')}</button>
        <button type="button" className="link-btn" onClick={() => void leave()}>{tr('Sair do plano')}</button>
      </p>
      {open && <BookSky book={open} read={read(open)} onClose={() => setOpen(null)} />}
    </div>
  );
};

/** A aba "Plano" da Bíblia. */
export const PlanTab: React.FC = () => {
  const { plan, setPlan, error, load } = usePlan();
  const [changing, setChanging] = useState(false);
  if (error && !plan) {
    return (
      <EmptyState icon="warning" title={error} text={tr('Verifique a conexão com a internet.')}
        action={<button type="button" className="uk-button uk-button-default" onClick={load}>{tr('Tentar de novo')}</button>} />
    );
  }
  if (!plan) return <div className="loading-block" role="status" aria-label={tr('A carregar')}><span uk-spinner="ratio: 1"></span></div>;
  if (!plan.kind || changing) {
    return <PlanChoice plan={plan} onChosen={p => { setPlan(p); setChanging(false); }} onCancel={changing ? () => setChanging(false) : undefined} />;
  }
  return <PlanHome plan={plan} kind={plan.kind} onChange={() => { setChanging(true); window.scrollTo(0, 0); }} onLeft={setPlan} />;
};

// ─── Dentro da leitura ──────────────────────────────────────────────
// O convite aparece em 5 dias diferentes e depois sai do caminho: a aba "Plano" continua lá
const INVITE_DAYS = 5;
const stillInvites = (year: number) => {
  try {
    const key = `fourux:plano:convite:${year}`;
    const days = new Set<string>(JSON.parse(localStorage.getItem(key) || '[]')).add(new Date().toDateString());
    localStorage.setItem(key, JSON.stringify([...days].slice(0, INVITE_DAYS + 1)));
    return days.size <= INVITE_DAYS;
  } catch { return true; /* sem armazenamento */ }
};

/** Na aba "Ler", para quem ainda não conhece o plano. */
export const PlanInvite: React.FC<{ year: number }> = ({ year }) => {
  const navigate = useNavigate();
  const [show] = useState(() => stillInvites(year));
  if (!show) return null;
  return (
    <button type="button" className="sky plan-invite" onClick={() => navigate('/biblia/plano')}>
      <StarIcon on />
      <span><strong>{tr('Encha o céu de {0}', year)}</strong><span>{tr('Conheça o plano de leitura')}</span></span>
      <Icon name="chevron-right" size={20} />
    </button>
  );
};

export interface Earned { star: Star; points: number; congregation: string | null }

/** No fim do capítulo: a estrela dele. Espera por quem lê e acende quando o capítulo acaba. onBookDone: era o último do livro. */
export const ChapterStar: React.FC<{ plan: Plan; book: string; chapter: number; earned: Earned | null; onBookDone: (star: Star) => void }> = ({ plan, book, chapter, earned, onBookDone }) => {
  const navigate = useNavigate();
  const info = findBook(book)!;
  // O capítulo acaba no último versículo, um pouco acima daqui: a estrela só acende quando a pessoa a pode ver
  const box = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return setInView(true);
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.6 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  const [star, setStar] = useState<Star | null>(null);
  useEffect(() => { if (earned && inView) setStar(earned.star); }, [earned, inView]);
  // O desenho do livro só aparece depois de a última estrela acender: não tapa o texto de quem ainda lê o último versículo
  const bookDone = useRef(onBookDone);
  bookDone.current = onBookDone;
  useEffect(() => {
    if (!star?.bookDone) return;
    const t = setTimeout(() => bookDone.current(star), 1700);
    return () => clearTimeout(t);
  }, [star]);

  const read = star?.read || (earned ? earned.star.read.filter(c => c !== chapter) : plan.read[book] || []);
  const was = !star && read.includes(chapter);
  const go = star?.next && !star.todayDone ? star.next : null;
  const sky = () => navigate('/biblia/plano');
  return (
    <aside ref={box} className={`sky plan-chapter${star ? ' is-new' : ''}`} style={tint(book)} aria-live="polite">
      <Constellation key={star ? 'new' : 'wait'} book={book} read={read} next={star || was ? null : chapter} fresh={star ? chapter : null}
        label={tr('{0}: {1} de {2} estrelas acesas', info.name, read.length, info.chapters)} />
      <div>
        <strong>{star ? tr('Estrela acesa!') : was ? tr('Esta estrela já está acesa') : tr('Falta acender esta estrela')}</strong>
        <p>{star
          ? (earned!.points ? (earned!.congregation ? tr('+{0} pontos para a sua igreja', earned!.points) : tr('+{0} pontos', earned!.points)) : tr('{0} de {1} em {2}', read.length, info.chapters, info.name))
          : was ? tr('{0} de {1} em {2}', read.length, info.chapters, info.name) : tr('Ela acende quando você terminar o capítulo')}</p>
      </div>
      {star?.next && (
        <div className="plan-chapter-week">
          <WeekStars done={star.week.done} goal={star.week.goal} />
          <p>{weekText(star.week)}</p>
        </div>
      )}
      {(star || was) && (
        <div className="plan-chapter-actions">
          {go && <button type="button" className="sky-btn" onClick={() => { navigate(`/biblia/${go.book}/${go.chapter}`); window.scrollTo(0, 0); }}>{tr('Ler {0}', portion([go])[0])}</button>}
          {star?.todayDone && <p className="plan-chapter-done"><Icon name="check" size={18} strokeWidth={3} /> {tr('Leitura de hoje feita')}</p>}
          <button type="button" className={go ? 'sky-link' : 'sky-btn is-quiet'} onClick={sky}>{tr('Ver o meu céu')}</button>
        </div>
      )}
    </aside>
  );
};

/** O livro acabou: o desenho aparece inteiro, com o nome e o versículo de onde vem. */
export const BookDone: React.FC<{ star: Star; year: number; onClose: () => void }> = ({ star, year, onClose }) => {
  const navigate = useNavigate();
  const { openComposer } = useComposer();
  const info = findBook(star.book)!;
  const symbol = symbolOf(star.book);
  const [named, setNamed] = useState(prefersReducedMotion);
  // Primeiro o desenho, depois o nome
  useEffect(() => { const t = setTimeout(() => setNamed(true), 1900); return () => clearTimeout(t); }, []);
  return (
    <Modal title={tr('{0} completo!', info.name)} hideTitle onClose={onClose} width={460}>
      <div className="sky plan-done" style={tint(star.book)}>
        <p className="plan-today-label">{tr('{0} completo!', info.name)}</p>
        <Constellation book={star.book} read={star.read} reveal label={symbol.name} />
        <div className={`plan-done-name${named ? ' is-on' : ''}`}>
          <h2>{symbol.name}</h2>
          <p>{info.name} {symbol.verse}</p>
          {star.finished && <p className="plan-done-medal"><BibleMedal year={year} /> {star.finished === 'nt' ? tr('Você leu o Novo Testamento inteiro. A medalha já está no seu perfil.') : tr('Você leu a Bíblia inteira. A medalha já está no seu perfil.')}</p>}
        </div>
        <button type="button" className="sky-btn" onClick={() => { onClose(); openComposer('post', tr('Terminei de ler {0}! O que mais me marcou foi ', info.name)); }}>{tr('Contar para a mocidade')}</button>
        <button type="button" className="sky-link" onClick={() => { onClose(); navigate('/biblia/plano'); }}>{tr('Ver o meu céu')}</button>
      </div>
    </Modal>
  );
};

/** No perfil: as medalhas de quem leu um plano inteiro. */
export const BibleMedals: React.FC<{ userId: string }> = ({ userId }) => {
  const [medals, setMedals] = useState<{ year: number; kind: PlanKind }[]>([]);
  useEffect(() => { api.getBibleMedals(userId).then(res => setMedals(res.data?.medals || [])).catch(() => setMedals([])); }, [userId]);
  if (!medals.length) return null;
  return (
    <section className="profile-medals" aria-label={tr('Medalhas da Bíblia')}>
      <h2 className="list-label" style={{ fontSize: '14px', marginBottom: '8px' }}>{tr('Medalhas da Bíblia')}</h2>
      <ul>{medals.map(m => <li key={`${m.year}${m.kind}`}><BibleMedal year={m.year} /><strong>{PLAN_NAME[m.kind]}</strong><span>{m.year}</span></li>)}</ul>
    </section>
  );
};
