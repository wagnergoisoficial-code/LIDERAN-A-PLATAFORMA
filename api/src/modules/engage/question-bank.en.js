// O inglês do banco da pergunta do dia (question-bank.js), item a item e NA MESMA ORDEM: { q, o }.
// A resposta certa é a mesma posição do português. O que está entre aspas são as palavras da Berean Bible.
// O teste tests/idiomas-servidor-b.unit.test.js confere as quantidades e as citações.
const PORTUGUESE = require('./question-bank');

const QUIZ = [
  { q: 'Who built the ark?', o: ['Moses', 'Noah', 'Abraham', 'David'] },
  { q: 'How many days and nights did it rain during the flood?', o: ['7', '12', '40', '100'] },
  { q: "Who was thrown into the lions' den?", o: ['Daniel', 'Jonah', 'Elijah', 'Samson'] },
  { q: 'In what town was Jesus born?', o: ['Nazareth', 'Jerusalem', 'Capernaum', 'Bethlehem'] },
  { q: 'Who defeated the giant Goliath?', o: ['Saul', 'David', 'Jonathan', 'Gideon'] },
  { q: 'At the wedding in Cana, what did Jesus turn the water into?', o: ['Wine', 'Olive oil', 'Milk', 'Honey'] },
  { q: 'How many apostles did Jesus choose?', o: ['7', '10', '12', '70'] },
  { q: 'Who denied Jesus three times?', o: ['Judas', 'Thomas', 'John', 'Peter'] },
  { q: '"I can do all things through Christ who gives me strength" is in which letter?', o: ['Romans', 'Philippians', 'Ephesians', 'Hebrews'] },
  { q: 'How many days was Jonah in the belly of the great fish?', o: ['3', '7', '1', '40'] },
  { q: 'Who stretched out his hand over the sea so it would part?', o: ['Aaron', 'Joshua', 'Moses', 'Elijah'] },
  { q: "What was Luke's profession?", o: ['Fisherman', 'Tax collector', 'Carpenter', 'Physician'] },
  { q: 'Which Psalm opens with "The LORD is my shepherd; I shall not want"?', o: ['Psalm 1', 'Psalm 23', 'Psalm 91', 'Psalm 121'] },
  { q: 'Who was sold by his brothers and taken to Egypt?', o: ['Joseph', 'Benjamin', 'Reuben', 'Isaac'] },
  { q: 'Who did Jesus call out of the tomb?', o: ['Jairus', 'Peter', 'Lazarus', 'Stephen'] },
  { q: 'Which disciple did Jesus invite to touch His wounds?', o: ['Andrew', 'Philip', 'Matthew', 'Thomas'] },
  { q: 'What did they do to Samson to make him lose his strength?', o: ['Shaved off the braids of his head', 'Tied him up with new ropes', 'Took away his sword', 'Left him without food'] },
  { q: 'On which day of creation did God rest?', o: ['The sixth', 'The seventh', 'The first', 'The third'] },
  { q: 'Who was the first king of Israel?', o: ['David', 'Solomon', 'Saul', 'Samuel'] },
  { q: "Who explained Pharaoh's dreams?", o: ['Daniel', 'Joseph', 'Moses', 'Jacob'] },
  { q: 'Where does it say that "the fruit of the Spirit is love, joy, peace"?', o: ['Galatians 5', 'Romans 12', '1 Corinthians 13', 'James 1'] },
  { q: 'Which verse says "For God so loved the world"?', o: ['Romans 8:28', 'Matthew 5:9', 'John 3:16', 'Acts 2:38'] },
  { q: 'Before Jesus multiplied them, how many loaves did the disciples have?', o: ['Two', 'Seven', 'Twelve', 'Five'] },
  { q: "What name did God give Sarai, Abraham's wife?", o: ['Sarah', 'Rebekah', 'Rachel', 'Hagar'] },
  { q: 'Who climbed a tree to see Jesus pass by?', o: ['Nicodemus', 'Zacchaeus', 'Bartimaeus', 'Nathanael'] },
  { q: 'On the road to Damascus, who did Jesus call by name?', o: ['Peter', 'Barnabas', 'Saul', 'Silas'] },
  { q: 'How many days did Jesus fast in the wilderness?', o: ['7', '21', '30', '40'] },
  { q: 'Who said to her mother-in-law, "your people will be my people, and your God will be my God"?', o: ['Ruth', 'Naomi', 'Esther', 'Hannah'] },
  { q: 'Who rose up against his brother Abel in the field?', o: ['Seth', 'Cain', 'Esau', 'Lamech'] },
  { q: '"For I know the plans I have for you" is in which book?', o: ['Isaiah', 'Psalms', 'Jeremiah', 'Proverbs'] },
];

const GROUP = [
  { q: 'What helps you most to stay strong during the week?', o: ['Reading the Bible', 'Praying', 'Worship', 'Being with church friends'] },
  { q: "What's your favorite part of youth service?", o: ['Worship', 'The Word', 'Prayer', 'Hanging out after'] },
  { q: 'What time of day do you pray the most?', o: ['In the morning', 'At lunch', 'At night', 'Throughout the day'] },
  { q: 'What topic do you want to hear about at an upcoming service?', o: ['Anxiety', 'Dating and marriage', 'Calling and purpose', 'Prayer life'] },
  { q: 'How many Bible chapters have you read this week?', o: ['None yet', '1 to 3', '4 to 7', 'More than 7'] },
  { q: 'What style of worship touches you the most?', o: ['Calm worship', 'Celebration', 'Traditional hymns', 'Worship in English'] },
  { q: 'Have you invited anyone to church this month?', o: ['Yes, I brought someone', "I invited someone and I'll bring them", 'Not yet', "I'm inviting someone this week"] },
  { q: 'What activity do you want the group to do?', o: ['Street evangelism', 'Retreat', 'Worship night', 'Community service'] },
  { q: 'Which person in the Bible inspires you the most?', o: ['David', 'Daniel', 'Esther', 'Paul'] },
  { q: 'How much time do you spend on your phone each day?', o: ['Less than 2 hrs', '2 to 4 hrs', '4 to 6 hrs', 'More than 6 hrs'] },
  { q: 'Which verse stays with you the most?', o: ['Psalm 23', 'Philippians 4:13', 'Jeremiah 29:11', 'Isaiah 41:10'] },
  { q: "What's your biggest challenge in your faith right now?", o: ['Staying consistent in prayer', 'Reading the Bible', 'Anxiety', 'Friendships'] },
  { q: 'If you could pick the next event, it would be:', o: ['Outdoor service', 'Prayer vigil', 'Games and snacks', 'Visiting another church'] },
  { q: 'Who have you been praying for the most?', o: ['My family', 'My friends', 'Myself', 'The church'] },
];

// Na mesma ordem do BANK em português
const english = new Map([
  ...PORTUGUESE.QUIZ.map((item, i) => [item, QUIZ[i]]),
  ...PORTUGUESE.GROUP.map((item, i) => [item, GROUP[i]]),
]);
const BANK = PORTUGUESE.BANK.map((item) => english.get(item));

module.exports = { QUIZ, GROUP, BANK };
