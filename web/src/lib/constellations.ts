import { tr } from './i18n';

// O céu do plano de leitura: cada livro da Bíblia é um desenho feito de estrelas, uma por capítulo, como num "ligue os
// pontos". O traço entre duas estrelas acende quando os dois capítulos foram lidos; com o livro todo, o desenho aparece.

type Point = [number, number];

// O desenho de cada livro, num quadrado de 100 por 100, pela ordem em que o traço corre: M (começa), L (reta),
// C (curva), Z (fecha) e O (círculo: centro e raio). symbol: o que é, e o versículo de onde vem. main: nos livros
// curtos, quantos traços ficam com as estrelas (os outros são detalhes).
interface Drawing { path: string; symbol: string; verse: string; main?: number }
const DRAWINGS: Record<string, Drawing> = {
  // ── Lei ──
  GEN: { symbol: tr('A árvore da vida'), verse: '2:9', path: 'M44 92 C47 80 47 70 44 60 C30 67 14 59 16 45 C5 37 12 19 27 20 C31 7 50 4 58 13 C70 6 86 16 84 31 C95 39 90 57 76 57 C70 65 61 65 56 60 C53 70 53 80 56 92 M24 92 L76 92 O33 41 4 O52 29 4 O69 42 4' },
  EXO: { symbol: tr('As tábuas da Lei'), verse: '31:18', path: 'M12 88 L12 34 C12 12 48 12 48 34 L48 88 Z M52 88 L52 34 C52 12 88 12 88 34 L88 88 Z M21 42 L39 42 M21 54 L39 54 M21 66 L39 66 M61 42 L79 42 M61 54 L79 54 M61 66 L79 66' },
  LEV: { symbol: tr('O fogo do altar'), verse: '6:13', path: 'M20 92 L20 60 L10 60 L10 48 L22 54 L78 54 L90 48 L90 60 L80 60 L80 92 Z M50 54 C34 44 40 28 52 8 C54 24 68 38 50 54 M34 54 C24 46 28 36 34 26 C37 36 42 44 38 54 M66 54 C76 46 72 36 68 28 C64 38 60 44 62 54' },
  NUM: { symbol: tr('As tendas de Jacó'), verse: '24:5', path: 'M36 20 L8 84 L66 84 L36 20 L32 12 M36 20 L40 12 M36 42 L26 84 M36 42 L46 84 M57 64 L72 38 L94 84 L66 84 M72 38 L69 31 M72 38 L75 31 M74 58 L68 84 M74 58 L80 84' },
  DEU: { symbol: tr('Nem só de pão'), verse: '8:3', path: 'M14 70 C4 50 26 36 50 36 C74 36 96 50 86 70 C84 84 16 84 14 70 Z M32 44 L40 62 M47 41 L55 60 M62 42 L70 60 M36 27 C31 22 41 17 36 10 M51 25 C46 20 56 15 51 8 M66 27 C61 22 71 17 66 10' },
  // ── Históricos ──
  JOS: { symbol: tr('A trombeta de Jericó'), verse: '6:20', path: 'M94 8 C98 62 60 96 9 68 L6 58 C46 72 68 50 64 14 Z M64 14 C72 22 88 18 94 8 M76 62 L58 44 M52 76 L42 58' },
  JDG: { symbol: tr('A tocha de Gideão'), verse: '7:20', path: 'M45 94 L40 54 L60 54 L55 94 Z M32 54 L68 54 L64 43 L36 43 Z M50 43 C26 34 36 20 52 4 C52 18 74 30 50 43' },
  RUT: { symbol: tr('A espiga de Rute'), verse: '2:2', path: 'M50 94 L50 22 M50 72 C37 70 32 60 33 50 C44 53 50 61 50 72 M50 72 C63 70 68 60 67 50 C56 53 50 61 50 72 M50 54 C37 52 32 42 33 32 C44 35 50 43 50 54 M50 54 C63 52 68 42 67 32 C56 35 50 43 50 54 M50 36 C42 28 44 16 50 6 C56 16 58 28 50 36', main: 3 },
  '1SA': { symbol: tr('O cajado de Davi'), verse: '17:40', path: 'M28 94 L40 38 C43 4 86 6 82 36 C80 50 62 50 62 37 O50 88 4.5 O63 90 4.5 O76 88 4.5 O57 78 4 O70 78 4' },
  '2SA': { symbol: tr('O trono de Davi'), verse: '7:16', path: 'M30 62 L30 26 C30 4 70 4 70 26 L70 62 M38 62 L38 32 C38 16 62 16 62 32 L62 62 M30 44 L16 44 L16 62 M70 44 L84 44 L84 62 M14 62 L86 62 L86 74 L14 74 Z M20 74 L20 94 M80 74 L80 94' },
  '1KI': { symbol: tr('O templo de Salomão'), verse: '6:1', path: 'M10 36 L50 10 L90 36 Z M20 36 L20 80 M38 36 L38 80 M62 36 L62 80 M80 36 L80 80 M12 80 L88 80 L88 90 L12 90 Z' },
  '2KI': { symbol: tr('O carro de fogo'), verse: '2:11', path: 'O58 68 26 M58 42 L58 94 M32 68 L84 68 M39.6 49.6 L76.4 86.4 M76.4 49.6 L39.6 86.4 M33 76 C10 72 20 52 5 38 C20 40 24 50 29 52 C24 36 38 26 32 8 C50 18 50 32 52 43 M52 43 C56 34 66 30 66 16 C76 26 76 38 70 45' },
  '1CH': { symbol: tr('A arca do pacto'), verse: '15:28', path: 'M18 58 L82 58 L82 86 L18 86 Z M10 58 L10 50 L90 50 L90 58 Z M3 76 L97 76 M20 50 C20 42 24 38 29 38 C34 38 37 42 37 50 O29 31 6 M34 39 C44 36 49 24 47 9 C38 13 32 19 30 25 M80 50 C80 42 76 38 71 38 C66 38 63 42 63 50 O71 31 6 M66 39 C56 36 51 24 53 9 C62 13 68 19 70 25' },
  '2CH': { symbol: tr('A nuvem da glória'), verse: '5:14', path: 'M24 64 C4 64 2 42 20 38 C18 18 42 12 52 24 C62 12 86 20 82 38 C98 42 96 64 76 64 Z M28 72 L22 90 M43 72 L40 92 M57 72 L60 92 M72 72 L78 90' },
  EZR: { symbol: tr('O rolo da Lei'), verse: '7:6', path: 'M14 10 L24 10 L24 90 L14 90 Z M24 20 L76 20 M76 10 L86 10 L86 90 L76 90 Z M76 80 L24 80 M34 36 L66 36 M34 50 L66 50 M34 64 L54 64' },
  NEH: { symbol: tr('O muro de Jerusalém'), verse: '6:15', path: 'M8 86 L8 30 L20 30 L20 42 L32 42 L32 30 L44 30 L44 42 L56 42 L56 30 L68 30 L68 42 L80 42 L80 30 L92 30 L92 86 L60 86 L60 70 C60 54 40 54 40 70 L40 86 Z' },
  EST: { symbol: tr('O cetro de ouro'), verse: '5:2', path: 'M50 95 L50 54 M39 54 L61 54 O50 42 12 M37 29 L32 11 L44 20 L50 5 L56 20 L68 11 L63 29 Z M42 86 L58 86' },
  // ── Poéticos ──
  JOB: { symbol: tr('O redemoinho'), verse: '38:1', path: 'M10 14 C40 2 94 6 88 20 C82 33 22 22 22 36 C22 48 78 38 74 51 C70 62 33 54 35 65 C37 74 64 67 62 77 C60 84 48 80 52 95' },
  PSA: { symbol: tr('A harpa'), verse: '33:2', path: 'M22 92 L22 20 C22 4 42 4 50 16 C58 28 74 26 86 12 C90 42 66 72 34 92 Z M33 9 L33 92 M43 9 L43 86 M53 20 L53 79 M63 24 L63 70 M73 22 L73 57' },
  PRO: { symbol: tr('A maçã de ouro'), verse: '25:11', path: 'M50 32 C40 20 14 22 13 50 C12 76 34 94 45 91 C48 90 52 90 55 91 C66 94 88 76 87 50 C86 22 60 20 50 32 Z M50 32 C50 22 52 14 58 7 M54 20 C62 8 76 8 84 14 C78 24 66 27 54 20' },
  ECC: { symbol: tr('Tempo para tudo'), verse: '3:1', path: 'M20 8 L80 8 M27 8 C27 34 45 40 45 50 C45 60 27 66 27 92 M73 8 C73 34 55 40 55 50 C55 60 73 66 73 92 M20 92 L80 92 M36 30 L64 30 M35 86 C42 70 58 70 65 86' },
  SNG: { symbol: tr('O lírio dos vales'), verse: '2:1', path: 'M50 8 C63 24 62 44 50 58 C38 44 37 24 50 8 M50 58 C34 58 18 46 14 24 C26 24 34 28 40 36 M50 58 C66 58 82 46 86 24 C74 24 66 28 60 36 M50 58 L50 94 M50 88 C62 86 70 78 72 68 C60 68 52 76 50 88' },
  // ── Profetas maiores ──
  ISA: { symbol: tr('As asas da águia'), verse: '40:31', path: 'M50 30 C40 14 22 8 3 10 C5 17 10 22 15 25 C15 31 19 36 25 38 C26 44 31 48 37 49 C40 54 43 58 43 64 L33 86 L44 81 L50 91 L56 81 L67 86 L57 64 C57 58 60 54 63 49 C69 48 74 44 75 38 C81 36 85 31 85 25 C90 22 95 17 97 10 C78 8 60 14 50 30 M44 24 C43 15 48 10 54 11 C60 12 62 17 66 21 C61 21 58 21 55 25' },
  JER: { symbol: tr('O vaso do oleiro'), verse: '18:4', path: 'M34 10 L66 10 M37 10 C40 24 20 34 18 52 C16 70 34 78 40 84 L60 84 C66 78 84 70 82 52 C80 34 60 24 63 10 M22 40 L78 40 M19 58 L81 58 M14 84 L86 84 L86 92 L14 92 Z' },
  LAM: { symbol: tr('Novas a cada manhã'), verse: '3:23', path: 'M4 70 L96 70 M24 70 C24 36 76 36 76 70 M50 34 L50 16 M24 46 L12 33 M76 46 L88 33 M22 82 L78 82 M34 92 L66 92' },
  EZK: { symbol: tr('A roda dentro da roda'), verse: '1:16', path: 'O50 50 43 O50 50 25 O50 50 7 M50 7 L50 43 M93 50 L57 50 M50 93 L50 57 M7 50 L43 50 M80.4 19.6 L55 45 M80.4 80.4 L55 55 M19.6 80.4 L45 55 M19.6 19.6 L45 45' },
  DAN: { symbol: tr('O leão de boca fechada'), verse: '6:22', path: 'M50 5 L59 14 L71 9 L76 21 L90 24 L87 38 L96 50 L87 62 L90 76 L76 79 L71 91 L59 86 L50 95 L41 86 L29 91 L24 79 L10 76 L13 62 L4 50 L13 38 L10 24 L24 21 L29 9 L41 14 Z M44 54 L56 54 L50 61 Z M50 61 L50 67 C46 73 40 72 37 68 M50 67 C54 73 60 72 63 68 M36 41 L42 43 M64 41 L58 43' },
  // ── Profetas menores ──
  HOS: { symbol: tr('Os laços de amor'), verse: '11:4', path: 'M50 44 C36 16 8 16 10 38 C12 58 38 58 50 44 C62 58 88 58 90 38 C92 16 64 16 50 44 M50 44 C46 62 34 76 20 90 M50 44 C54 62 66 76 80 90' },
  JOL: { symbol: tr('O Espírito derramado'), verse: '2:28', path: 'M6 40 C20 42 30 46 38 52 C32 32 42 14 62 6 C60 20 62 30 68 36 C74 28 84 28 88 34 L96 37 L88 41 C86 60 70 72 54 70 C44 70 36 76 28 88 C26 74 28 66 32 60 C20 58 10 50 6 40', main: 1 },
  AMO: { symbol: tr('O prumo'), verse: '7:8', path: 'M26 8 L74 8 M50 8 L50 50 M35 50 L65 50 L65 64 L50 94 L35 64 Z' },
  OBA: { symbol: tr('O ninho entre as estrelas'), verse: '1:4', path: 'M10 58 C18 94 82 94 90 58 M10 58 C34 68 66 68 90 58 M20 74 C40 82 60 82 80 74 M34 62 C30 42 48 42 48 63 M52 63 C52 42 70 42 66 62' },
  JON: { symbol: tr('O grande peixe'), verse: '1:17', path: 'M6 52 C22 22 54 22 72 46 L94 26 C88 42 88 60 94 76 L72 56 C54 80 22 80 6 52 M38 36 C45 46 45 58 38 68 O24 46 3', main: 1 },
  MIC: { symbol: tr('Fazer o que é justo'), verse: '6:8', path: 'M50 8 L50 88 M30 92 L70 92 M16 24 L84 24 M16 24 L4 58 L28 58 L16 24 M4 58 C6 72 26 72 28 58 M84 24 L72 58 L96 58 L84 24 M72 58 C74 72 94 72 96 58' },
  NAM: { symbol: tr('A fortaleza'), verse: '1:7', path: 'M24 92 L24 38 L16 30 L16 10 L30 10 L30 20 L43 20 L43 10 L57 10 L57 20 L70 20 L70 10 L84 10 L84 30 L76 38 L76 92 L60 92 L60 74 C60 60 40 60 40 74 L40 92 Z M24 38 L76 38', main: 1 },
  HAB: { symbol: tr('Pés de corça'), verse: '3:19', path: 'M50 92 C42 90 38 72 37 54 C44 46 56 46 63 54 C62 72 58 90 50 92 M37 54 C27 56 20 50 17 44 C27 41 35 45 40 50 M63 54 C73 56 80 50 83 44 C73 41 65 45 60 50 M43 48 C32 38 28 24 32 6 M30 26 C22 24 16 18 15 10 M57 48 C68 38 72 24 68 6 M70 26 C78 24 84 18 85 10', main: 3 },
  ZEP: { symbol: tr('A canção de alegria'), verse: '3:17', path: 'O27 80 11 M38 80 L38 22 L86 10 L86 68 O75 68 11 M38 38 L86 26' },
  HAG: { symbol: tr('O anel de selar'), verse: '2:23', path: 'O50 64 29 O50 64 20 M36 36 L26 22 L38 8 L62 8 L74 22 L64 36 M26 22 L74 22 M38 8 L50 22 L62 8' },
  ZEC: { symbol: tr('O castiçal de ouro'), verse: '4:2', path: 'M50 18 L50 88 M38 18 L38 30 C38 46 62 46 62 30 L62 18 M25 18 L25 32 C25 62 75 62 75 32 L75 18 M12 18 L12 34 C12 78 88 78 88 34 L88 18 M30 92 L70 92 M12 11 L12 6 M25 11 L25 6 M38 11 L38 6 M50 11 L50 4 M62 11 L62 6 M75 11 L75 6 M88 11 L88 6' },
  MAL: { symbol: tr('O Sol da justiça'), verse: '4:2', path: 'O50 50 21 M50 21 L50 5 M71 29 L82 18 M79 50 L95 50 M71 71 L82 82 M50 79 L50 95 M29 71 L18 82 M21 50 L5 50 M29 29 L18 18' },
  // ── Evangelhos e Atos ──
  MAT: { symbol: tr('A coroa do Rei'), verse: '2:2', path: 'M19 78 L8 32 L31 53 L50 16 L69 53 L92 32 L81 78 Z M19 90 L81 90' },
  MRK: { symbol: tr('A semente que cresce'), verse: '4:27', path: 'M50 92 C49 78 49 64 50 50 C51 26 68 12 92 12 C92 36 76 52 50 50 M50 70 C28 70 12 54 10 32 C34 32 50 46 50 70 M26 92 L74 92' },
  LUK: { symbol: tr('De volta para casa'), verse: '15:20', path: 'M10 50 L50 12 L90 50 M22 40 L22 90 L42 90 L42 62 L60 62 L60 90 L78 90 L78 40 M66 27 L66 14 L76 14 L76 36' },
  JHN: { symbol: tr('A luz do mundo'), verse: '8:12', path: 'M20 50 C4 40 10 24 22 8 C24 22 38 36 20 50 M8 56 L76 56 C76 76 62 84 46 84 C28 84 18 74 8 56 M75 60 C94 54 96 76 70 76 M30 92 L62 92' },
  ACT: { symbol: tr('As línguas de fogo'), verse: '2:3', path: 'M52 6 C56 28 84 40 82 66 C80 84 66 94 50 94 C32 94 18 82 18 64 C18 48 30 42 32 26 C40 32 44 38 44 46 C52 36 54 22 52 6 M50 94 C36 86 38 72 50 58 C62 72 64 86 50 94' },
  // ── Cartas de Paulo ──
  ROM: { symbol: tr('O ramo da oliveira'), verse: '11:17', path: 'M12 92 C34 74 58 46 88 10 M34 72 C20 70 12 58 14 44 C28 46 36 58 34 72 M46 60 C60 68 76 62 82 50 C68 42 54 46 46 60 M56 48 C42 44 36 32 40 18 C54 22 60 34 56 48 M70 32 C80 38 92 34 96 24' },
  '1CO': { symbol: tr('O maior é o amor'), verse: '13:13', path: 'M50 90 C16 66 6 48 8 32 C10 16 24 10 34 12 C43 14 48 21 50 30 C52 21 57 14 66 12 C76 10 90 16 92 32 C94 48 84 66 50 90 Z' },
  '2CO': { symbol: tr('A carta de Cristo'), verse: '3:3', path: 'M8 22 L92 22 L92 80 L8 80 Z M8 22 L50 56 L92 22 M8 80 L38 46 M92 80 L62 46' },
  GAL: { symbol: tr('A cruz'), verse: '6:14', path: 'M50 6 L50 94 M22 34 L78 34' },
  EPH: { symbol: tr('O escudo da fé'), verse: '6:16', path: 'M50 6 L88 20 L84 58 L50 94 L16 58 L12 20 Z M50 6 L50 94 M14 40 L86 40', main: 1 },
  PHP: { symbol: tr('Alegrem-se sempre'), verse: '4:4', path: 'O50 50 43 M28 58 C34 80 66 80 72 58 M35 34 L35 42 M65 34 L65 42' },
  COL: { symbol: tr('As coisas de cima'), verse: '3:2', path: 'M50 94 L50 8 M20 42 L50 8 L80 42' },
  '1TH': { symbol: tr('A trombeta de Deus'), verse: '4:16', path: 'M6 68 L58 42 C72 34 80 24 86 10 L96 58 C84 50 74 48 62 52 L10 76 Z M28 57 L36 90 L58 80 L50 46' },
  '2TH': { symbol: tr('Firmes'), verse: '2:15', path: 'M4 86 L38 18 L56 54 L68 38 L96 86 Z M27 40 L36 48 L42 40 L49 42', main: 1 },
  '1TI': { symbol: tr('Jovem e exemplo'), verse: '4:12', path: 'M20 94 L20 10 C40 -4 56 24 90 8 L90 54 C56 70 40 42 20 56' },
  '2TI': { symbol: tr('Toda a Escritura'), verse: '3:16', path: 'M50 28 C38 16 20 16 6 20 L6 78 C22 74 38 74 50 86 C62 74 78 74 94 78 L94 20 C80 16 62 16 50 28 L50 86 M18 36 C26 35 34 37 40 41 M18 50 C26 49 34 51 40 55 M82 36 C74 35 66 37 60 41 M82 50 C74 49 66 51 60 55', main: 1 },
  TIT: { symbol: tr('Água que renova'), verse: '3:5', path: 'M50 6 C64 30 82 44 82 64 C82 82 68 94 50 94 C32 94 18 82 18 64 C18 44 36 30 50 6 Z M33 66 C34 76 41 81 49 82', main: 1 },
  PHM: { symbol: tr('De servo a irmão'), verse: '1:16', path: 'O36 50 27 O64 50 27' },
  // ── Cartas gerais e profecia ──
  HEB: { symbol: tr('A âncora da alma'), verse: '6:19', path: 'O50 15 9 M50 24 L50 92 M30 36 L70 36 M10 56 C12 80 30 92 50 92 C70 92 88 80 90 56 M2 68 L10 56 L22 66 M78 66 L90 56 L98 68' },
  JAS: { symbol: tr('O espelho'), verse: '1:23', path: 'O50 36 30 M50 66 L50 95 M33 38 C33 28 39 21 48 19 M42 95 L58 95' },
  '1PE': { symbol: tr('A pedra viva'), verse: '2:4', path: 'M26 16 L74 16 L95 40 L50 92 L5 40 Z M5 40 L95 40 M26 16 L36 40 L50 92 L64 40 L74 16 M36 40 L50 16 L64 40', main: 1 },
  '2PE': { symbol: tr('A estrela da manhã'), verse: '1:19', path: 'M50 3 L57 43 L97 50 L57 57 L50 97 L43 57 L3 50 L43 43 Z M24 24 L36 36 M76 24 L64 36 M76 76 L64 64 M24 76 L36 64', main: 1 },
  '1JN': { symbol: tr('Deus é luz'), verse: '1:5', path: 'M36 46 L64 46 L64 92 L36 92 Z M50 46 L50 37 C36 30 46 18 50 5 C54 18 64 30 50 37 M20 92 L80 92 M36 58 C42 64 44 54 50 60' },
  '2JN': { symbol: tr('Andar na verdade'), verse: '1:4', path: 'M14 94 C20 76 62 76 58 60 C55 48 32 50 36 38 C38 32 48 32 48 26 M60 94 C66 78 86 76 80 60 C75 46 50 48 51 38 C52 33 56 32 54 26 M6 26 L94 26' },
  '3JN': { symbol: tr('A porta aberta'), verse: '1:5', path: 'M26 90 L26 8 L78 8 L78 90 M26 8 L54 20 L54 98 L26 90 M6 90 L26 90 M78 90 L94 90 M48 58 L48 64' },
  JUD: { symbol: tr('A batalha pela fé'), verse: '1:3', path: 'M50 4 L58 16 L58 66 L42 66 L42 16 Z M24 66 L76 66 M50 66 L50 86 O50 91 5 M50 20 L50 58' },
  REV: { symbol: tr('A nova Jerusalém'), verse: '21:2', path: 'M6 90 L6 50 L14 38 L22 50 L22 60 L34 60 L34 32 L50 8 L66 32 L66 60 L78 60 L78 50 L86 38 L94 50 L94 90 L60 90 L60 76 C60 62 40 62 40 76 L40 90 Z M34 32 L66 32 M46 44 L54 44' },
};
// Os livros de um capítulo só têm uma estrela: o lugar dela em cada desenho
const ONLY_STAR: Record<string, Point> = { OBA: [50, 20], PHM: [50, 50], '2JN': [51, 12], '3JN': [66, 46], JUD: [50, 4] };

