const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const nativeFetch = globalThis.fetch ? globalThis.fetch.bind(globalThis) : null;

async function generateGeminiJSON(prompt, timeoutMs = 8000) {
  if (!GEMINI_API_KEY) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await (nativeFetch || fetch)(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.55, responseMimeType: 'application/json' },
        }),
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const match = raw.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : { summary: raw };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function checkOllamaHealth() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await (nativeFetch || fetch)(`${OLLAMA_URL}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, models: [] };
    const data = await res.json();
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
    return {
      online: true,
      model: OLLAMA_MODEL,
      hasConfiguredModel: models.some((m) => m.startsWith(OLLAMA_MODEL.split(':')[0])),
      models,
    };
  } catch {
    return { online: false, model: OLLAMA_MODEL, models: [] };
  }
}

async function generateOllamaJSON(prompt, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await (nativeFetch || fetch)(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        options: {
          temperature: 0.35,
          num_predict: 180,
          num_ctx: 1024,
        },
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const raw = (data.response || '').trim();
    if (!raw) return null;
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    return { summary: raw };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

/**
 * Ask local Ollama (qwen2.5:1.5b) to narrate a move using exact Stockfish facts
 * so the explanation is human-friendly yet 100% tactically grounded.
 */
async function explainMoveWithOllama({
  fenBefore,
  playedSan,
  bestSan,
  classification,
  evalDisplay,
  motifs,
  oppPlan,
  bestPvLine,
  fallback,
  isUserMove = true,
  playerColor = 'w',
  opponentName = 'Opponent',
}) {
  const moverPerspective = isUserMove
    ? `THIS MOVE WAS PLAYED BY THE USER (playing ${playerColor === 'w' ? 'White' : 'Black'}). Praise great/brilliant ideas with Mikhail Tal/Carlsen/Gukesh insight, or honestly alert/roast mistakes.`
    : `THIS MOVE WAS PLAYED BY THE OPPONENT (${opponentName}, NOT the user!). Speak ONLY in the user's favor (${playerColor === 'w' ? 'White' : 'Black'}): if opponent checkmated or crushed the user, NEVER congratulate the user—instead explain where defense failed; if opponent blundered, tell the user how to punish it!`;

  const prompt = `You are a World-Champion Chess Analysis Panel combining Mikhail Tal (attacking intuition), Magnus Carlsen (prophylaxis & endgame control), and D Gukesh (razor-sharp tactical calculation), speaking in crisp, engaging Hinglish.
${moverPerspective}
Explain THIS exact move using ONLY verified Stockfish facts. Never give generic filler!
Position FEN: ${fenBefore}
Move Played: ${playedSan} (${classification})
Engine Best Move: ${bestSan || playedSan}
Best Continuation Line (UCI): ${(bestPvLine || []).join(' ') || 'N/A'}
Tactical Plan / Threat: ${oppPlan || 'Consolidate position'}
Evaluation After Move: ${evalDisplay}
Verified Motifs: ${motifs.join(', ') || 'Positional balance'}

Return strict JSON with keys:
"whyPlayed" (1-2 crisp Hinglish sentences explaining the concrete positional/tactical reason behind ${playedSan}),
"whatItDoes" (1-2 deep World-Champion Hinglish sentences strictly respecting who played the move—alerting the user to danger/defenses or showing how to convert/improve with ${bestSan || playedSan}).`;

  const geminiParsed = await generateGeminiJSON(prompt, 9000);
  const parsed = geminiParsed || (await generateOllamaJSON(prompt, 18000));
  if (!parsed) {
    return { ...fallback, source: 'engine-tactical' };
  }

  return {
    headline: fallback.headline,
    whyPlayed: typeof parsed.whyPlayed === 'string' && parsed.whyPlayed.length > 10 ? parsed.whyPlayed : fallback.whyPlayed,
    whatItDoes: typeof parsed.whatItDoes === 'string' && parsed.whatItDoes.length > 10 ? parsed.whatItDoes : fallback.whatItDoes,
    tacticalNote: fallback.tacticalNote,
    betterAlternative: fallback.betterAlternative,
    source: geminiParsed ? 'gemini:2.5-flash' : `ollama:${OLLAMA_MODEL}`,
  };
}

/**
 * Interactive Q&A coach for any position in the Analysis tab.
 */
