// Banco da pergunta do dia: usado nos dias em que o Vértice e a liderança não escreveram uma pergunta.
// Perguntas de Bíblia: a resposta certa (a) e o versículo que a confirma (ref) na Bíblia Livre, a mesma do app.
// O teste tests/daily-question.unit.test.js abre cada versículo e confere que a palavra de prova (proof) está lá.
const QUIZ = [
  { q: 'Quem construiu a arca?', o: ['Moisés', 'Noé', 'Abraão', 'Davi'], a: 1, ref: ['GEN', 6, 13], proof: 'Noé' },
  { q: 'Por quantos dias e noites choveu no dilúvio?', o: ['7', '12', '40', '100'], a: 2, ref: ['GEN', 7, 12], proof: 'quarenta' },
  { q: 'Quem foi lançado na cova dos leões?', o: ['Daniel', 'Jonas', 'Elias', 'Sansão'], a: 0, ref: ['DAN', 6, 16], proof: 'Daniel' },
  { q: 'Em que cidade Jesus nasceu?', o: ['Nazaré', 'Jerusalém', 'Cafarnaum', 'Belém'], a: 3, ref: ['MAT', 2, 1], proof: 'Belém' },
  { q: 'Quem venceu o gigante Golias?', o: ['Saul', 'Davi', 'Jônatas', 'Gideão'], a: 1, ref: ['1SA', 17, 50], proof: 'Davi' },
  { q: 'No casamento em Caná, Jesus transformou a água em quê?', o: ['Vinho', 'Azeite', 'Leite', 'Mel'], a: 0, ref: ['JHN', 2, 9], proof: 'vinho' },
  { q: 'Quantos apóstolos Jesus escolheu?', o: ['7', '10', '12', '70'], a: 2, ref: ['LUK', 6, 13], proof: 'doze' },
  { q: 'Quem negou Jesus três vezes?', o: ['Judas', 'Tomé', 'João', 'Pedro'], a: 3, ref: ['LUK', 22, 61], proof: 'Pedro' },
  { q: '"Posso todas as coisas naquele que me fortalece" está em qual carta?', o: ['Romanos', 'Filipenses', 'Efésios', 'Hebreus'], a: 1, ref: ['PHP', 4, 13], proof: 'fortalece' },
  { q: 'Quantos dias Jonas ficou no ventre do grande peixe?', o: ['3', '7', '1', '40'], a: 0, ref: ['JON', 1, 17], proof: 'três dias' },
  { q: 'Quem estendeu a mão sobre o mar para o mar se abrir?', o: ['Arão', 'Josué', 'Moisés', 'Elias'], a: 2, ref: ['EXO', 14, 21], proof: 'Moisés' },
  { q: 'Qual era a profissão de Lucas?', o: ['Pescador', 'Cobrador de impostos', 'Carpinteiro', 'Médico'], a: 3, ref: ['COL', 4, 14], proof: 'médico' },
  { q: '"O Senhor é meu pastor, nada me faltará" abre qual Salmo?', o: ['Salmo 1', 'Salmo 23', 'Salmo 91', 'Salmo 121'], a: 1, ref: ['PSA', 23, 1], proof: 'pastor' },
  { q: 'Quem foi vendido pelos irmãos e levado ao Egito?', o: ['José', 'Benjamim', 'Rúben', 'Isaque'], a: 0, ref: ['GEN', 37, 28], proof: 'José' },
  { q: 'Quem Jesus chamou para fora do túmulo?', o: ['Jairo', 'Pedro', 'Lázaro', 'Estêvão'], a: 2, ref: ['JHN', 11, 43], proof: 'Lázaro' },
  { q: 'Qual discípulo Jesus convidou a tocar nas suas marcas?', o: ['André', 'Filipe', 'Mateus', 'Tomé'], a: 3, ref: ['JHN', 20, 27], proof: 'Tomé' },
  { q: 'O que fizeram com Sansão para ele perder a força?', o: ['Raparam as tranças da cabeça', 'Amarraram com cordas novas', 'Tiraram a espada dele', 'Deixaram sem comer'], a: 0, ref: ['JDG', 16, 19], proof: 'tranças' },
  { q: 'Em que dia da criação Deus repousou?', o: ['No sexto', 'No sétimo', 'No primeiro', 'No terceiro'], a: 1, ref: ['GEN', 2, 2], proof: 'sétimo' },
  { q: 'Quem foi o primeiro rei de Israel?', o: ['Davi', 'Salomão', 'Saul', 'Samuel'], a: 2, ref: ['1SA', 11, 15], proof: 'Saul' },
  { q: 'Quem explicou os sonhos do Faraó?', o: ['Daniel', 'José', 'Moisés', 'Jacó'], a: 1, ref: ['GEN', 41, 25], proof: 'José' },
  { q: 'Onde está escrito que o fruto do Espírito é amor, alegria, paz…?', o: ['Gálatas 5', 'Romanos 12', '1 Coríntios 13', 'Tiago 1'], a: 0, ref: ['GAL', 5, 22], proof: 'amor' },
  { q: '"Deus amou ao mundo de tal maneira…" é qual versículo?', o: ['Romanos 8:28', 'Mateus 5:9', 'João 3:16', 'Atos 2:38'], a: 2, ref: ['JHN', 3, 16], proof: 'amou' },
  { q: 'Antes de Jesus multiplicar, quantos pães os discípulos tinham?', o: ['Dois', 'Sete', 'Doze', 'Cinco'], a: 3, ref: ['MAT', 14, 17], proof: 'cinco' },
  { q: 'Que nome Deus deu a Sarai, mulher de Abraão?', o: ['Sara', 'Rebeca', 'Raquel', 'Agar'], a: 0, ref: ['GEN', 17, 15], proof: 'Sara' },
  { q: 'Quem subiu numa árvore para ver Jesus passar?', o: ['Nicodemos', 'Zaqueu', 'Bartimeu', 'Natanael'], a: 1, ref: ['LUK', 19, 5], proof: 'Zaqueu' },
  { q: 'No caminho de Damasco, Jesus chamou quem pelo nome?', o: ['Pedro', 'Barnabé', 'Saulo', 'Silas'], a: 2, ref: ['ACT', 9, 4], proof: 'Saulo' },
  { q: 'Por quantos dias Jesus jejuou no deserto?', o: ['7', '21', '30', '40'], a: 3, ref: ['MAT', 4, 2], proof: 'quarenta' },
  { q: 'Quem disse à sogra: "teu povo será meu povo, e teu Deus meu Deus"?', o: ['Rute', 'Noemi', 'Ester', 'Ana'], a: 0, ref: ['RUT', 1, 16], proof: 'Rute' },
  { q: 'Quem se levantou contra o irmão Abel no campo?', o: ['Sete', 'Caim', 'Esaú', 'Lameque'], a: 1, ref: ['GEN', 4, 8], proof: 'Caim' },
  { q: '"Eu sei os pensamentos que penso quanto a vós… pensamentos de paz" está em qual livro?', o: ['Isaías', 'Salmos', 'Jeremias', 'Provérbios'], a: 2, ref: ['JER', 29, 11], proof: 'pensamentos' },
];