/** O que o desenho do livro mostra ("A coroa do Rei") e onde está ("2:2"). */
export const symbolOf = (book: string) => ({ name: DRAWINGS[book].symbol, verse: DRAWINGS[book].verse });

// ─── Do traço às estrelas ───────────────────────────────────────────
interface Stroke { points: Point[]; at: number[]; corners: number[]; length: number; closed: boolean }
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const strokesOf = (path: string): Stroke[] => {
  const strokes: Stroke[] = [];
  let points: Point[] = [];
  let corners: number[] = [];
  const finish = (closed: boolean) => {
    if (points.length > 1) {
      const at = [0];
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + gap(points[i - 1], points[i]));
      // Um traço que volta ao ponto de partida é fechado, com Z ou sem ele: lá fica uma estrela só
      strokes.push({ points, at, corners: corners.map(i => at[i]), length: at[at.length - 1], closed: closed || gap(points[0], points[points.length - 1]) < 0.5 });
    }
    points = [];
    corners = [];
  };
  const corner = (x: number, y: number) => { points.push([x, y]); corners.push(points.length - 1); };
  for (const [, letter, numbers] of path.matchAll(/([MLCZO])([^MLCZO]*)/g)) {
    const n = (numbers.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (letter === 'M') { finish(false); corner(n[0], n[1]); }
    if (letter === 'L') for (let i = 0; i < n.length; i += 2) corner(n[i], n[i + 1]);
    if (letter === 'C') for (let i = 0; i < n.length; i += 6) {
      const from = points[points.length - 1];
      for (let k = 1; k < 20; k++) {
        const t = k / 20;
        const u = 1 - t;
        const along = (j: 0 | 1) => u * u * u * from[j] + 3 * u * u * t * n[i + j] + 3 * u * t * t * n[i + 2 + j] + t * t * t * n[i + 4 + j];
        points.push([along(0), along(1)]);
      }
      corner(n[i + 4], n[i + 5]);
    }
    if (letter === 'Z') { corner(...points[0]); finish(true); }
    if (letter === 'O') {
      finish(false);
      for (let k = 0; k <= 40; k++) points.push([n[0] + n[2] * Math.sin((k / 40) * Math.PI * 2), n[1] - n[2] * Math.cos((k / 40) * Math.PI * 2)]);
      finish(true);
    }
  }
  finish(false);
  return strokes;
};

