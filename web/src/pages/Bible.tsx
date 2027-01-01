import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import UIkit from 'uikit';
import {
  BIBLE_BOOKS, BibleMark, HIGHLIGHTS, HighlightColor, TEXT_SIZES, VERSIONS, Verse, categoryOf, findBook, lastPlace,
  loadChapter, loadReadingLang, loadTextSize, nameWithChapter, reference, finishPlace, savePlace, saveReadingLang, saveTextSize,
} from '../lib/bible';
import { inPlan, portion, Star } from '../lib/plan';
import { Ambient, AmbientKind, ambientSupported, loadAmbientPrefs, saveAmbientPrefs } from '../lib/ambient';
import { STORY_THEMES, renderVerseStory, shareVerseStory } from '../lib/verseStory';
import { api } from '../services/api';
import { announcePoints } from '../components/Scoreboard';
import { BookDone, ChapterStar, Earned, PlanInvite, PlanTab, usePlan } from '../components/ReadingPlan';
import { useAuth } from '../context/AuthContext';
import { useComposer } from '../components/Composer';
import BiblePicker from '../components/BiblePicker';
import MyBible from '../components/MyBible';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import Icon, { IconName } from '../components/Icon';
import { tr, trx, type Lang } from '../lib/i18n';

const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right', timeout: 6000 });

// Lê a gravação de uma pessoa, quando a língua tem, ou a voz do Google; nunca a do aparelho. Uma leitura de cada vez no aparelho: ao começar numa aba, as outras param.
const VOICE_CHANNEL = 'fourux-biblia-voz';
const silenceDeviceVoice = () => { if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); };

// O iPhone só deixa tocar som que começa no próprio toque. A voz demora a chegar do servidor, por isso
// o toque em "Ouvir" toca logo um instante de silêncio no mesmo leitor: depois, o leitor fica liberado
// para as partes da voz (e para os capítulos seguintes).
let silenceUrl: string | null = null;
const silence = () => {
  if (silenceUrl) return silenceUrl;
  const samples = 800; // 0,1 s
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128);
  silenceUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  return silenceUrl;
};

// url: a parte é uma gravação que toca do próprio endereço; sem url, pede-se ao servidor
type AudioPart = { from: number; to: number; url?: string };
// Sem resposta da gravação neste tempo, a leitura segue com a voz do Google
const RECORDING_WAIT_MS = 15000;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// Cada língua com o próprio nome
const READING_LANGS: { value: Lang; label: string; code: string }[] = [
  { value: 'pt', label: 'Português', code: 'pt-BR' }, // idioma-ok
  { value: 'en', label: 'English', code: 'en-US' },
];

const AMBIENT_OPTIONS: { id: AmbientKind; label: string; short: string; icon: 'rain' | 'waves' | 'close' }[] = [
  { id: 'chuva', label: tr('Chuva'), short: tr('Chuva'), icon: 'rain' },
  { id: 'calma', label: tr('Música calma'), short: tr('Calma'), icon: 'waves' },
  { id: 'off', label: tr('Sem som'), short: tr('Sem som'), icon: 'close' },
];

/** Em que língua a pessoa lê e ouve a Bíblia (a plataforma continua na língua dela). */
const ReadingLang: React.FC<{ value: Lang; onChange: (value: Lang) => void }> = ({ value, onChange }) => (
  <div className="bible-segment bible-langs" role="group" aria-label={tr('Língua da Bíblia')}>
    {READING_LANGS.map(option => (
      <button key={option.value} type="button" lang={option.code} aria-pressed={value === option.value}
        className={`bible-segment-btn${value === option.value ? ' is-active' : ''}`} onClick={() => onChange(option.value)}>
        {option.label}
      </button>
    ))}
  </div>
);