// Perguntas para o grupo: não há resposta certa, o resultado mostra o que os jovens pensam
const GROUP = [
  { q: 'O que mais te ajuda a ficar firme durante a semana?', o: ['Ler a Bíblia', 'Orar', 'Louvor', 'Estar com os irmãos'] },
  { q: 'Qual parte do culto de jovens você mais gosta?', o: ['Louvor', 'Palavra', 'Oração', 'Comunhão no final'] },
  { q: 'Em que hora do dia você mais ora?', o: ['De manhã', 'No almoço', 'À noite', 'Ao longo do dia'] },
  { q: 'Que tema você quer ouvir num próximo culto?', o: ['Ansiedade', 'Namoro e casamento', 'Chamado e propósito', 'Vida de oração'] },
  { q: 'Quantos capítulos da Bíblia você leu esta semana?', o: ['Nenhum ainda', '1 a 3', '4 a 7', 'Mais de 7'] },
  { q: 'Que estilo de louvor mais te toca?', o: ['Adoração calma', 'Celebração', 'Hinos da Harpa', 'Louvor em inglês'] },
  { q: 'Você já convidou alguém para o culto este mês?', o: ['Sim, já levei', 'Convidei e vou levar', 'Ainda não', 'Vou convidar esta semana'] },
  { q: 'Que atividade você quer que o grupo faça?', o: ['Evangelismo na rua', 'Retiro', 'Noite de louvor', 'Ação social'] },
  { q: 'Qual personagem da Bíblia mais te inspira?', o: ['Davi', 'Daniel', 'Ester', 'Paulo'] },
  { q: 'Quanto tempo você passa no celular por dia?', o: ['Menos de 2 h', '2 a 4 h', '4 a 6 h', 'Mais de 6 h'] },
  { q: 'Qual versículo mais te acompanha?', o: ['Salmo 23', 'Filipenses 4:13', 'Jeremias 29:11', 'Isaías 41:10'] },
  { q: 'Qual é o seu maior desafio na fé agora?', o: ['Constância na oração', 'Ler a Bíblia', 'Ansiedade', 'Amizades'] },
  { q: 'Se você pudesse escolher o próximo encontro, seria:', o: ['Culto ao ar livre', 'Vigília', 'Jogos e lanche', 'Visita a outra igreja'] },
  { q: 'Por quem você mais tem orado?', o: ['Minha família', 'Meus amigos', 'Por mim', 'Pela igreja'] },
];

// Mistura as duas listas na proporção certa (uma de grupo a cada duas ou três de Bíblia), sempre na mesma ordem
const BANK = [
  ...QUIZ.map((item, i) => ({ item, key: (i + 0.5) / QUIZ.length })),
  ...GROUP.map((item, i) => ({ item, key: (i + 0.5) / GROUP.length })),
].sort((x, y) => x.key - y.key).map(({ item }) => item);

module.exports = { QUIZ, GROUP, BANK };
