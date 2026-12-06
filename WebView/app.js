// Paste your EAS Preview APK download URL here after `eas build -p android --profile preview` completes:
// (Or drop the built APK file at `WebView/downloads/CrownChess.apk` for zero-config 1-click download!)
const APK_DOWNLOAD_URL = '';
const LOCAL_APK_PATH = './downloads/CrownChess.apk';

const CHAR_TO_PIECE = {
  K: { type: 'k', color: 'w' },
  Q: { type: 'q', color: 'w' },
  R: { type: 'r', color: 'w' },
  B: { type: 'b', color: 'w' },
  N: { type: 'n', color: 'w' },
  P: { type: 'p', color: 'w' },
  k: { type: 'k', color: 'b' },
  q: { type: 'q', color: 'b' },
  r: { type: 'r', color: 'b' },
  b: { type: 'b', color: 'b' },
  n: { type: 'n', color: 'b' },
  p: { type: 'p', color: 'b' },
  '♔': { type: 'k', color: 'w' },
  '♕': { type: 'q', color: 'w' },
  '♖': { type: 'r', color: 'w' },
  '♗': { type: 'b', color: 'w' },
  '♘': { type: 'n', color: 'w' },
  '♙': { type: 'p', color: 'w' },
  '♚': { type: 'k', color: 'b' },
  '♛': { type: 'q', color: 'b' },
  '♜': { type: 'r', color: 'b' },
  '♝': { type: 'b', color: 'b' },
  '♞': { type: 'n', color: 'b' },
  '♟': { type: 'p', color: 'b' },
};

let pieceUidCounter = 0;

/**
 * Exact web SVG port of mobile/src/components/ChessPieceSvg.tsx
 * so the landing showcase renders identical Championship Royal Wood, Crystal Glass, and Neo Staunton pieces.
 */