type Tab = 'ler' | 'plano' | 'minha';
/** Separadores "Ler", "Plano" e "Minha Bíblia". O plano é dos jovens: a administração e os responsáveis não o veem. */
const BibleTabs: React.FC<{ tab: Tab; plan: boolean; onRead: () => void }> = ({ tab, plan, onRead }) => {
  const navigate = useNavigate();
  const item = (id: Tab, icon: IconName, label: string, open: () => void) => (
    <button type="button" className={`bible-tab${tab === id ? ' is-active' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={open}>
      <Icon name={icon} size={18} /> {label}
    </button>
  );
  return (
    <nav className={`bible-tabs${plan ? ' has-plan' : ''}`} aria-label={tr('Bíblia')}>
      {item('ler', 'book', tr('Ler'), onRead)}
      {plan && item('plano', 'sparkles', tr('Plano'), () => navigate('/biblia/plano'))}
      {item('minha', 'highlight', tr('Minha Bíblia'), () => navigate('/biblia/minha'))}
    </nav>
  );
};

// Leitura da Bíblia: livro e capítulo no endereço (/biblia/JHN/3); tocar num versículo escolhe-o para grifar,
// anotar, transformar em story ou partilhar; "Ouvir" lê o capítulo com voz humana e, se quiser, chuva por trás
const Bible = () => {
  const params = useParams<{ book?: string; chapter?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { openComposer } = useComposer();
  const { user } = useAuth();
  const page = location.pathname.replace(/\/+$/, '');
  const planned = page === '/biblia/plano';
  // Nas outras abas não há capítulo aberto
  const mine = page === '/biblia/minha' || planned;
  const canPlan = !!user?.churchId && user.role !== 'admin' && user.role !== 'guardian';
  const { plan } = usePlan(canPlan && !mine);
  const [reading, setReadingLang] = useState(loadReadingLang);
  const fallback = lastPlace();
  const book = (!mine && findBook(params.book, reading)) || findBook(fallback.book, reading)!;
  const chapter = Math.min(Math.max(Number(params.chapter) || (params.book && !mine ? 1 : fallback.chapter), 1), book.chapters);
  const focusVerse = Number(new URLSearchParams(location.search).get('v')) || 0;

  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [marks, setMarks] = useState<Record<number, BibleMark>>({});
  const [picker, setPicker] = useState(false);
  const [textSize, setTextSize] = useState(loadTextSize);
  const [flash, setFlash] = useState(0);

  // Plano de leitura: a estrela que acabou de acender, e o livro que acabou
  const [earned, setEarned] = useState<Earned | null>(null);
  const [finishedBook, setFinishedBook] = useState<Star | null>(null);
  const placeRef = useRef('');
  placeRef.current = mine ? '' : `${book.id}:${chapter}`;

  // Campeonato: ler o capítulo até ao fim (pelo menos 30 s no capítulo) ou ouvir a voz até ao fim dá pontos
  const readSent = useRef<Set<string>>(new Set());
  const markRead = useCallback((bookId: string, chapterNumber: number) => {
    finishPlace(bookId, chapterNumber);
    const key = `${bookId}:${chapterNumber}`;
    if (readSent.current.has(key)) return;
    readSent.current.add(key);
    api.markBibleRead(bookId, chapterNumber).then(res => {
      const star = res.data?.star as Star | null;
      if (!res.data?.points && !star) return;
      announcePoints();
      if (star) {
        // Quem está lendo este capítulo vê a estrela acender no fim dele; quem só ouve já foi para o seguinte
        setEarned({ star, points: res.data.points, congregation: res.data.congregation });
        if (placeRef.current === key) return;
        if (star.bookDone) return setFinishedBook(star);
        return notify(tr('Estrela acesa: {0}', portion([star])[0]), 'success');
      }
      notify(tr('+{0} pontos{1} por ler a Bíblia', res.data.points, res.data.congregation ? tr(' para a {0}', res.data.congregation) : ''), 'success');
    }).catch(() => readSent.current.delete(key));
  }, []);

  // Leitura em voz alta
  const [readingVerse, setReadingVerse] = useState<number | null>(null);
  const [narrator, setNarrator] = useState<string | null>(null);
  // Quanto já tocou de uma gravação, em segundos (na voz do Google, o versículo destacado já mostra onde vai)
  const [progress, setProgress] = useState<{ now: number; total: number } | null>(null);
  const [voiceState, setVoiceState] = useState<'idle' | 'preparing' | 'playing' | 'paused'>('idle');
  const run = useRef(0);
  const keepReading = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);
  // Partes do capítulo já pedidas ao servidor (a seguinte pede-se enquanto a atual toca)
  const parts = useRef<{ key: string; blobs: Map<number, Promise<Blob | null>> }>({ key: '', blobs: new Map() });

  // Som de fundo
  const ambient = useRef<Ambient | null>(null);
  const [ambientPrefs, setAmbientPrefs] = useState(loadAmbientPrefs);
  const [ambientOn, setAmbientOn] = useState<AmbientKind>('off');
  const [soundMenu, setSoundMenu] = useState(false);
  const soundMenuRef = useRef<HTMLDivElement>(null);

  // Anotação e story
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [story, setStory] = useState<{ text: string; ref: string } | null>(null);
  const [storyTheme, setStoryTheme] = useState(STORY_THEMES[0]);
  const [storyImage, setStoryImage] = useState<{ blob: Blob; url: string } | null>(null);

  const releaseAudio = () => {
    if (audio.current) {
      audio.current.onended = null;
      audio.current.ontimeupdate = null;
      audio.current.onloadedmetadata = null;
      audio.current.onerror = null;
      audio.current.pause();
      audio.current.removeAttribute('src');
      audio.current.load();
    }
    if (audioUrl.current?.startsWith('blob:')) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = null;
    if ('mediaSession' in navigator) {
      for (const action of ['play', 'pause', 'nexttrack'] as MediaSessionAction[]) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch { /* sem controlos */ }
      }
    }
  };

  const stop = useCallback(() => {
    run.current += 1;
    keepReading.current = false;
    silenceDeviceVoice();
    releaseAudio();
    setReadingVerse(null);
    setNarrator(null);
    setProgress(null);
    setVoiceState('idle');
  }, []);

  useEffect(() => () => {
    run.current += 1;
    releaseAudio();
    ambient.current?.close();
  }, []);

  // Outra aba começou a ler: esta para (nunca duas vozes ao mesmo tempo)
  const channel = useRef<BroadcastChannel | null>(null);
  const tabKey = useRef(Math.random().toString(36).slice(2));
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(VOICE_CHANNEL);
    ch.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'playing' && e.data.from !== tabKey.current) stop();
    };
    channel.current = ch;
    return () => { ch.close(); channel.current = null; };
  }, [stop]);

  // Fecha o menu do som de fundo ao tocar fora dele
  useEffect(() => {
    if (!soundMenu) return;
    const close = (e: PointerEvent) => { if (!soundMenuRef.current?.contains(e.target as Node)) setSoundMenu(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [soundMenu]);

  const go = (bookId: string, chapterNumber: number) => {
    navigate(`/biblia/${bookId}/${chapterNumber}`);
    window.scrollTo(0, 0);
  };

  const index = BIBLE_BOOKS.findIndex(b => b.id === book.id);
  const previous = chapter > 1 ? { book: book.id, chapter: chapter - 1 } : index > 0 ? { book: BIBLE_BOOKS[index - 1].id, chapter: BIBLE_BOOKS[index - 1].chapters } : null;
  const next = chapter < book.chapters ? { book: book.id, chapter: chapter + 1 } : index < BIBLE_BOOKS.length - 1 ? { book: BIBLE_BOOKS[index + 1].id, chapter: 1 } : null;
  const nextRef = useRef(next);
  nextRef.current = next;
  // Com o capítulo, o livro dos Salmos em inglês diz-se "Psalm 23"
  const bookTitle = nameWithChapter(book.name);
  const label = (place: { book: string; chapter: number }) => `${nameWithChapter(findBook(place.book, reading)!.name)} ${place.chapter}`;

  // ─── Voz humana (servidor) ─────────────────────────────────────────
  // O capítulo chega em partes: a primeira é curta (a voz começa em poucos segundos) e a seguinte
  // pede-se enquanto a atual toca. O versículo destacado é estimado pela posição no texto da parte.
  const partBlob = (i: number) => {
    const key = `${reading}:${book.id}:${chapter}`;
    if (parts.current.key !== key) parts.current = { key, blobs: new Map() };
    if (!parts.current.blobs.has(i)) parts.current.blobs.set(i, api.getBibleAudio(book.id, chapter, i, reading));
    return parts.current.blobs.get(i)!;
  };

  const playPart = async (list: Verse[], plan: AudioPart[], i: number, from: number, id: number): Promise<boolean> => {
    const player = audio.current!;
    // Se a parte ainda não chegou, o botão mostra "Preparando…"
    const slow = setTimeout(() => { if (run.current === id) setVoiceState('preparing'); }, 400);
    const { from: first, to: last, url } = plan[i];
    const blob = url ? null : await partBlob(i);
    clearTimeout(slow);
    if (run.current !== id) return true;
    if (!url && !blob) return false;
    if (!url && i + 1 < plan.length) void partBlob(i + 1);

    if (audioUrl.current?.startsWith('blob:')) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = url || URL.createObjectURL(blob!);
    player.src = audioUrl.current;

    const inPart = list.filter(v => v.verse >= first && v.verse <= last);
    const texts = [...(i === 0 ? [tr('{0}, capítulo {1}.', bookTitle, chapter)] : []), ...inPart.map(v => v.text)];
    const verseOf = (k: number) => (i === 0 ? (k === 0 ? null : inPart[k - 1].verse) : inPart[k].verse);
    const starts: number[] = [];
    let total = 0;
    for (const text of texts) { starts.push(total); total += text.length + 1; }

    player.onloadedmetadata = () => {
      if (from > first && Number.isFinite(player.duration)) {
        const k = texts.length - inPart.length + inPart.findIndex(v => v.verse === from);
        // Numa gravação o ritmo é o de quem lê: começa um pouco antes, para não cortar o versículo
        if (k > 0) player.currentTime = Math.max(0, (starts[k] / total) * player.duration - (url ? 5 : 0));
      }
    };
    // Destaca o versículo só na voz do Google: numa gravação do capítulo inteiro a conta erraria o versículo,
    // e por isso mostra-se o tempo. A barra só mostra: não se arrasta, para os pontos valerem só para quem ouve.
    player.ontimeupdate = url ? () => {
      if (run.current !== id || !Number.isFinite(player.duration) || !player.duration) return;
      const now = Math.floor(player.currentTime);
      const length = Math.floor(player.duration);
      setProgress(prev => (prev?.now === now && prev.total === length ? prev : { now, total: length }));
    } : () => {
      if (run.current !== id || !player.duration) return;
      const pos = (player.currentTime / player.duration) * total;
      let k = 0;
      while (k + 1 < starts.length && starts[k + 1] <= pos) k++;
      const verse = verseOf(k);
      setReadingVerse(prev => {
        if (verse && verse !== prev) document.getElementById(`v${verse}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return verse;
      });
    };
    player.onended = () => {
      if (run.current !== id) return;
      if (i + 1 < plan.length) {
        void playPart(list, plan, i + 1, plan[i + 1].from, id).then(ok => {
          if (ok || run.current !== id) return;
          stop();
          notify(tr('A voz parou. Toque em Ouvir para continuar.'));
        });
        return;
      }
      setReadingVerse(null);
      setNarrator(null);
      setProgress(null);
      setVoiceState('idle');
      markRead(book.id, chapter);
      const n = nextRef.current;
      if (n) { keepReading.current = true; go(n.book, n.chapter); }
    };

    let waiting: ReturnType<typeof setTimeout> | undefined;
    try {
      const started = player.play();
      if (url) await Promise.race([started, new Promise((_, reject) => { waiting = setTimeout(() => reject(new Error('timeout')), RECORDING_WAIT_MS); })]);
      else await started;
      if (run.current !== id) return true;
      setVoiceState('playing');
      channel.current?.postMessage({ type: 'playing', from: tabKey.current });
      // A ligação caiu a meio da gravação
      if (url) player.onerror = () => {
        if (run.current !== id) return;
        stop();
        notify(tr('A voz parou. Toque em Ouvir para continuar.'));
      };
    } catch (err: any) {
      // A gravação não abriu: quem chamou segue com a voz do Google
      if (url && run.current === id && err?.name !== 'NotAllowedError') return false;
      // O aparelho não deixou tocar sozinho: fica em pausa, à espera de um toque em "Continuar"
      if (run.current === id) setVoiceState('paused');
    } finally {
      clearTimeout(waiting);
    }
    return true;
  };

  const listenWithServer = async (list: Verse[], from: number, id: number, recorded = true): Promise<boolean> => {
    const data: { parts: AudioPart[]; narrator?: string } | null = await api.getBibleAudioPlan(book.id, chapter, reading, recorded).then(res => res.data).catch(() => null);
    if (run.current !== id) return true;
    const plan = data?.parts;
    if (!plan?.length) return false;
    const recording = Boolean(plan[0].url);
    setNarrator(data?.narrator || null);
    setProgress(null);
    const i = Math.max(plan.findIndex(p => from >= p.from && from <= p.to), 0);
    const player = audio.current!;

    // Controlos no ecrã bloqueado (para ouvir deitado, com o telemóvel desligado)
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: `${bookTitle} ${chapter}`, artist: data?.narrator || VERSIONS[reading].name, album: 'Fourux' });
        navigator.mediaSession.setActionHandler('pause', () => { player.pause(); setVoiceState('paused'); });
        navigator.mediaSession.setActionHandler('play', () => { void player.play(); setVoiceState('playing'); });
        navigator.mediaSession.setActionHandler('nexttrack', () => { const n = nextRef.current; if (n) { keepReading.current = true; go(n.book, n.chapter); } });
      } catch { /* navegador sem estes controlos */ }
    }
    if (await playPart(list, plan, i, from, id)) return true;
    return recording && run.current === id ? listenWithServer(list, from, id, false) : false;
  };

  const listen = async (list: Verse[], from = 1) => {
    silenceDeviceVoice();
    releaseAudio();
    // Ainda dentro do toque: libera o leitor no iPhone (ver silence())
    const player = audio.current || (audio.current = new Audio());
    player.preload = 'auto';
    try {
      player.src = silence();
      player.play()?.catch(() => { /* sem som de liberação: segue igual */ });
    } catch { /* leitor sem suporte: segue igual */ }
    const id = ++run.current;
    setVoiceState('preparing');
    // As outras abas param já, antes de a voz chegar
    channel.current?.postMessage({ type: 'playing', from: tabKey.current });
    // O som de fundo escolhido antes começa com a voz
    if (ambientPrefs.kind !== 'off' && ambientOn === 'off') startAmbient(ambientPrefs.kind);
    if (await listenWithServer(list, from, id)) return;
    if (run.current !== id) return;
    stop();
    notify(tr('A voz não está disponível agora. Tente de novo daqui a pouco.'));
  };

  const pauseOrResume = () => {
    const player = audio.current;
    if (!player || !audioUrl.current) return stop();
    if (voiceState === 'paused') {
      void player.play();
      setVoiceState('playing');
    } else {
      player.pause();
      setVoiceState('paused');
    }
  };

  // ─── Som de fundo ──────────────────────────────────────────────────
  const startAmbient = (kind: AmbientKind, volume = ambientPrefs.volume) => {
    if (!ambient.current) ambient.current = new Ambient();
    ambient.current.play(kind, volume);
    setAmbientOn(kind);
  };

  const chooseAmbient = (kind: AmbientKind) => {
    const prefs = { ...ambientPrefs, kind };
    setAmbientPrefs(prefs);
    saveAmbientPrefs(prefs.kind, prefs.volume);
    if (kind === 'off') {
      ambient.current?.stop();
      setAmbientOn('off');
    } else {
      startAmbient(kind);
    }
  };

  const changeVolume = (volume: number) => {
    const prefs = { ...ambientPrefs, volume };
    setAmbientPrefs(prefs);
    saveAmbientPrefs(prefs.kind, prefs.volume);
    ambient.current?.setVolume(volume);
  };

  // ─── Capítulo ──────────────────────────────────────────────────────
  useEffect(() => {
    if (mine) return;
    let alive = true;
    const continuing = keepReading.current;
    keepReading.current = false;
    if (!continuing) stop();
    setVerses(null);
    setError(null);
    setSelected([]);
    setMarks({});
    savePlace(book.id, chapter);
    loadChapter(book.id, chapter, reading)
      .then(list => {
        if (!alive) return;
        setVerses(list);
        if (continuing) void listen(list);
      })
      .catch(err => { if (alive) setError(err.message || tr('Não foi possível carregar o capítulo.')); });
    api.getBibleMarks(book.id, chapter)
      .then(res => {
        if (alive) setMarks(Object.fromEntries((res.data.marks as BibleMark[]).map(m => [m.verse, m])));
      })
      .catch(() => { /* sem grifos: a leitura continua */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, chapter, attempt, mine, reading]);

  // Chegou ao último versículo e ficou pelo menos 30 s no capítulo: conta como lido
  useEffect(() => {
    if (mine || !verses?.length || typeof IntersectionObserver === 'undefined') return;
    const started = Date.now();
    const last = document.getElementById(`v${verses[verses.length - 1].verse}`);
    if (!last) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      const wait = Math.max(0, 30000 - (Date.now() - started));
      timer = setTimeout(() => markRead(book.id, chapter), wait);
    });
    observer.observe(last);
    return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verses, mine]);

  // Vindo da "Minha Bíblia" (?v=16): mostra e destaca o versículo
  useEffect(() => {
    if (!verses || !focusVerse) return;
    const el = document.getElementById(`v${focusVerse}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    setFlash(focusVerse);
    const t = setTimeout(() => setFlash(0), 2400);
    return () => clearTimeout(t);
  }, [verses, focusVerse]);

  const toggle = (verse: number) => setSelected(prev => (prev.includes(verse) ? prev.filter(v => v !== verse) : [...prev, verse]));

  const chosen = useMemo(() => (verses || []).filter(v => selected.includes(v.verse)), [verses, selected]);
  const ref = selected.length ? reference(book.name, chapter, selected) : '';
  const quoteText = chosen.map(v => v.text).join(' ');
  const quote = `"${quoteText}"\n${ref}`;
  const selectedColor = selected.length && selected.every(v => marks[v]?.color === marks[selected[0]]?.color) ? marks[selected[0]]?.color : null;

  const applyMarks = (list: BibleMark[]) => setMarks(Object.fromEntries(list.map(m => [m.verse, m])));

  const highlight = async (color: HighlightColor | null) => {
    const before = marks;
    const verses = [...selected];
    setMarks(prev => {
      const copy = { ...prev };
      for (const v of verses) copy[v] = { ...(copy[v] || { book: book.id, chapter, verse: v, note: null, updatedAt: '' }), color };
      return copy;
    });
    setSelected([]);
    try {
      applyMarks((await api.highlightBibleVerses(book.id, chapter, verses, color, reading)).data.marks);
    } catch (err: any) {
      setMarks(before);
      notify(err?.message || tr('Não foi possível guardar o grifo.'));
    }
  };

  const openNote = (verse: number) => {
    setNoteFor(verse);
    setNoteText(marks[verse]?.note || '');
  };

  const saveNote = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (noteFor === null) return;
    setSavingNote(true);
    try {
      applyMarks((await api.annotateBibleVerse(book.id, chapter, noteFor, noteText, reading)).data.marks);
      setNoteFor(null);
      setSelected([]);
      notify(noteText.trim() ? tr('Anotação guardada') : tr('Anotação apagada'), 'success');
    } catch (err: any) {
      notify(err?.message || tr('Não foi possível guardar a anotação.'));
    } finally {
      setSavingNote(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(quote);
      notify(tr('Versículo copiado'), 'success');
    } catch {
      notify(tr('Não foi possível copiar'));
    }
  };

  // Imagem do story: refeita quando muda o tema
  useEffect(() => {
    if (!story) return;
    let alive = true;
    let url = '';
    renderVerseStory(story.text, story.ref, storyTheme)
      .then(blob => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setStoryImage({ blob, url });
      })
      .catch(() => notify(tr('Não foi possível criar a imagem.')));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [story, storyTheme]);

  const closeStory = () => {
    setStory(null);
    setStoryImage(null);
  };

  const shareStory = async () => {
    if (!storyImage || !story) return;
    const result = await shareVerseStory(storyImage.blob, story.ref);
    if (result === 'downloaded') notify(tr('Imagem guardada. Agora é só publicar no story.'), 'success');
    if (result !== 'cancelled') closeStory();
  };

  const changeSize = (step: number) => {
    const i = Math.min(Math.max(TEXT_SIZES.indexOf(textSize) + step, 0), TEXT_SIZES.length - 1);
    setTextSize(TEXT_SIZES[i]);
    saveTextSize(TEXT_SIZES[i]);
  };

  // Fica no mesmo livro e capítulo, na outra língua
  const changeReading = (value: Lang) => {
    if (value === reading) return;
    stop();
    saveReadingLang(value);
    setReadingLang(value);
  };

  const readRest = () => {
    stop();
    navigate(`/biblia/${book.id}/${chapter}`);
  };

  if (mine) {
    return (
      <div className="page is-narrow">
        <BibleTabs tab={planned ? 'plano' : 'minha'} plan={canPlan} onRead={readRest} />
        {planned && canPlan ? <PlanTab /> : (
          <>
            <ReadingLang value={reading} onChange={changeReading} />
            <MyBible reading={reading} />
          </>
        )}
      </div>
    );
  }

  const category = categoryOf(book.id);
  const starred = !!plan?.kind && inPlan(plan.kind, book.id);
  const version = VERSIONS[reading];
  const readingCode = READING_LANGS.find(option => option.value === reading)!.code;
  const ambientLabel = AMBIENT_OPTIONS.find(o => o.id === ambientOn)?.short;

  return (
    <div className={`page is-narrow bible-page${selected.length ? ' has-sheet' : ''}`} style={{ '--cat': category.color } as React.CSSProperties}>
      <BibleTabs tab="ler" plan={canPlan} onRead={() => {}} />
      {plan && !plan.kind && !plan.left && <PlanInvite year={plan.year} />}
      <ReadingLang value={reading} onChange={changeReading} />

      <header className="bible-hero">
        <button type="button" className="action-btn" disabled={!previous} onClick={() => previous && go(previous.book, previous.chapter)}
          aria-label={previous ? tr('Capítulo anterior: {0}', label(previous)) : tr('Sem capítulo anterior')} title={tr('Capítulo anterior')}>
          <Icon name="chevron-left" />
        </button>
        <button type="button" className="bible-title-btn" onClick={() => setPicker(true)} aria-haspopup="dialog" aria-label={tr('{0} {1}. Escolher outro livro ou capítulo', bookTitle, chapter)}>
          <span className="bible-title-cat">{category.name}</span>
          <span className="bible-title">{bookTitle} {chapter} <Icon name="chevron-down" size={20} /></span>
        </button>
        <button type="button" className="action-btn" disabled={!next} onClick={() => next && go(next.book, next.chapter)}
          aria-label={next ? tr('Próximo capítulo: {0}', label(next)) : tr('Sem próximo capítulo')} title={tr('Próximo capítulo')}>
          <Icon name="chevron-right" />
        </button>
      </header>

      <div className="bible-toolbar" role="toolbar" aria-label={tr('Leitura')}>
        {voiceState === 'idle' ? (
          <button type="button" className="bible-listen" disabled={!verses}
            onClick={() => verses && void listen(verses, selected.length ? Math.min(...selected) : 1)}>
            <Icon name="headphones" size={20} /> {tr('Ouvir')}
          </button>
        ) : voiceState === 'preparing' ? (
          <button type="button" className="bible-listen is-busy" onClick={stop}>
            <span uk-spinner="ratio: 0.6"></span> {tr('A preparar a voz…')}
          </button>
        ) : (
          <span className="bible-listen-group">
            <button type="button" className="bible-listen is-on" onClick={pauseOrResume}>
              <Icon name={voiceState === 'paused' ? 'play' : audioUrl.current ? 'pause' : 'stop'} size={20} />
              {voiceState === 'paused' ? tr('Continuar') : audioUrl.current ? tr('Pausar') : tr('Parar')}
            </button>
            {audioUrl.current && (
              <button type="button" className="action-btn" onClick={stop} aria-label={tr('Parar a leitura')} title={tr('Parar')}>
                <Icon name="stop" size={18} />
              </button>
            )}
          </span>
        )}

        {ambientSupported && (
          <div className="bible-sound" ref={soundMenuRef}>
            <button type="button" className={`bible-tool${ambientOn !== 'off' ? ' is-on' : ''}`} aria-expanded={soundMenu}
              onClick={() => setSoundMenu(open => !open)} title={tr('Som de fundo')}>
              <Icon name={ambientOn === 'calma' ? 'waves' : 'rain'} size={20} />
              <span className={`bible-tool-label${ambientOn === 'off' ? ' is-optional' : ''}`}>{ambientOn !== 'off' ? ambientLabel : tr('Som de fundo')}</span>
            </button>
            {soundMenu && (
              <div className="bible-sound-menu" role="menu">
                {AMBIENT_OPTIONS.map(option => (
                  <button key={option.id} type="button" role="menuitemradio" aria-checked={ambientOn === option.id}
                    className={`bible-sound-option${ambientOn === option.id ? ' is-active' : ''}`}
                    onClick={() => { chooseAmbient(option.id); if (option.id === 'off') setSoundMenu(false); }}>
                    <Icon name={option.icon} size={18} /> {option.label}
                    {ambientOn === option.id && <Icon name="check" size={16} className="bible-sound-check" />}
                  </button>
                ))}
                <label className="bible-sound-volume">
                  <span>{tr('Volume')}</span>
                  <input type="range" min={0.05} max={1} step={0.05} value={ambientPrefs.volume}
                    onChange={e => changeVolume(Number(e.target.value))} aria-label={tr('Volume do som de fundo')} />
                </label>
              </div>
            )}
          </div>
        )}

        <span className="bible-size" role="group" aria-label={tr('Tamanho da letra')}>
          <button type="button" className="action-btn" onClick={() => changeSize(-1)} disabled={textSize === TEXT_SIZES[0]} aria-label={tr('Letra menor')} title={tr('Letra menor')}>
            <Icon name="text-smaller" size={20} />
          </button>
          <button type="button" className="action-btn" onClick={() => changeSize(1)} disabled={textSize === TEXT_SIZES[TEXT_SIZES.length - 1]} aria-label={tr('Letra maior')} title={tr('Letra maior')}>
            <Icon name="text-bigger" size={20} />
          </button>
        </span>
      </div>

      {narrator && voiceState !== 'idle' && <p className="bible-narrator" role="status">{tr('Lido por {0}', narrator)}</p>}
      {progress && voiceState !== 'idle' && (
        <div className="bible-progress">
          <span>{clock(progress.now)}</span>
          <progress max={progress.total} value={progress.now} aria-label={tr('Quanto já tocou do capítulo')} />
          <span>{clock(progress.total)}</span>
        </div>
      )}

      <article className="bible-text" lang={readingCode} aria-labelledby="bible-heading" aria-busy={!verses && !error}>
        <h2 id="bible-heading" className="visually-hidden">{bookTitle} {chapter}</h2>
        {error ? (
          <EmptyState icon="warning" title={error} text={tr('Verifique a conexão com a internet.')}
            action={<button type="button" className="uk-button uk-button-default" onClick={() => setAttempt(a => a + 1)}>{tr('Tentar de novo')}</button>} />
        ) : !verses ? (
          <div className="loading-block" role="status" aria-label={tr('Carregando o capítulo')}><span uk-spinner="ratio: 1"></span></div>
        ) : (
          <>
            {chapter === 1 && <p className="bible-chapter-mark" aria-hidden="true">{book.name}</p>}
            <p className="bible-verses" style={{ fontSize: `${textSize}px` }}>
              {verses.map(v => {
                const mark = marks[v.verse];
                const cls = ['bible-verse', mark?.color && `hl-${mark.color}`, readingVerse === v.verse && 'is-reading', flash === v.verse && 'is-flash']
                  .filter(Boolean).join(' ');
                return (
                  <React.Fragment key={v.verse}>
                    <span id={`v${v.verse}`} role="button" tabIndex={0} className={cls} aria-pressed={selected.includes(v.verse)}
                      aria-label={tr('Versículo {0}{1}{2}: {3}', v.verse, mark?.color ? tr(', grifado a {0}', (HIGHLIGHTS.find(h => h.id === mark.color)?.label || mark.color).toLowerCase()) : '', mark?.note ? tr(', com anotação') : '', v.text)}
                      onClick={() => toggle(v.verse)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(v.verse); } }}>
                      <sup className="bible-num" aria-hidden="true">{v.verse}</sup>
                      <span aria-hidden="true">{v.text}</span>
                    </span>
                    {mark?.note && (
                      <button type="button" className="bible-note-dot" onClick={() => openNote(v.verse)}
                        aria-label={tr('Ver a anotação do versículo {0}', v.verse)} title={mark.note}>
                        <Icon name="note" size={14} />
                      </button>
                    )}{' '}
                  </React.Fragment>
                );
              })}
            </p>
          </>
        )}

        {starred && verses && (
          <ChapterStar key={`${book.id}:${chapter}`} plan={plan!} book={book.id} chapter={chapter} earned={earned && placeRef.current === `${earned.star.book}:${earned.star.chapter}` ? earned : null}
            onBookDone={setFinishedBook} />
        )}

        <nav className="bible-pager" aria-label={tr('Capítulos')}>
          {previous ? (
            <button type="button" className="uk-button uk-button-default" onClick={() => go(previous.book, previous.chapter)}>
              <Icon name="chevron-left" size={18} /> {label(previous)}
            </button>
          ) : <span />}
          {next && (
            // No plano, o botão principal é o da estrela
            <button type="button" className={`uk-button ${starred ? 'uk-button-default' : 'uk-button-primary'}`} onClick={() => go(next.book, next.chapter)}>
              {label(next)} <Icon name="chevron-right" size={18} />
            </button>
          )}
        </nav>
      </article>
      <p className="bible-note">
        <a href={version.site} target="_blank" rel="noreferrer">{version.name}</a>{trx(', {0}. Grifos e anotações são só seus.', <a href={version.licenseSite} target="_blank" rel="noreferrer">{version.license}</a>)}
      </p>

      {selected.length > 0 && !noteFor && !story && (
        <div className="bible-sheet" role="region" aria-label={tr('Versículos escolhidos')}>
          <div className="bible-sheet-row">
            <span className="bible-actions-ref">{ref}</span>
            <button type="button" className="action-btn" aria-label={tr('Desmarcar versículos')} onClick={() => setSelected([])}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="bible-sheet-row bible-colors" role="group" aria-label={tr('Grifar')}>
            {HIGHLIGHTS.map(h => (
              <button key={h.id} type="button" className={`hl-swatch hl-${h.id}${selectedColor === h.id ? ' is-active' : ''}`}
                aria-label={tr('Grifar a {0}', h.label.toLowerCase())} aria-pressed={selectedColor === h.id}
                onClick={() => void highlight(selectedColor === h.id ? null : h.id)} />
            ))}
            {selected.some(v => marks[v]?.color) && (
              <button type="button" className="ghost-btn bible-unmark" onClick={() => void highlight(null)}>{tr('Tirar grifo')}</button>
            )}
          </div>
          <div className="bible-sheet-row bible-sheet-actions">
            <button type="button" className="bible-sheet-btn" onClick={() => openNote(Math.min(...selected))}>
              <Icon name="note" size={20} /> {marks[Math.min(...selected)]?.note ? tr('Anotação') : tr('Anotar')}
            </button>
            <button type="button" className="bible-sheet-btn is-story" onClick={() => setStory({ text: quoteText, ref })}>
              <Icon name="sparkles" size={20} /> {tr('Story')}
            </button>
            <button type="button" className="bible-sheet-btn" onClick={() => { openComposer('post', quote); setSelected([]); }}>
              <Icon name="send" size={20} /> {tr('No feed')}
            </button>
            <button type="button" className="bible-sheet-btn" onClick={() => void copy()}>
              <Icon name="copy" size={20} /> {tr('Copiar')}
            </button>
          </div>
        </div>
      )}

      {finishedBook && <BookDone star={finishedBook} year={plan?.year || new Date().getFullYear()} onClose={() => setFinishedBook(null)} />}

      {picker && (
        <BiblePicker current={{ book: book.id, chapter }} reading={reading} onClose={() => setPicker(false)}
          onPick={(b, c) => { setPicker(false); go(b, c); }} />
      )}

      {noteFor !== null && (
        <Modal title={tr('Anotação · {0} {1}:{2}', bookTitle, chapter, noteFor)} onClose={() => setNoteFor(null)} onSubmit={saveNote}
          footer={(
            <>
              {marks[noteFor]?.note && (
                <button type="button" className="uk-button uk-button-default" disabled={savingNote}
                  onClick={() => { setNoteText(''); }}>{tr('Limpar')}</button>
              )}
              <button type="submit" className="uk-button uk-button-primary" disabled={savingNote}>
                {savingNote ? tr('A guardar…') : tr('Guardar')}
              </button>
            </>
          )}>
          <blockquote className="bible-note-verse">{verses?.find(v => v.verse === noteFor)?.text}</blockquote>
          <label className="visually-hidden" htmlFor="bible-note-text">{tr('A sua anotação')}</label>
          <textarea id="bible-note-text" className="uk-textarea bible-note-input" rows={6} maxLength={2000} data-autofocus
            placeholder={tr('O que Deus falou com você neste versículo? Só você vê esta anotação.')}
            value={noteText} onChange={e => setNoteText(e.target.value)} />
          <p className="bible-note-count">{noteText.length}/2000</p>
        </Modal>
      )}

      {story && (
        <Modal title={tr('Versículo para o story')} onClose={closeStory} width={460}
          footer={(
            <button type="button" className="uk-button uk-button-primary" disabled={!storyImage} onClick={() => void shareStory()}>
              <Icon name="share" size={18} /> {tr('Compartilhar')}
            </button>
          )}>
          <div className="story-preview">
            {storyImage ? <img src={storyImage.url} alt={tr('Imagem com {0}', story.ref)} /> : <span uk-spinner="ratio: 1"></span>}
          </div>
          <div className="story-themes" role="radiogroup" aria-label={tr('Fundo')}>
            {STORY_THEMES.map(theme => (
              <button key={theme.id} type="button" role="radio" aria-checked={storyTheme.id === theme.id}
                className={`story-theme${storyTheme.id === theme.id ? ' is-active' : ''}`}
                style={{ background: `linear-gradient(160deg, ${theme.from}, ${theme.to})` }}
                onClick={() => setStoryTheme(theme)} aria-label={theme.label} title={theme.label} />
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Bible;
