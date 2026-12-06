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
}) {
  const prompt = `You are a hilarious, witty Indian Chess Streamer & Grandmaster Coach (Samay Raina style banter, energetic Hinglish, playful roasting on blunders, massive hype on brilliant moves — keep it clean without extreme profanity).
Explain THIS exact move using ONLY the verified engine facts. Never give generic filler!
Position FEN: ${fenBefore}
Move Played: ${playedSan} (${classification})
Engine Best Move: ${bestSan || playedSan}
Best Continuation Line (UCI): ${(bestPvLine || []).join(' ') || 'N/A'}
Opponent Immediate Threat / Plan: ${oppPlan || 'Consolidate position'}
Evaluation After Move: ${evalDisplay}
Verified Motifs: ${motifs.join(', ') || 'Positional balance'}

Return strict JSON with keys:
"whyPlayed" (1-2 punchy Desi streamer Hinglish sentences on the exact idea/threat of ${playedSan}),
"whatItDoes" (1-2 funny yet sharp GM Hinglish sentences roasting if Mistake/Blunder or hyping if Brilliant/Best, explaining opponent's exact next plan and what ${bestSan || playedSan} achieves).`;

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
async function askCoachQuestion({ fen, question, bestSan, evalDisplay, motifs }) {
  const prompt = `You are a hilarious, witty Indian Chess Streamer & Grandmaster Coach (Samay Raina style banter, natural crisp Hinglish, zero extreme profanity).
Keep it under 70 words, practical and tactically sharp.
FEN: ${fen}
Engine Best Move: ${bestSan || 'N/A'} (Eval: ${evalDisplay || '0.0'})
Key Motifs: ${(motifs || []).join(', ') || 'None'}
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
          return { answer: gAnswer, source: 'gemini:2.5-flash' };
        }
      }
    } catch {}
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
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
      return { answer, source: `ollama:${OLLAMA_MODEL}` };
    }
  } catch {
    clearTimeout(timer);
  }

  return {
    answer: `Position eval ${evalDisplay || 'barabar'} hai boss. Yaha sabse tagda move ${bestSan || 'center control aur piece development'} hai. Dhyaan rakhna: ${(motifs || ['piece coordination aur Raja ki safety']).join(', ')}.`,
    source: 'engine-coach-fallback',
  };
}

module.exports = {
  checkOllamaHealth,
  explainMoveWithOllama,
  askCoachQuestion,
};