const pointAt = (s: Stroke, at: number): Point => {
  let i = 1;
  while (i < s.at.length - 1 && s.at[i] < at) i++;
  const k = (at - s.at[i - 1]) / (s.at[i] - s.at[i - 1] || 1);
  return [s.points[i - 1][0] + (s.points[i][0] - s.points[i - 1][0]) * k, s.points[i - 1][1] + (s.points[i][1] - s.points[i - 1][1]) * k];
};
const draw = (points: Point[]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${+x.toFixed(1)} ${+y.toFixed(1)}`).join('');
const piece = (s: Stroke, from: number, to: number) =>
  draw([pointAt(s, from), ...s.points.filter((_, i) => s.at[i] > from + 0.01 && s.at[i] < to - 0.01), pointAt(s, to)]);

/** Quantas estrelas cabem a cada traço, conforme o comprimento. */
const share = (lengths: number[], n: number) => {
  const total = lengths.reduce((a, b) => a + b, 0);
  const exact = lengths.map(l => (l / total) * n);
  const out = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, rest: e - out[i] })).sort((a, b) => b.rest - a.rest);
  for (let k = 0, left = n - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k].i] += 1;
  return out;
};

// stars: o lugar de cada capítulo. lines: cada pedaço do traço e as estrelas que o acendem (índices, a partir do 0)
export interface Constellation { stars: Point[]; lines: { needs: number[]; d: string }[] }

const build = (book: string, chapters: number): Constellation => {
  const strokes = strokesOf(DRAWINGS[book].path);
  const only = chapters === 1 && ONLY_STAR[book];
  if (only) return { stars: [only], lines: strokes.map(s => ({ needs: [0], d: draw(s.points) })) };

  const main = DRAWINGS[book].main ?? strokes.length;
  const counts = share(strokes.map((s, i) => (i < main ? s.length : 0)), chapters);
  const stars: Point[] = [];
  const lines: Constellation['lines'] = [];
  const close = 3; // duas estrelas nunca ficam uma em cima da outra
  const taken = (p: Point) => stars.some(other => gap(other, p) < close);

  strokes.forEach((s, k) => {
    const n = counts[k];
    if (!n) return;
    const first = stars.length;
    const skip = !s.closed && n > 1 ? [taken(s.points[0]) ? 1 : 0, taken(s.points[s.points.length - 1]) ? 1 : 0] : [0, 0];
    const step = s.closed ? s.length / n : n === 1 ? s.length : s.length / (n - 1 + skip[0] + skip[1]);
    const at = Array.from({ length: n }, (_, i) => (!s.closed && n === 1 ? s.length / 2 : (i + skip[0]) * step));
    // Uma estrela perto de um canto vai para o canto: é ele que dá forma ao desenho
    for (const c of s.corners) {
      const i = at.reduce((best, a, j) => (Math.abs(a - c) < Math.abs(at[best] - c) ? j : best), 0);
      if (Math.abs(at[i] - c) < step * 0.5 && !s.corners.includes(at[i])) at[i] = c;
    }
    at.forEach((a, i) => {
      const nudged = [0, 0.3, -0.3, 0.45, -0.45].map(d => Math.min(s.length, Math.max(0, a + d * step))).find(x => !taken(pointAt(s, x)));
      at[i] = nudged ?? a;
      stars.push(pointAt(s, at[i]));
    });
    for (let i = 0; i + 1 < n; i++) lines.push({ needs: [first + i, first + i + 1], d: piece(s, at[i], at[i + 1]) });
    if (s.closed) {
      const back = at[0] > 0.01 ? draw([...s.points.filter((_, i) => s.at[i] > at[n - 1]), ...s.points.filter((_, i) => s.at[i] <= at[0])]) : piece(s, at[n - 1], s.length);
      lines.push({ needs: [first + n - 1, first], d: back });
    } else {
      // As pontas do traço que não têm estrela acendem com a estrela mais perto
      if (at[0] > 0.5) lines.push({ needs: [first], d: piece(s, 0, at[0]) });
      if (at[n - 1] < s.length - 0.5) lines.push({ needs: [first + n - 1], d: piece(s, at[n - 1], s.length) });
    }
  });
  // Detalhes pequenos, sem estrela própria: acendem com a mais próxima
  strokes.forEach((s, k) => {
    if (counts[k]) return;
    const middle = pointAt(s, s.length / 2);
    lines.push({ needs: [stars.reduce((best, p, i) => (gap(p, middle) < gap(stars[best], middle) ? i : best), 0)], d: draw(s.points) });
  });
  return { stars, lines };
};

const built = new Map<string, Constellation>();
export const constellationOf = (book: string, chapters: number): Constellation => {
  if (!built.has(book)) built.set(book, build(book, chapters));
  return built.get(book)!;
};