function buildCrownChessPieceSvg(pieceChar, styleId = 'pure_wood', is3D = true) {
  const info = CHAR_TO_PIECE[pieceChar];
  if (!info) return '';
  const { type, color } = info;
  const uid = `p_${++pieceUidCounter}`;
  const isWhite = color === 'w';
  const isGlass = styleId === 'wooden_glass';
  const isWood = styleId === 'pure_wood';
  const isNeo = styleId === 'classic';

  const bodyStart = isGlass
    ? isWhite
      ? 'rgba(255, 255, 255, 0.96)'
      : 'rgba(71, 102, 138, 0.88)'
    : isWood
    ? isWhite
      ? '#F7C978'
      : '#7B4625'
    : isWhite
    ? '#FCF9F2'
    : '#44423F';

  const bodyMid = isGlass
    ? isWhite
      ? 'rgba(202, 238, 252, 0.80)'
      : 'rgba(26, 44, 68, 0.86)'
    : isWood
    ? isWhite
      ? '#E5A140'
      : '#502A13'
    : isWhite
    ? '#EFE9D6'
    : '#2B2926';

  const bodyEnd = isGlass
    ? isWhite
      ? 'rgba(130, 198, 224, 0.86)'
      : 'rgba(9, 17, 29, 0.95)'
    : isWood
    ? isWhite
      ? '#BD7922'
      : '#2B1408'
    : isWhite
    ? '#D7CEB6'
    : '#181715';

  const strokeColor = isGlass
    ? isWhite
      ? '#4A7C96'
      : '#7DD3FC'
    : isWood
    ? isWhite
      ? '#734412'
      : '#1B0B04'
    : isWhite
    ? '#2D2B28'
    : '#0D0C0B';

  const trimAccent = isGlass
    ? isWhite
      ? '#BAE6FD'
      : '#38BDF8'
    : isWood
    ? isWhite
      ? '#FCD38D'
      : '#C59B27'
    : isWhite
    ? '#91897A'
    : '#6B6760';

  const detailStroke = isGlass
    ? isWhite
      ? 'rgba(255,255,255,0.88)'
      : 'rgba(186,230,253,0.68)'
    : isWood
    ? isWhite
      ? 'rgba(115, 68, 18, 0.55)'
      : 'rgba(255, 255, 255, 0.36)'
    : isWhite
    ? 'rgba(45,43,40,0.45)'
    : 'rgba(255,255,255,0.34)';

  const fillBody = `url(#body_${uid})`;
  const fillWood = `url(#wood_${uid})`;
  const fillGlow = `url(#glow_${uid})`;

  let shapeSvg = '';
  if (type === 'p') {
    shapeSvg = `
      <path d="M39 46 C40 57, 34 67, 29 76 L71 76 C66 67, 60 57, 61 46 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <ellipse cx="50" cy="45" rx="14.5" ry="3.4" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.2" />
      <circle cx="50" cy="30" r="12.5" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" />
      ${isGlass ? `<circle cx="45.5" cy="25.5" r="6" fill="${fillGlow}" />` : ''}
    `;
  } else if (type === 'r') {
    shapeSvg = `
      <path d="M27 20 L35 20 L35 26 L44 26 L44 20 L56 20 L56 26 L65 26 L65 20 L73 20 L73 35 L66 40 L69 76 L31 76 L34 40 L27 35 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <path d="M34 40 L66 40" stroke="${detailStroke}" stroke-width="2" />
      <path d="M33 68 L67 68" stroke="${detailStroke}" stroke-width="1.9" />
      ${isGlass ? `<rect x="37" y="45" width="11" height="24" rx="4" fill="${fillGlow}" />` : ''}
    `;
  } else if (type === 'n') {
    shapeSvg = `
      <path d="M29 76 C30 62, 37 55, 45 50 C39 51, 32 52, 26 48 C23 44, 24 38, 30 33 L39 22 L43 14 L51 19 L59 17 L61 23 L68 27 L64 31 L71 36 L66 40 L72 46 L67 50 L72 56 L66 61 L69 76 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <circle cx="39" cy="30" r="2.5" fill="${strokeColor}" />
      <path d="M30 43 C32 45, 34 45, 36 44" stroke="${strokeColor}" stroke-width="1.8" fill="none" stroke-linecap="round" />
      ${isGlass ? `<path d="M36 40 Q47 30 58 41" stroke="${fillGlow}" stroke-width="7" fill="none" stroke-linecap="round" />` : ''}
    `;
  } else if (type === 'b') {
    shapeSvg = `
      <circle cx="50" cy="14" r="4.6" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.2" />
      <path d="M50 19 C61 25, 65 38, 59 49 L68 76 L32 76 L41 49 C35 38, 39 25, 50 19 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <path d="M49 27 L58 37" stroke="${strokeColor}" stroke-width="2.8" stroke-linecap="round" />
      <ellipse cx="50" cy="49" rx="15" ry="3.6" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.2" />
      ${isGlass ? `<ellipse cx="45" cy="36" rx="5.5" ry="10" fill="${fillGlow}" />` : ''}
    `;
  } else if (type === 'q') {
    shapeSvg = `
      <circle cx="50" cy="11.5" r="3.8" fill="${isWood ? fillBody : trimAccent}" stroke="${strokeColor}" stroke-width="2" />
      <path d="M22 25 L34 38 L37 22 L47 36 L50 18 L53 36 L63 22 L66 38 L78 25 L66 47 L69 76 L31 76 L34 47 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <ellipse cx="50" cy="47" rx="16.5" ry="3.6" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.2" />
      ${isGlass ? `<ellipse cx="46" cy="54" rx="8" ry="14" fill="${fillGlow}" />` : ''}
    `;
  } else if (type === 'k') {
    shapeSvg = `
      <path d="M46 6 L54 6 L52 12 L58 10 L58 17 L52 15 L54 20 L46 20 L48 15 L42 17 L42 10 L48 12 Z" fill="${isWood ? fillBody : trimAccent}" stroke="${strokeColor}" stroke-width="1.8" stroke-linejoin="round" />
      <path d="M31 24 C40 20, 60 20, 69 24 L63 45 L69 76 L31 76 L37 45 Z" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" />
      <ellipse cx="50" cy="45" rx="17" ry="3.8" fill="${fillBody}" stroke="${strokeColor}" stroke-width="2.3" />
      <path d="M35 34 Q50 30 65 34" stroke="${detailStroke}" stroke-width="1.8" fill="none" />
      ${isGlass ? `<ellipse cx="44" cy="54" rx="8" ry="14" fill="${fillGlow}" />` : ''}
    `;
  }

  return `
    <svg viewBox="0 0 100 108" xmlns="http://www.w3.org/2000/svg" aria-label="${color}${type}">
      <defs>
        <linearGradient id="body_${uid}" x1="0.15" y1="0.05" x2="0.88" y2="0.95">
          <stop offset="0%" stop-color="${bodyStart}" />
          <stop offset="52%" stop-color="${bodyMid}" />
          <stop offset="100%" stop-color="${bodyEnd}" />
        </linearGradient>
        <linearGradient id="wood_${uid}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${isWhite ? '#B8721E' : '#261207'}" />
          <stop offset="35%" stop-color="${isWhite ? '#EBA84A' : '#5E341A'}" />
          <stop offset="65%" stop-color="${isWhite ? '#F7C677' : '#734222'}" />
          <stop offset="100%" stop-color="${isWhite ? '#A86619' : '#1E0D05'}" />
        </linearGradient>
        <radialGradient id="glow_${uid}" cx="35%" cy="28%" r="62%">
          <stop offset="0%" stop-color="${isWhite ? 'rgba(255,255,255,0.88)' : 'rgba(125,211,252,0.48)'}" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </radialGradient>
      </defs>
      <ellipse cx="${is3D ? '55' : '50'}" cy="${is3D ? '98' : '96'}" rx="${is3D ? '35' : '30'}" ry="${is3D ? '8' : '5.5'}" fill="${is3D ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.24)'}" />
      ${isWood ? '<ellipse cx="50" cy="94" rx="31" ry="4" fill="#1C5E31" />' : ''}
      <rect x="19" y="85" width="62" height="8.5" rx="4.2" fill="${isNeo ? fillBody : fillWood}" stroke="${strokeColor}" stroke-width="2.3" />
      <path d="M23 85 C25 78, 75 78, 77 85 Z" fill="${isNeo ? fillBody : fillWood}" stroke="${strokeColor}" stroke-width="2.3" />
      <rect x="29" y="75.5" width="42" height="4" rx="2" fill="${trimAccent}" opacity="${isNeo ? '0.5' : '0.88'}" />
      ${shapeSvg}
      ${isGlass ? `<path d="M38 30 C39 45, 38 58, 35 73" stroke="${isWhite ? 'rgba(255,255,255,0.92)' : 'rgba(186,230,253,0.72)'}" stroke-width="2.8" stroke-linecap="round" fill="none" />` : ''}
      ${isWood ? `<path d="M42 52 C41 60, 40 67, 38 73" stroke="${isWhite ? 'rgba(255,244,214,0.65)' : 'rgba(255,220,175,0.28)'}" stroke-width="2.4" stroke-linecap="round" fill="none" />` : ''}
    </svg>
  `;
}

