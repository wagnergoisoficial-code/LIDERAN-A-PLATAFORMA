import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import UIkit from 'uikit';
import {
  BIBLE_BOOKS, BibleMark, HIGHLIGHTS, HighlightColor, TEXT_SIZES, Verse, categoryOf, findBook, lastPlace,
  loadChapter, loadTextSize, reference, savePlace, saveTextSize,
} from '../lib/bible';
import { Ambient, AmbientKind, ambientSupported, loadAmbientPrefs, saveAmbientPrefs } from '../lib/ambient';
import { STORY_THEMES, renderVerseStory, shareVerseStory } from '../lib/verseStory';
import { api } from '../services/api';
import { useComposer } from '../components/Composer';
import BiblePicker from '../components/BiblePicker';
import MyBible from '../components/MyBible';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
const notify = (message: string, status: 'success' | 'danger' = 'danger') => UIkit.notification({ message, status, pos: 'top-right', timeout: 6000 });

// Dentro do WhatsApp, Instagram ou Facebook (Android) não há leitura em voz alta: abre a mesma página no Chrome
const openInChrome = () => {
  const { host, pathname, search, href } = window.location;
  window.location.href = `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
};

// Voz do aparelho (quando a voz humana do servidor não está ligada): de preferência masculina e natural
const deviceVoice = () => {
  const voices = window.speechSynthesis.getVoices();
  const brazilian = voices.filter(v => v.lang.replace('_', '-').toLowerCase() === 'pt-br');
  const natural = (v: SpeechSynthesisVoice) => /google|natural|enhanced|premium|neural|online|aprimorad|melhorad/i.test(v.name);
  const male = (v: SpeechSynthesisVoice) => /antonio|daniel|felipe|ricardo|fabio|humberto|donato|julio|male|mascul/i.test(v.name);
  return brazilian.find(v => male(v) && natural(v)) || brazilian.find(male) || brazilian.find(natural) || brazilian[0]
    || voices.find(v => v.lang.toLowerCase().startsWith('pt'));
};

// A voz humana do servidor: 'off' depois da primeira recusa, para não esperar por ela em cada capítulo
let serverVoice: 'unknown' | 'on' | 'off' = 'unknown';

const AMBIENT_OPTIONS: { id: AmbientKind; label: string; short: string; icon: 'rain' | 'waves' | 'close' }[] = [
  { id: 'chuva', label: 'Chuva', short: 'Chuva', icon: 'rain' },
  { id: 'calma', label: 'Música calma', short: 'Calma', icon: 'waves' },
  { id: 'off', label: 'Sem som', short: 'Sem som', icon: 'close' },
];

/** Separadores "Ler" e "Minha Bíblia". */
const BibleTabs: React.FC<{ mine: boolean; onRead: () => void }> = ({ mine, onRead }) => {
  const navigate = useNavigate();
  return (
    <nav className="bible-tabs" aria-label="Bíblia">
      <button type="button" className={`bible-tab${!mine ? ' is-active' : ''}`} aria-current={!mine ? 'page' : undefined} onClick={onRead}>
        <Icon name="book" size={18} /> Ler
      </button>
      <button type="button" className={`bible-tab${mine ? ' is-active' : ''}`} aria-current={mine ? 'page' : undefined} onClick={() => navigate('/biblia/minha')}>
        <Icon name="highlight" size={18} /> Minha Bíblia
      </button>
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
  const mine = location.pathname.replace(/\/+$/, '') === '/biblia/minha';
  const fallback = lastPlace();
  const book = (!mine && findBook(params.book)) || findBook(fallback.book)!;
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

  // Leitura em voz alta
  const [reading, setReading] = useState<number | null>(null);
  const [voiceState, setVoiceState] = useState<'idle' | 'preparing' | 'playing' | 'paused'>('idle');
  const run = useRef(0);
  const keepReading = useRef(false);
  const started = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);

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
      audio.current.pause();
      audio.current.removeAttribute('src');
      audio.current.load();
    }
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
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
    if (canSpeak) window.speechSynthesis.cancel();
    releaseAudio();
    setReading(null);
    setVoiceState('idle');
  }, []);

  useEffect(() => () => {
    run.current += 1;
    if (canSpeak) window.speechSynthesis.cancel();
    releaseAudio();
    ambient.current?.close();
  }, []);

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
  const label = (place: { book: string; chapter: number }) => `${findBook(place.book)!.name} ${place.chapter}`;

  // ─── Voz do aparelho ───────────────────────────────────────────────
  const listenWithDevice = (list: Verse[], from: number, id: number) => {
    if (!canSpeak) {
      setVoiceState('idle');
      if (/Android/i.test(navigator.userAgent)) {
        notify('Dentro desta app a leitura em voz alta não funciona. A abrir no Chrome…', 'success');
        setTimeout(openInChrome, 1200);
      } else {
        notify('Este navegador não lê em voz alta. Abra a Fourux no Safari ou no Chrome.');
      }
      return;
    }
    const synth = window.speechSynthesis;
    // No Chrome do Android, falar logo a seguir a cancelar perde a primeira frase: espera um instante
    const busy = synth.speaking || synth.pending;
    synth.cancel();
    const voice = deviceVoice();
    const queue = list.filter(v => v.verse >= from);
    queue.forEach((v, i) => {
      const speech = new SpeechSynthesisUtterance(i === 0 && from === 1 ? `${book.name}, capítulo ${chapter}. ${v.text}` : v.text);
      speech.lang = voice?.lang || 'pt-BR';
      if (voice) speech.voice = voice;
      // Um pouco mais grave e pausada: mais firme
      speech.pitch = 0.85;
      speech.rate = 0.95;
      speech.onstart = () => {
        if (run.current !== id) return;
        started.current = true;
        setVoiceState('playing');
        setReading(v.verse);
        document.getElementById(`v${v.verse}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      };
      speech.onerror = event => {
        if (run.current !== id || event.error === 'interrupted' || event.error === 'canceled') return;
        stop();
        notify('Não foi possível ler em voz alta. Confira a voz do telemóvel em Definições → Acessibilidade → Conversão de texto em voz.');
      };
      if (i === queue.length - 1) {
        speech.onend = () => {
          if (run.current !== id) return;
          setReading(null);
          setVoiceState('idle');
          const n = nextRef.current;
          if (n) { keepReading.current = true; go(n.book, n.chapter); }
        };
      }
      if (busy) setTimeout(() => { if (run.current === id) synth.speak(speech); }, 120);
      else synth.speak(speech);
    });
    started.current = false;
    setTimeout(() => {
      if (run.current !== id || started.current) return;
      stop();
      notify('A leitura não começou. Confira se o telemóvel tem voz em português em Definições → Acessibilidade → Conversão de texto em voz.');
    }, 6000);
  };

  // ─── Voz humana (servidor) ─────────────────────────────────────────
  // O áudio é um ficheiro só por capítulo: o versículo destacado é estimado pela posição no texto
  const listenWithServer = async (list: Verse[], from: number, id: number) => {
    const blob = await api.getBibleAudio(book.id, chapter);
    if (run.current !== id) return true;
    if (!blob) {
      serverVoice = 'off';
      return false;
    }
    serverVoice = 'on';
    releaseAudio();
    const player = audio.current || (audio.current = new Audio());
    audioUrl.current = URL.createObjectURL(blob);
    player.src = audioUrl.current;

    const parts = [`${book.name}, capítulo ${chapter}.`, ...list.map(v => v.text)];
    const starts: number[] = [];
    let total = 0;
    for (const part of parts) { starts.push(total); total += part.length + 1; }
    const verseAt = (fraction: number) => {
      const pos = fraction * total;
      let i = 0;
      while (i + 1 < starts.length && starts[i + 1] <= pos) i++;
      return i === 0 ? null : list[i - 1].verse;
    };

    player.onloadedmetadata = () => {
      if (from > 1 && Number.isFinite(player.duration)) {
        const i = list.findIndex(v => v.verse === from) + 1;
        if (i > 0) player.currentTime = (starts[i] / total) * player.duration;
      }
    };
    player.ontimeupdate = () => {
      if (run.current !== id || !player.duration) return;
      const verse = verseAt(player.currentTime / player.duration);
      setReading(prev => {
        if (verse && verse !== prev) document.getElementById(`v${verse}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return verse;
      });
    };
    player.onended = () => {
      if (run.current !== id) return;
      setReading(null);
      setVoiceState('idle');
      const n = nextRef.current;
      if (n) { keepReading.current = true; go(n.book, n.chapter); }
    };

    // Controlos no ecrã bloqueado (para ouvir deitado, com o telemóvel desligado)
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: `${book.name} ${chapter}`, artist: 'Bíblia Livre', album: 'Fourux' });
        navigator.mediaSession.setActionHandler('pause', () => { player.pause(); setVoiceState('paused'); });
        navigator.mediaSession.setActionHandler('play', () => { void player.play(); setVoiceState('playing'); });
        navigator.mediaSession.setActionHandler('nexttrack', () => { const n = nextRef.current; if (n) { keepReading.current = true; go(n.book, n.chapter); } });
      } catch { /* navegador sem estes controlos */ }
    }

    try {
      await player.play();
      setVoiceState('playing');
    } catch {
      setVoiceState('paused');
    }
    return true;
  };

  const listen = async (list: Verse[], from = 1) => {
    if (canSpeak) window.speechSynthesis.cancel();
    releaseAudio();
    const id = ++run.current;
    setVoiceState('preparing');
    // O som de fundo escolhido antes começa com a voz
    if (ambientPrefs.kind !== 'off' && ambientOn === 'off') startAmbient(ambientPrefs.kind);
    if (serverVoice !== 'off' && (await listenWithServer(list, from, id))) return;
    if (run.current !== id) return;
    listenWithDevice(list, from, id);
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
    loadChapter(book.id, chapter)
      .then(list => {
        if (!alive) return;
        setVerses(list);
        if (continuing) void listen(list);
      })
      .catch(err => { if (alive) setError(err.message || 'Não foi possível carregar o capítulo.'); });
    api.getBibleMarks(book.id, chapter)
      .then(res => {
        if (alive) setMarks(Object.fromEntries((res.data.marks as BibleMark[]).map(m => [m.verse, m])));
      })
      .catch(() => { /* sem grifos: a leitura continua */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, chapter, attempt, mine]);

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
      applyMarks((await api.highlightBibleVerses(book.id, chapter, verses, color)).data.marks);
    } catch (err: any) {
      setMarks(before);
      notify(err?.message || 'Não foi possível guardar o grifo.');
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
      applyMarks((await api.annotateBibleVerse(book.id, chapter, noteFor, noteText)).data.marks);
      setNoteFor(null);
      setSelected([]);
      notify(noteText.trim() ? 'Anotação guardada' : 'Anotação apagada', 'success');
    } catch (err: any) {
      notify(err?.message || 'Não foi possível guardar a anotação.');
    } finally {
      setSavingNote(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(quote);
      notify('Versículo copiado', 'success');
    } catch {
      notify('Não foi possível copiar');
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
      .catch(() => notify('Não foi possível criar a imagem.'));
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
    if (result === 'downloaded') notify('Imagem guardada. Agora é só publicar no story.', 'success');
    if (result !== 'cancelled') closeStory();
  };

  const changeSize = (step: number) => {
    const i = Math.min(Math.max(TEXT_SIZES.indexOf(textSize) + step, 0), TEXT_SIZES.length - 1);
    setTextSize(TEXT_SIZES[i]);
    saveTextSize(TEXT_SIZES[i]);
  };

  const readRest = () => {
    stop();
    navigate(`/biblia/${book.id}/${chapter}`);
  };

  if (mine) {
    return (
      <div className="page is-narrow">
        <BibleTabs mine onRead={readRest} />
        <MyBible />
      </div>
    );
  }

  const category = categoryOf(book.id);
  const ambientLabel = AMBIENT_OPTIONS.find(o => o.id === ambientOn)?.short;

  return (
    <div className={`page is-narrow bible-page${selected.length ? ' has-sheet' : ''}`} style={{ '--cat': category.color } as React.CSSProperties}>
      <BibleTabs mine={false} onRead={() => {}} />

      <header className="bible-hero">
        <button type="button" className="action-btn" disabled={!previous} onClick={() => previous && go(previous.book, previous.chapter)}
          aria-label={previous ? `Capítulo anterior: ${label(previous)}` : 'Sem capítulo anterior'} title="Capítulo anterior">
          <Icon name="chevron-left" />
        </button>
        <button type="button" className="bible-title-btn" onClick={() => setPicker(true)} aria-haspopup="dialog" aria-label={`${book.name} ${chapter}. Escolher outro livro ou capítulo`}>
          <span className="bible-title-cat">{category.name}</span>
          <span className="bible-title">{book.name} {chapter} <Icon name="chevron-down" size={20} /></span>
        </button>
        <button type="button" className="action-btn" disabled={!next} onClick={() => next && go(next.book, next.chapter)}
          aria-label={next ? `Próximo capítulo: ${label(next)}` : 'Sem próximo capítulo'} title="Próximo capítulo">
          <Icon name="chevron-right" />
        </button>
      </header>

      <div className="bible-toolbar" role="toolbar" aria-label="Leitura">
        {voiceState === 'idle' ? (
          <button type="button" className="bible-listen" disabled={!verses}
            onClick={() => verses && void listen(verses, selected.length ? Math.min(...selected) : 1)}>
            <Icon name="headphones" size={20} /> Ouvir
          </button>
        ) : voiceState === 'preparing' ? (
          <button type="button" className="bible-listen is-busy" onClick={stop}>
            <span uk-spinner="ratio: 0.6"></span> A preparar a voz…
          </button>
        ) : (
          <span className="bible-listen-group">
            <button type="button" className="bible-listen is-on" onClick={pauseOrResume}>
              <Icon name={voiceState === 'paused' ? 'play' : audioUrl.current ? 'pause' : 'stop'} size={20} />
              {voiceState === 'paused' ? 'Continuar' : audioUrl.current ? 'Pausar' : 'Parar'}
            </button>
            {audioUrl.current && (
              <button type="button" className="action-btn" onClick={stop} aria-label="Parar a leitura" title="Parar">
                <Icon name="stop" size={18} />
              </button>
            )}
          </span>
        )}

        {ambientSupported && (
          <div className="bible-sound" ref={soundMenuRef}>
            <button type="button" className={`bible-tool${ambientOn !== 'off' ? ' is-on' : ''}`} aria-expanded={soundMenu}
              onClick={() => setSoundMenu(open => !open)} title="Som de fundo">
              <Icon name={ambientOn === 'calma' ? 'waves' : 'rain'} size={20} />
              <span className={`bible-tool-label${ambientOn === 'off' ? ' is-optional' : ''}`}>{ambientOn !== 'off' ? ambientLabel : 'Som de fundo'}</span>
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
                  <span>Volume</span>
                  <input type="range" min={0.05} max={1} step={0.05} value={ambientPrefs.volume}
                    onChange={e => changeVolume(Number(e.target.value))} aria-label="Volume do som de fundo" />
                </label>
              </div>
            )}
          </div>
        )}

        <span className="bible-size" role="group" aria-label="Tamanho da letra">
          <button type="button" className="action-btn" onClick={() => changeSize(-1)} disabled={textSize === TEXT_SIZES[0]} aria-label="Letra menor" title="Letra menor">
            <Icon name="text-smaller" size={20} />
          </button>
          <button type="button" className="action-btn" onClick={() => changeSize(1)} disabled={textSize === TEXT_SIZES[TEXT_SIZES.length - 1]} aria-label="Letra maior" title="Letra maior">
            <Icon name="text-bigger" size={20} />
          </button>
        </span>
      </div>

      <article className="bible-text" aria-labelledby="bible-heading" aria-busy={!verses && !error}>
        <h2 id="bible-heading" className="visually-hidden">{book.name} {chapter}</h2>
        {error ? (
          <EmptyState icon="warning" title={error} text="Verifique a conexão com a internet."
            action={<button type="button" className="uk-button uk-button-default" onClick={() => setAttempt(a => a + 1)}>Tentar de novo</button>} />
        ) : !verses ? (
          <div className="loading-block" role="status" aria-label="Carregando o capítulo"><span uk-spinner="ratio: 1"></span></div>
        ) : (
          <>
            {chapter === 1 && <p className="bible-chapter-mark" aria-hidden="true">{book.name}</p>}
            <p className="bible-verses" style={{ fontSize: `${textSize}px` }}>
              {verses.map(v => {
                const mark = marks[v.verse];
                const cls = ['bible-verse', mark?.color && `hl-${mark.color}`, reading === v.verse && 'is-reading', flash === v.verse && 'is-flash']
                  .filter(Boolean).join(' ');
                return (
                  <React.Fragment key={v.verse}>
                    <span id={`v${v.verse}`} role="button" tabIndex={0} className={cls} aria-pressed={selected.includes(v.verse)}
                      aria-label={`Versículo ${v.verse}${mark?.color ? `, grifado a ${mark.color}` : ''}${mark?.note ? ', com anotação' : ''}: ${v.text}`}
                      onClick={() => toggle(v.verse)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(v.verse); } }}>
                      <sup className="bible-num" aria-hidden="true">{v.verse}</sup>
                      <span aria-hidden="true">{v.text}</span>
                    </span>
                    {mark?.note && (
                      <button type="button" className="bible-note-dot" onClick={() => openNote(v.verse)}
                        aria-label={`Ver a anotação do versículo ${v.verse}`} title={mark.note}>
                        <Icon name="note" size={14} />
                      </button>
                    )}{' '}
                  </React.Fragment>
                );
              })}
            </p>
          </>
        )}

        <nav className="bible-pager" aria-label="Capítulos">
          {previous ? (
            <button type="button" className="uk-button uk-button-default" onClick={() => go(previous.book, previous.chapter)}>
              <Icon name="chevron-left" size={18} /> {label(previous)}
            </button>
          ) : <span />}
          {next && (
            <button type="button" className="uk-button uk-button-primary" onClick={() => go(next.book, next.chapter)}>
              {label(next)} <Icon name="chevron-right" size={18} />
            </button>
          )}
        </nav>
      </article>
      <p className="bible-note">
        <a href="https://sites.google.com/site/biblialivre" target="_blank" rel="noreferrer">Bíblia Livre</a>, licença{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/br/" target="_blank" rel="noreferrer">Creative Commons Atribuição 3.0 Brasil</a>.
        {' '}Grifos e anotações são só seus.
      </p>

      {selected.length > 0 && !noteFor && !story && (
        <div className="bible-sheet" role="region" aria-label="Versículos escolhidos">
          <div className="bible-sheet-row">
            <span className="bible-actions-ref">{ref}</span>
            <button type="button" className="action-btn" aria-label="Desmarcar versículos" onClick={() => setSelected([])}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="bible-sheet-row bible-colors" role="group" aria-label="Grifar">
            {HIGHLIGHTS.map(h => (
              <button key={h.id} type="button" className={`hl-swatch hl-${h.id}${selectedColor === h.id ? ' is-active' : ''}`}
                aria-label={`Grifar a ${h.label.toLowerCase()}`} aria-pressed={selectedColor === h.id}
                onClick={() => void highlight(selectedColor === h.id ? null : h.id)} />
            ))}
            {selected.some(v => marks[v]?.color) && (
              <button type="button" className="ghost-btn bible-unmark" onClick={() => void highlight(null)}>Tirar grifo</button>
            )}
          </div>
          <div className="bible-sheet-row bible-sheet-actions">
            <button type="button" className="bible-sheet-btn" onClick={() => openNote(Math.min(...selected))}>
              <Icon name="note" size={20} /> {marks[Math.min(...selected)]?.note ? 'Anotação' : 'Anotar'}
            </button>
            <button type="button" className="bible-sheet-btn is-story" onClick={() => setStory({ text: quoteText, ref })}>
              <Icon name="sparkles" size={20} /> Story
            </button>
            <button type="button" className="bible-sheet-btn" onClick={() => { openComposer('post', quote); setSelected([]); }}>
              <Icon name="send" size={20} /> No feed
            </button>
            <button type="button" className="bible-sheet-btn" onClick={() => void copy()}>
              <Icon name="copy" size={20} /> Copiar
            </button>
          </div>
        </div>
      )}

      {picker && (
        <BiblePicker current={{ book: book.id, chapter }} onClose={() => setPicker(false)}
          onPick={(b, c) => { setPicker(false); go(b, c); }} />
      )}

      {noteFor !== null && (
        <Modal title={`Anotação · ${book.name} ${chapter}:${noteFor}`} onClose={() => setNoteFor(null)} onSubmit={saveNote}
          footer={(
            <>
              {marks[noteFor]?.note && (
                <button type="button" className="uk-button uk-button-default" disabled={savingNote}
                  onClick={() => { setNoteText(''); }}>Limpar</button>
              )}
              <button type="submit" className="uk-button uk-button-primary" disabled={savingNote}>
                {savingNote ? 'A guardar…' : 'Guardar'}
              </button>
            </>
          )}>
          <blockquote className="bible-note-verse">{verses?.find(v => v.verse === noteFor)?.text}</blockquote>
          <label className="visually-hidden" htmlFor="bible-note-text">A sua anotação</label>
          <textarea id="bible-note-text" className="uk-textarea bible-note-input" rows={6} maxLength={2000} data-autofocus
            placeholder="O que Deus falou com você neste versículo? Só você vê esta anotação."
            value={noteText} onChange={e => setNoteText(e.target.value)} />
          <p className="bible-note-count">{noteText.length}/2000</p>
        </Modal>
      )}

      {story && (
        <Modal title="Versículo para o story" onClose={closeStory} width={460}
          footer={(
            <button type="button" className="uk-button uk-button-primary" disabled={!storyImage} onClick={() => void shareStory()}>
              <Icon name="share" size={18} /> Compartilhar
            </button>
          )}>
          <div className="story-preview">
            {storyImage ? <img src={storyImage.url} alt={`Imagem com ${story.ref}`} /> : <span uk-spinner="ratio: 1"></span>}
          </div>
          <div className="story-themes" role="radiogroup" aria-label="Fundo">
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
