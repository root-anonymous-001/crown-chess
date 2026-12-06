const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const ROMAN_TO_DEVANAGARI = [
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
  [/\btumne\b/gi, 'तुमने'],
  [/\bkar diya\b/gi, 'कर दिया'],
  [/\bkhel khatam\b/gi, 'खेल ख़तम'],
  [/\bseedha\b/gi, 'सीधा'],
  [/\braja\b/gi, 'राजा'],
  [/\bmohra\b/gi, 'मोहरा'],
  [/\buda diya\b/gi, 'उड़ा दिया'],
  [/\bsoch me pad gaya\b/gi, 'सोच में पड़ गया'],
  [/\byaar\b/gi, 'यार'],
  [/\baag laga di\b/gi, 'आग लगा दी'],
  [/\bek aur\b/gi, 'एक और'],
  [/\bgayab\b/gi, 'गायब'],
  [/\bho raha hai\b/gi, 'हो रहा है'],
  [/\bthoka hai\b/gi, 'ठोका है'],
  [/\bab\b/gi, 'अब'],
  [/\bbhaagega kaha\b/gi, 'भागेगा कहाँ'],
  [/\btaali bajayenge\b/gi, 'ताली बजाएंगे'],
  [/\byeh?\b/gi, 'ये'],
  [/\bdekh ke toh\b/gi, 'देख के तो'],
  [/\bdhyaan se\b/gi, 'ध्यान से'],
  [/\bdekho\b/gi, 'देखो'],
  [/\bbehtar\b/gi, 'बेहतर'],
  [/\bchahiye tha\b/gi, 'चाहिए था'],
  [/\biske badle\b/gi, 'इसके बदले'],
  [/\baankh band karke\b/gi, 'आँख बंद करके'],
  [/\bkhel raha tha\b/gi, 'खेल रहा था'],
  [/\bmuft\b/gi, 'मुफ़्त'],
  [/\bkarne ka plan\b/gi, 'करने का प्लान'],
  [/\bshabash\b/gi, 'शाबाश'],
  [/\bkhiladi\b/gi, 'खिलाड़ी'],
  [/\bmaza aa gaya\b/gi, 'मज़ा आ गया'],
  [/\bgalti\b/gi, 'ग़लती'],
  [/\bmistake\b/gi, 'मिस्टेक'],
  [/\bblunder\b/gi, 'ब्लंडर'],
];

/**
 * Translates common Romanized Hindi words to crisp Devanagari while keeping chess English terms intact,
 * so hi-IN Neural TTS pronounces every Hinglish word with natural Indian clarity & stream energy.
 */
function normalizeHinglishForSpeech(text) {
  let out = String(text || '')
    .replace(/[#*`]/g, '')
    .replace(/\(\+?[-#0-9.]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of ROMAN_TO_DEVANAGARI) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

const ttsCache = new Map();

async function synthesizeIndianSpeechBase64(rawText, voiceName = 'hi-IN-MadhurNeural') {
  const cleanText = normalizeHinglishForSpeech(rawText).slice(0, 380);
  if (!cleanText) return null;

  const cacheKey = `${voiceName}:${cleanText}`;
  if (ttsCache.has(cacheKey)) {
    return ttsCache.get(cacheKey);
  }

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(cleanText);

  const chunks = [];
  const base64 = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TTS timeout')), 8000);
    audioStream.on('data', (chunk) => chunks.push(chunk));
    audioStream.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString('base64'));
    });
    audioStream.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  if (ttsCache.size > 60) {
    const oldest = ttsCache.keys().next().value;
    ttsCache.delete(oldest);
  }
  ttsCache.set(cacheKey, base64);
  return base64;
}

module.exports = {
  normalizeHinglishForSpeech,
  synthesizeIndianSpeechBase64,
};