const THEMES = {
  chesscom: { light: '#EEEED2', dark: '#769656', frame: '#2F3E21', rim: '#BFA15F' },
  walnut: { light: '#EAD3B1', dark: '#8C5832', frame: '#4C2D16', rim: '#D4AF37' },
  bw: { light: '#F3F4F6', dark: '#374151', frame: '#1F2937', rim: '#D1D5DB' },
  ocean: { light: '#DEE3E6', dark: '#4B7399', frame: '#263F57', rim: '#93C5FD' },
};

const HERO_DEMOS = [
  {
    tag: '● LIVE DEMO: MORPHY OPERA SACRIFICE',
    evalText: '!! +M2',
    title: '16. Qb8+!! Brilliant Chaal',
    desc: 'Queen sacrifice se Knight deflect hua — agle move pe Rd8# Checkmate!',
    highlights: [1, 19], // b8, d6
    board: [
      ['.', 'Q', '.', 'r', 'k', 'b', '.', 'r'],
      ['p', '.', '.', '.', '.', 'p', 'p', 'p'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', 'p', '.', 'B', '.'],
      ['.', '.', '.', '.', 'P', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['P', 'P', 'P', '.', '.', 'P', 'P', 'P'],
      ['.', '.', '.', 'R', 'K', '.', '.', 'R'],
    ],
  },
  {
    tag: '● LIVE DEMO: GREEK GIFT Bxh7+!!',
    evalText: '!! +4.6',
    title: 'Bxh7+!! King Hunt Shuru',
    desc: 'Castled Raja pe Bishop sacrifice — ab Ng5+ aur Qh5 se full attack!',
    highlights: [15, 35], // h7, d3
    board: [
      ['r', '.', 'b', 'q', '.', 'r', 'k', '.'],
      ['p', 'p', 'p', '.', '.', 'p', 'p', 'B'],
      ['.', '.', 'n', '.', 'p', 'n', '.', '.'],
      ['.', '.', '.', 'p', '.', '.', '.', '.'],
      ['.', '.', 'P', 'P', '.', '.', '.', '.'],
      ['.', '.', 'N', '.', 'P', 'N', '.', '.'],
      ['P', 'P', '.', '.', '.', 'P', 'P', 'P'],
      ['R', '.', 'B', 'Q', 'K', '.', '.', 'R'],
    ],
  },
];

function renderBoard(gridEl, matrix, themeKey, highlights = [], pieceStyle = 'pure_wood', is3D = true) {
  const th = THEMES[themeKey] || THEMES.chesscom;
  gridEl.innerHTML = '';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const idx = r * 8 + c;
      const sq = document.createElement('div');
      sq.className = 'sq' + (highlights.includes(idx) ? ' hl' : '');
      sq.style.backgroundColor = (r + c) % 2 === 0 ? th.light : th.dark;
      const cell = matrix[r][c];
      if (cell !== '.') {
        const span = document.createElement('span');
        span.className = 'sq-piece';
        span.innerHTML = buildCrownChessPieceSvg(cell, pieceStyle, is3D);
        sq.appendChild(span);
      }
      gridEl.appendChild(sq);
    }
  }
}

