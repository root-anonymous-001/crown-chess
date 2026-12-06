import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Speech from 'expo-speech';
import { resolveServerUrl } from './apiService';

const DEVANAGARI_HINTS: Array<[RegExp, string]> = [
  [/\bcheckmate\b/gi, 'चेकमेट'],
  [/\bgrandmaster\b/gi, 'ग्रैंडमास्टर'],
  [/\barrey?\b/gi, 'अरे'],
  [/\bbhai\b/gi, 'भाई'],
  [/\boye hoye\b/gi, 'ओए होए'],
  [/\bkya\b/gi, 'क्या'],
  [/\bchaal\b/gi, 'चाल'],
  [/\bchali hai\b/gi, 'चली है'],
  [/\bchali\b/gi, 'चली'],
  [/\bekdum\b/gi, 'एकदम'],
  [/\btune\b/gi, 'तूने'],
  [/\bkar diya\b/gi, 'कर दिया'],
  [/\bkhel khatam\b/gi, 'खेल ख़तम'],
  [/\bseedha\b/gi, 'सीधा'],
  [/\braja\b/gi, 'राजा'],
  [/\bmohra\b/gi, 'मोहरा'],
  [/\buda diya\b/gi, 'उड़ा दिया'],
  [/\byaar\b/gi, 'यार'],
  [/\baag laga di\b/gi, 'आग लगा दी'],
  [/\bgayab\b/gi, 'गायब'],
  [/\bho raha hai\b/gi, 'हो रहा है'],
  [/\bthoka hai\b/gi, 'ठोका है'],
  [/\bab\b/gi, 'अब'],
  [/\btaali bajayenge\b/gi, 'ताली बजाएंगे'],
  [/\bdekho\b/gi, 'देखो'],
  [/\bbehtar\b/gi, 'बेहतर'],
  [/\bchahiye tha\b/gi, 'चाहिए था'],
  [/\biske badle\b/gi, 'इसके बदले'],
  [/\baankh band karke\b/gi, 'आँख बंद करके'],
  [/\bkhel raha tha\b/gi, 'खेल रहा था'],
  [/\bmuft\b/gi, 'मुफ़्त'],
  [/\bmistake\b/gi, 'मिस्टेक'],
  [/\bblunder\b/gi, 'ब्लंडर'],
];

function toCrispDevanagariHinglish(text: string): string {
  let out = String(text || '')
    .replace(/[#*`]/g, '')
    .replace(/\(\+?[-#0-9.]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [pattern, rep] of DEVANAGARI_HINTS) {
    out = out.replace(pattern, rep);
  }
  return out;
}

const CAPTURE_LINES = [
  'अरे बूम! सीधा मोहरा उड़ा दिया भाई, ओपोनेंट पूरा हिल गया!',
  'क्या कैप्चर मारा है यार, बोर्ड पे आग लगा दी!',
  'एक और पीस गायब! ओपोनेंट का प्लान फेल हो रहा है!',
];

const CHECK_LINES = [
  'चेक ठोका है भाई! अब राजा भागेगा कहाँ?',
  'सीधा राजा पे अटैक! फुल ग्रैंडमास्टर प्रेशर ऑन!',
];

const BRILLIANT_LINES = [
  'अरे भाई क्या क्रेज़ी चाल चली है! एकदम ग्रैंडमास्टर मोड ऑन कर दिया तूने!',
  'ओए होए! ये मूव देख के तो खुद विश्वनाथन सर भी ताली बजाएंगे!',
];

const BOT_GOOD_LINES = [
  'ध्यान से खेल बॉस, सामने वाला फुल कुक करने के मूड में है!',
];

let activeNeuralPlayer: ReturnType<typeof createAudioPlayer> | null = null;
let lastSpeechToken = 0;
let lastMatchSpeechAt = 0;

export function stopRoastSpeech() {
  lastSpeechToken++;
  try {
    Speech.stop();
  } catch {}
  try {
    if (activeNeuralPlayer) {
      activeNeuralPlayer.pause();
      activeNeuralPlayer.remove();
      activeNeuralPlayer = null;
    }
  } catch {}
}

/**
 * Speaks commentary using crystal-clear Indian Neural TTS (`hi-IN-MadhurNeural`) via companion/cloud server
 * when online, with clean Devanagari hi-IN TTS fallback when completely offline.
 */
export async function speakRoastLine(text: string, enabled = true, serverUrlOverride?: string) {
  if (!enabled || !text) return;
  stopRoastSpeech();
  const token = ++lastSpeechToken;
  const clean = toCrispDevanagariHinglish(text).slice(0, 320);

  try {
    const base = resolveServerUrl(serverUrlOverride);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    const res = await fetch(`${base}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, voice: 'hi-IN-MadhurNeural' }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok && token === lastSpeechToken) {
      const data = await res.json();
      if (data?.audioBase64 && token === lastSpeechToken) {
        await setAudioModeAsync({ playsInSilentMode: true });
        const player = createAudioPlayer(`data:audio/mpeg;base64,${data.audioBase64}`);
        activeNeuralPlayer = player;
        player.play();
        return;
      }
    }
  } catch {
    // Graceful fallback to hi-IN device speech below
  }

  if (token !== lastSpeechToken) return;
  try {
    Speech.speak(clean, {
      language: 'hi-IN',
      pitch: 1.0,
      rate: 0.98,
    });
  } catch {}
}

export function speakMatchEvent(
  kind: 'capture' | 'check' | 'checkmate' | 'brilliant' | 'bot_pressure',
  enabled = true,
  serverUrlOverride?: string
) {
  if (!enabled) return;
  const now = Date.now();
  if (kind !== 'checkmate' && kind !== 'brilliant' && now - lastMatchSpeechAt < 5000) {
    return;
  }
  let line = '';
  if (kind === 'checkmate') {
    line = 'चेकमेट! खेल ख़तम टाटा बाय बाय! क्या क्रेज़ी मैच था भाई!';
  } else if (kind === 'brilliant') {
    line = BRILLIANT_LINES[Math.floor(Math.random() * BRILLIANT_LINES.length)];
  } else if (kind === 'check') {
    line = CHECK_LINES[Math.floor(Math.random() * CHECK_LINES.length)];
  } else if (kind === 'capture') {
    line = CAPTURE_LINES[Math.floor(Math.random() * CAPTURE_LINES.length)];
  } else if (kind === 'bot_pressure') {
    line = BOT_GOOD_LINES[Math.floor(Math.random() * BOT_GOOD_LINES.length)];
  }
  if (line) {
    lastMatchSpeechAt = Date.now();
    speakRoastLine(line, enabled, serverUrlOverride);
  }
}
