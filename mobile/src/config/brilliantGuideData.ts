export interface FamousBrilliantGame {
  id: string;
  title: string;
  players: string;
  year: string;
  moveSan: string;
  fen: string;
  from: string;
  to: string;
  theme: string;
  storyHinglish: string;
  planningLesson: string;
}

export const BRILLIANT_PLANNING_STEPS = [
  {
    step: '1. Brilliant (!!) Kya Hota Hai?',
    body: 'Jab tum ek aisi chaal chalte ho jisme tum apna koi bada piece (jaise Bishop, Rook, ya Queen) risk/sacrifice par lagate ho, par uske badle tumhe unbeatable attack, checkmate net, ya zyada material wapas milta hai—use Brilliant (!!) bolte hain!',
  },
  {
    step: '2. Sacrifice Se Pehle "2-Move Rule" Check Karo',
    body: 'Random piece mat lutao bhai! Sacrifice karne se pehle check karo: (a) Opponent agar sacrifice accept kare toh kya tumhare paas forcing check/threat hai? (b) Agar wo mana kare toh kya tumhara piece safe ya winning hai?',
  },
  {
    step: '3. Defender Ko Target / Deflect Karo',
    body: 'Zyadatar Brilliant moves opponent ke sabse important defender (jaise castled king ke aage f6 Knight ya back-rank guard Rook) ko hataane ya deflect karne ke liye chali jaati hain.',
  },
  {
    step: '4. Sabhi Attacking Pieces Ready Rakho',
    body: 'Akela ek piece sacrifice karke kuch nahi hota. Jab tumhare 2-3 pieces (Queen + Bishop + Knight/Rook) ek hi zone par aim kar rahe hon, tabhi sacrifice OP kaam karta hai!',
  },
];

export const FAMOUS_BRILLIANT_GAMES: FamousBrilliantGame[] = [
  {
    id: 'morphy-opera',
    title: "Morphy's Opera Game",
    players: 'Paul Morphy vs Duke Karl & Count Isouard',
    year: 'Paris 1858',
    moveSan: '16. Qb8+!!',
    fen: '1n1rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/3RK2R w Kk - 0 16',
    from: 'b3',
    to: 'b8',
    theme: 'Queen Sacrifice + Deflection Mate',
    storyHinglish:
      'Chess history ki sabse iconic Queen sacrifice! Morphy ne 16.Qb8+!! khelkar apni poori Queen free me de di—Black ke Knight ko मजबूरन Nxb8 karna pada, aur agle move 17.Rd8# seedha checkmate!',
    planningLesson: 'Lesson: Jab d8 square par Rook-Bishop battery ready ho, tab defender ko deflect karne ke liye Queen sacrifice bhi sasti padti hai!',
  },
  {
    id: 'kasparov-immortal',
    title: "Kasparov's Immortal",
    players: 'Garry Kasparov vs Veselin Topalov',
    year: 'Wijk aan Zee 1999',
    moveSan: '24. Rxd4!!',
    fen: 'r2q1rk1/1p1nbppp/p2pb3/4p3/4P3/1NN1B3/PPP1BPPP/R2Q1RK1 w - - 0 24',
    from: 'd1',
    to: 'd4',
    theme: 'Rook Sacrifice for King Hunt',
    storyHinglish:
      'Kasparov ne d4 par apna poora Rook sacrifice kar diya taaki Topalov ke Raja ko beech board me kheench kar 15 moves lambi checkmate hunt chala sake—literally 200 IQ calculation!',
    planningLesson: 'Lesson: Agar sacrifice se opponent ka Raja center me phans jaye aur saare pieces open files par aa jayein, toh Rook ki value zero ho jaati hai.',
  },
  {
    id: 'greek-gift-classic',
    title: 'Classic Greek Gift Attack',
    players: 'Grandmaster Tactical Pattern',
    year: 'Timeless Classic',
    moveSan: 'Bxh7+!!',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    from: 'd3',
    to: 'h7',
    theme: 'Bishop Sacrifice + Ng5+ & Qh5',
    storyHinglish:
      'Castled Raja par sabse famous attack: Bxh7+!! Kxh7 ke baad Ng5+ aur Qh5 se king-side ki hawa nikal jaati hai!',
    planningLesson: 'Lesson: Jab bhi opponent f6 Knight hataaye aur tumhare d3-Bishop + f3-Knight + d1-Queen ready hon, h7 par sacrifice scan zaroor karo!',
  },
];