// 1. Cycle Hero Chessboard Demo with Royal Wood Pieces
const heroGrid = document.getElementById('hero-chess-grid');
const heroEval = document.getElementById('hero-eval');
const heroToast = document.getElementById('hero-toast');
const heroTag = document.querySelector('.live-tag');
let demoIdx = 0;

function updateHeroDemo() {
  const d = HERO_DEMOS[demoIdx % HERO_DEMOS.length];
  renderBoard(heroGrid, d.board, 'chesscom', d.highlights, 'pure_wood', true);
  heroEval.textContent = d.evalText;
  heroTag.textContent = d.tag;
  heroToast.querySelector('strong').textContent = d.title;
  heroToast.querySelector('p').textContent = d.desc;
  demoIdx++;
}
updateHeroDemo();
setInterval(updateHeroDemo, 4200);

// 2. Interactive 3D Studio Board (Themes + Exact Piece Sets)
const studioGrid = document.getElementById('studio-chess-grid');
const studioShell = document.getElementById('studio-board-shell');
const START_BOARD = [
  ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
  ['.', '.', '.', '.', '.', '.', '.', '.'],
  ['.', '.', '.', '.', '.', '.', '.', '.'],
  ['.', '.', '.', '.', 'P', '.', '.', '.'],
  ['.', '.', '.', '.', '.', 'N', '.', '.'],
  ['P', 'P', 'P', 'P', '.', 'P', 'P', 'P'],
  ['R', 'N', 'B', 'Q', 'K', 'B', '.', 'R'],
];
let currentTheme = 'chesscom';
let currentPieceStyle = 'pure_wood';
let currentIs3D = true;

function applyStudioState() {
  const th = THEMES[currentTheme];
  studioShell.style.background = th.frame;
  studioShell.style.borderColor = th.rim;
  renderBoard(studioGrid, START_BOARD, currentTheme, [36, 45], currentPieceStyle, currentIs3D);
}
applyStudioState();

document.querySelectorAll('#theme-chips .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#theme-chips .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentTheme = btn.dataset.theme;
    applyStudioState();
  });
});

document.querySelectorAll('#piece-chips .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#piece-chips .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentPieceStyle = btn.dataset.piece;
    applyStudioState();
  });
});

