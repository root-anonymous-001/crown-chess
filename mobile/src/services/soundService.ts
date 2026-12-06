import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

export type SoundEffectType =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'brilliant'
  | 'victory'
  | 'defeat'
  | 'notify';

// Synthesize compact PCM WAV data-URI tones so sound effects work 100% offline with zero external assets
function buildToneWavBase64(frequencies: number[], durationMs: number, volume = 0.38): string {
  const sampleRate = 16000;
  const totalSamples = Math.floor((sampleRate * durationMs) / 1000);
  const buffer = new Uint8Array(44 + totalSamples * 2);
  const view = new DataView(buffer.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const segLen = totalSamples / Math.max(1, frequencies.length);
  for (let i = 0; i < totalSamples; i++) {
    const segIdx = Math.min(frequencies.length - 1, Math.floor(i / segLen));
    const freq = frequencies[segIdx];
    const t = i / sampleRate;
    const localProgress = (i % segLen) / segLen;
    const envelope = Math.exp(-localProgress * 5.2) * (1 - Math.exp(-localProgress * 40));
    const sample = Math.sin(2 * Math.PI * freq * t) * envelope * volume;
    const int16 = Math.max(-32767, Math.min(32767, Math.floor(sample * 32767)));
    view.setInt16(44 + i * 2, int16, true);
  }

  // Pure JS base64 encode
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < buffer.length; i += 3) {
    const b1 = buffer[i];
    const b2 = i + 1 < buffer.length ? buffer[i + 1] : 0;
    const b3 = i + 2 < buffer.length ? buffer[i + 2] : 0;
    const triple = (b1 << 16) | (b2 << 8) | b3;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < buffer.length ? chars[(triple >> 6) & 63] : '=';
    out += i + 2 < buffer.length ? chars[triple & 63] : '=';
  }
  return `data:audio/wav;base64,${out}`;
}

const SOUND_URIS: Record<SoundEffectType, string> = {
  move: buildToneWavBase64([220, 175], 70, 0.32),
  capture: buildToneWavBase64([310, 140, 95], 110, 0.45),
  check: buildToneWavBase64([587, 784], 150, 0.42),
  castle: buildToneWavBase64([240, 320], 125, 0.35),
  promote: buildToneWavBase64([440, 554, 659, 880], 220, 0.4),
  brilliant: buildToneWavBase64([523, 659, 784, 1046], 280, 0.45),
  victory: buildToneWavBase64([392, 523, 659, 784], 320, 0.42),
  defeat: buildToneWavBase64([330, 262, 196], 300, 0.38),
  notify: buildToneWavBase64([660, 880], 130, 0.32),
};

let audioModeConfigured = false;
const playerCache: Partial<Record<SoundEffectType, ReturnType<typeof createAudioPlayer>>> = {};

export async function playChessEffect(
  type: SoundEffectType,
  { soundEnabled = true, hapticsEnabled = true }: { soundEnabled?: boolean; hapticsEnabled?: boolean } = {}
) {
  if (hapticsEnabled) {
    try {
      if (type === 'capture' || type === 'check' || type === 'brilliant') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      } else if (type === 'victory' || type === 'promote') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else if (type === 'defeat') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } catch {}
  }

  if (!soundEnabled) return;

  try {
    if (!audioModeConfigured) {
      audioModeConfigured = true;
      await setAudioModeAsync({ playsInSilentMode: true });
    }
    let player = playerCache[type];
    if (!player) {
      player = createAudioPlayer(SOUND_URIS[type]);
      playerCache[type] = player;
    }
    player.seekTo(0);
    player.play();
  } catch {
    // Graceful silent fallback if audio session unavailable
  }
}
