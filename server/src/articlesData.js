const ARTICLES = [
  {
    id: 'event-world-circuit-genz',
    category: 'Tournament Vibe',
    title: 'FIDE World Circuit Scene: Indian GMs Ka Full Aura Mode! 🔥',
    subtitle: 'Gukesh, Pragg aur Arjun ke super-events me kya cook ho raha hai—no cap!',
    readTime: '4 min read',
    author: 'CrownChess News Desk',
    date: 'Ongoing & Upcoming',
    accent: '#22C55E',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    highlightSquares: ['d3', 'h7', 'e4', 'c4'],
    summary:
      'Bro literally World Chess Championship cycle, Tata Steel, Grand Swiss aur Freestyle Chess Tour me Indian GMs ka aura alag level pe hai. Boring theory chhod ke ab har board pe seedha chaos aur crazy tactics chal rahi hain!',
    sections: [
      {
        heading: '1. Pro Log Kya Alag Kar Rahe Hain?',
        body: 'Old-school 20-move theory ratna ab out-of-fashion ho gaya hai yaar. GMs ab move 4–5 pe hi spicy sidelines daal ke opponent ko time-trouble me cook kar dete hain!',
      },
      {
        heading: '2. Tum Apne Game Me Ye Cheat Code Kaise Lagao?',
        body: 'Simple scene hai boss: opening me jaldi pieces bahar nikalo, center pe kabza rakho, aur bina calculation ke king-side pawns aage push karne ka L decision kabhi mat lo!',
      },
    ],
  },
  {
    id: 'art-brilliant-greek-gift-genz',
    category: 'Tactics Gyaan',
    title: 'Greek Gift Sacrifice (Bxh7+): Opponent Ko Seedha Cook Karne Ka Formula 💀',
    subtitle: 'Castled Raja ki security crash karne wala ultimate Brilliant (!!) move.',
    readTime: '4 min read',
    author: 'Grandmaster Desk',
    date: 'Must-Know OP Trick',
    accent: '#22D3EE',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    highlightSquares: ['d3', 'h7', 'f3', 'g5'],
    summary:
      'Lowkey sabse satisfying chess moment tab aata hai jab tumhara Bishop h7 pe sacrifice maar ke opponent ka poora defense shatter kar de. Iske baad chat me sirf "W move" bajta hai!',
    sections: [
      {
        heading: '1. Ye 3 Green Flags Check Karo Pehle',
        body: '(1) Enemy ka f6 Knight h7 ko guard na kar raha ho, (2) Tumhara Knight bina free me pite g5+ kood sake, aur (3) Tumhari Queen ka h5 entry route clean ho—bas fir lock in ho jao!',
      },
      {
        heading: '2. Sacrifice Ke Baad Full Mating Attack',
        body: '1. Bxh7+ Kxh7 2. Ng5+ ke baad agar Raja Kg8 bhaga toh 3. Qh5 se Qh7# unstoppable! Aur agar Raja Kg6 aaya toh 3. h4 se bechara beech board me roast ho jayega.',
      },
    ],
  },
  {
    id: 'art-1400-to-2000-genz',
    category: 'Elo Grind',
    title: '1400 Se 2000 Elo Grind: Free Pieces Dena Band Karo Yaar! ⚡',
    subtitle: 'Sirf 3-second ka "CCT" scan lagao aur blunders ko 50% kam karo, fr!',
    readTime: '5 min read',
    author: 'Coach Arjun',
    date: 'Pro Playbook',
    accent: '#F59E0B',
    fen: 'r2q1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/2KR1B1R w - - 4 10',
    highlightSquares: ['e3', 'd4', 'c1', 'g1'],
    summary:
      'Sach bolu toh 1800 Elo ke neeche koi 12-move deep trap se nahi haarta—sab log ek hanging piece chhod kar ya opponent ka obvious threat miss karke apna game throw kar dete hain.',
    sections: [
      {
        heading: '3-Second CCT Checklist (Zero Delulu)',
        body: 'Chaal chalne se pehle bas Checks, Captures, aur Threats scan karo—pehle opponent ke, fir apne. Ye habit tumhare silly blunders instantly delete kar degi, no cap!',
      },
      {
        heading: 'Analysis Tab Ka Real Use Karo',
        body: 'Har game ke baad Recent Matches me jaao aur sirf apna pehla Mistake ya Blunder dekho. Wahi ek spot fix kar liya toh rating graph rocket ban jayega!',
      },
    ],
  },
  {
    id: 'art-najdorf-genz',
    category: 'Openings Drip',
    title: 'Sicilian Najdorf: Bas Ek Chhota "...a6" Kyu Sabko Dara Deta Hai? 😎',
    subtitle: '1.e4 players ka confidence todne wala sabse spicy counter-attack setup.',
    readTime: '5 min read',
    author: 'Theory Lab',
    date: 'Opening Spotlight',
    accent: '#38BDF8',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    highlightSquares: ['a6', 'b5', 'e5', 'd5'],
    summary:
      'Beginners sochte hain 5...a6 time waste hai—bro wo time waste nahi, 200 IQ gatekeeping hai! Ye move White ke Bishops aur Knights ko b5 pe aane se block karta hai aur ...b5 storm ready rakhta hai.',
    sections: [
      {
        heading: 'No Free Entry On b5',
        body: 'Agar ...a6 nahi khela toh White Bb5+ ya Nb5 maar ke tempo le lega. ...a6 khel ke tum board ka control apni side kheench lete ho.',
      },
      {
        heading: 'Opposite-Side Castling Chaos',
        body: 'Jab White O-O-O karta hai tab game full race ban jata hai—Black ...Rc8 aur ...b5 se attack maarta hai, literally peak entertainment!',
      },
    ],
  },
  {
    id: 'art-blitz-clutch-genz',
    category: 'Blitz Clutch',
    title: '10 Seconds Bache Ho Tab Blitz Me Clutch Kaise Karein? ⏱️',
    subtitle: 'Time-trouble me panic mat karo—premoves, luft aur clean trades use karo!',
    readTime: '3 min read',
    author: 'Speed Chess Crew',
    date: 'Clutch Guide',
    accent: '#EC4899',
    fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
    highlightSquares: ['c4', 'f7', 'h3', 'g1'],
    summary:
      'Clock jab 10 second ke neeche aaye toh grandmaster level calculation bhool jao—ab game pure reflexes aur clean board rakhne ka hai. Ek back-rank mate poori mehnat pe paani pher sakta hai!',
    sections: [
      {
        heading: 'Aage Ho Toh Pieces Trade Karo',
        body: 'Agar 1 piece ya 2 pawns up ho toh Queens exchange maaro bhai—jitne kam pieces honge, opponent ka comeback utna impossible hoga!',
      },
      {
        heading: 'Raja Ke Liye Luft (h3/Kh1) Zaroor Banao',
        body: 'Jab free tempo mile tab h3 chal ke Raja ko ek escape window de do, warna last second me back-rank checkmate kha ke mood kharab ho jayega.',
      },
    ],
  },
];

function getArticles(refreshSeed = 0) {
  if (!refreshSeed) return ARTICLES;
  const shift = Number(refreshSeed) % ARTICLES.length;
  return [...ARTICLES.slice(shift), ...ARTICLES.slice(0, shift)];
}

module.exports = { getArticles, ARTICLES };