async function askCoachQuestion({
  fen,
  fenBefore,
  playedSan,
  turnColor = 'w',
  question,
  bestSan,
  suggestedBestSan,
  bestPurpose,
  evalDisplay,
  motifs,
  whyPlayed,
  whatItDoes,
  classification,
  bestPvSan = [],
  oppPvSan = [],
  mentionedMoves = [],
}) {
  const moveRefutationFacts = mentionedMoves.length
    ? mentionedMoves
        .map(
          (m) =>
            `${m.san} -> after move eval ${m.evalAfterDisplay}, opponent strongest reply ${m.refLine?.length ? m.refLine.join(' → ') : m.refutationSan || 'none'}${
              m.isBlunder ? ' (BLUNDER! Loses heavily)' : ''
            }`
        )
        .join('; ')
    : 'None';

  const cleanMotifs = Array.isArray(motifs) ? motifs.filter(Boolean) : [];
  const pvTwoSided = bestPvSan.length ? bestPvSan.join(' → ') : bestSan || 'N/A';
  const afterTwoSided = oppPvSan.length ? oppPvSan.join(' → ') : 'N/A';

  const prompt = `You are a sharp World-Champion Chess Coach (Magnus Carlsen + Mikhail Tal + D Gukesh wisdom in crisp, natural Hinglish).
ALWAYS compute & explain BOTH sides' moves (if player plays X, what opponent replies Y, and how player responds Z).
Check what suggestion the analysis gave (${suggestedBestSan || bestSan}) and directly answer why it was best OR honestly verify if the user's alternative works.
Keep under 110 words.
Position Before Move FEN: ${fenBefore || fen}
Position After Move FEN: ${fen}
Side to Move Before: ${turnColor === 'w' ? 'White' : 'Black'}
Move Played: ${playedSan || 'N/A'} (${classification || 'Reviewed'})
Analysis Note Shown: ${whyPlayed || ''} ${whatItDoes || ''}
Engine Best Suggestion: ${bestPurpose || bestSan || 'N/A'} (2-Sided Best Line: ${pvTwoSided})
After Played Move Best Counter-Line: ${afterTwoSided} (Current Eval: ${evalDisplay || '0.0'})
Specific Move(s) Tested From Question: ${moveRefutationFacts}
Key Motifs: ${cleanMotifs.join(', ') || 'King safety, piece activity & defended squares'}
Player Question: ${question}`;

  if (GEMINI_API_KEY) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await (nativeFetch || fetch)(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const gData = await res.json();
        const gAnswer = (gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        if (gAnswer) {
          return { answer: gAnswer, source: 'gemini:2.5-flash+stockfish' };
        }
      }
    } catch {}
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await (nativeFetch || fetch)(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        options: { temperature: 0.4, num_predict: 160, num_ctx: 1024 },
      }),
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error('Ollama error');
    const data = await res.json();
    const answer = (data.response || '').trim();
    if (answer) {
      return { answer, source: `ollama:${OLLAMA_MODEL}+stockfish` };
    }
  } catch {
    clearTimeout(timer);
  }

  const blunderAlert = mentionedMoves.find((m) => m.isBlunder);
  if (blunderAlert) {
    return {
      answer: `Sahi point pakda! Agar ${blunderAlert.san} khelte toh opponent turant ${blunderAlert.refLine?.length ? blunderAlert.refLine.join(' → ') : blunderAlert.refutationSan || 'strong counter'} maar deta (eval ${blunderAlert.evalAfterDisplay}). Stockfish ke hisaab se yahan best 2-sided plan ${pvTwoSided} hai (${evalDisplay || '0.0'})!`,
      source: 'stockfish-16-coach',
    };
  }

  if (mentionedMoves.length > 0) {
    const first = mentionedMoves[0];
    return {
      answer: `${first.san} ke baad Stockfish eval ${first.evalAfterDisplay} banta hai — opponent reply line: ${first.refLine?.length ? first.refLine.join(' → ') : first.refutationSan || 'consolidation'}. Uska comparison best suggestion ${bestSan || 'engine move'} (line: ${pvTwoSided}) se karne par ${bestSan || 'engine line'} zyada accurate control deta hai (${evalDisplay || '0.0'}).`,
      source: 'stockfish-16-coach',
    };
  }

  const whyBestLine = bestSan && playedSan && bestSan !== playedSan
    ? `${playedSan} ke badle ${bestSan} suggest kiya gaya kyunki 2-sided line (${pvTwoSided}) dono sides ke best replies ke baad position eval ${evalDisplay || '0.0'} par strong rakhti hai.`
    : `Current board par 2-sided best continuation ${oppPvSan.length ? afterTwoSided : pvTwoSided} hai (Eval: ${evalDisplay || '0.0'}).`;

  return {
    answer: `${whyBestLine} Key focus: ${cleanMotifs.join(', ') || 'piece safety, traps & counter-threats'}.`,
    source: 'stockfish-16-coach',
  };
}

module.exports = {
  checkOllamaHealth,
  explainMoveWithOllama,
  askCoachQuestion,
};