const toggle3dBtn = document.getElementById('toggle-3d-btn');
toggle3dBtn.addEventListener('click', () => {
  currentIs3D = studioShell.classList.toggle('is-3d');
  toggle3dBtn.classList.toggle('active', currentIs3D);
  toggle3dBtn.textContent = currentIs3D ? '3D Perspective: ON' : '3D Perspective: OFF (2D)';
  applyStudioState();
});

// 3. 3D Tilt Hover Effect on Feature Cards
document.querySelectorAll('.tilt-card').forEach((card) => {
  card.addEventListener('mousemove', (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(700px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) translateY(-4px)`;
  });
  card.addEventListener('mouseleave', () => {
    card.style.transform = '';
  });
});

// 4. Direct 1-Click APK Download (checks APK_DOWNLOAD_URL -> saved URL -> local ./downloads/CrownChess.apk -> modal)
const heroDlBtn = document.getElementById('hero-download-btn');
const dlBtn = document.getElementById('download-apk-btn');
const dlStatus = document.getElementById('dl-status');
const modal = document.getElementById('apk-modal');
const modalClose = document.getElementById('modal-close');
const copyEasBtn = document.getElementById('copy-eas-btn');
const apkUrlInput = document.getElementById('apk-url-input');
const saveApkUrlBtn = document.getElementById('save-apk-url-btn');

function triggerFileDownload(url) {
  const a = document.createElement('a');
  a.href = url;
  a.setAttribute('download', 'CrownChess.apk');
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (dlStatus) {
    dlStatus.textContent = 'Starting CrownChess.apk download... Check your browser downloads!';
  }
}

async function resolveAndDownloadApk() {
  const savedUrl = localStorage.getItem('crownchess_apk_url') || '';
  const directUrl = (APK_DOWNLOAD_URL || savedUrl).trim();
  if (directUrl) {
    triggerFileDownload(directUrl);
    return;
  }

  try {
    const res = await fetch(LOCAL_APK_PATH, { method: 'HEAD' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && !ct.includes('text/html')) {
      triggerFileDownload(LOCAL_APK_PATH);
      return;
    }
  } catch {}

  modal.hidden = false;
}

if (heroDlBtn) heroDlBtn.addEventListener('click', resolveAndDownloadApk);
dlBtn.addEventListener('click', resolveAndDownloadApk);

if (saveApkUrlBtn && apkUrlInput) {
  saveApkUrlBtn.addEventListener('click', () => {
    const val = apkUrlInput.value.trim();
    if (!val.startsWith('http')) {
      apkUrlInput.focus();
      return;
    }
    localStorage.setItem('crownchess_apk_url', val);
    modal.hidden = true;
    triggerFileDownload(val);
  });
}

modalClose.addEventListener('click', () => {
  modal.hidden = true;
});

modal.addEventListener('click', (e) => {
  if (e.target === modal) modal.hidden = true;
});

copyEasBtn.addEventListener('click', async () => {
  const cmd = 'cd mobile; $env:EAS_NO_VCS="1"; eas build -p android --profile preview';
  try {
    await navigator.clipboard.writeText(cmd);
    copyEasBtn.textContent = 'Copied Command ✓';
    setTimeout(() => (copyEasBtn.textContent = 'Copy EAS Build Command'), 2200);
  } catch {}
});

// 5. Scroll Reveal Observer
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  },
  { threshold: 0.12 }
);
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

// 6. Ambient Particle Constellation Background
const canvas = document.getElementById('bg-particles');
const ctx = canvas.getContext('2d');
let particles = [];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  particles = Array.from({ length: 42 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    vx: (Math.random() - 0.5) * 0.45,
    vy: (Math.random() - 0.5) * 0.45,
    r: 1.5 + Math.random() * 2,
  }));
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function tickParticles() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
    if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(129, 182, 76, 0.45)';
    ctx.fill();

    for (let j = i + 1; j < particles.length; j++) {
      const q = particles[j];
      const dist = Math.hypot(p.x - q.x, p.y - q.y);
      if (dist < 130) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.strokeStyle = `rgba(245, 196, 81, ${(1 - dist / 130) * 0.14})`;
        ctx.stroke();
      }
    }
  }
  requestAnimationFrame(tickParticles);
}
tickParticles();
