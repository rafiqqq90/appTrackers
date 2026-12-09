import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const TING_ASSET = require('../../assets/sounds/ting.wav');

let nativePlayer: AudioPlayer | null = null;
let audioModeConfigured = false;

function playWebTing(): void {
  try {
    const AudioCtx =
      (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const partials = [
      { freq: 1318.5, gain: 0.24, decay: 0.72 }, // E6 fundamental
      { freq: 2637.0, gain: 0.12, decay: 0.45 }, // E7 harmonic
      { freq: 3951.0, gain: 0.05, decay: 0.28 }, // B7 sparkle
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(p.gain, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    }

    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 900);
  } catch {
    // ignore if browser blocks autoplay audio
  }
}

async function playNativeTing(): Promise<void> {
  try {
    if (!audioModeConfigured) {
      audioModeConfigured = true;
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });
    }

    if (!nativePlayer) {
      nativePlayer = createAudioPlayer(TING_ASSET);
    }

    await nativePlayer.seekTo(0);
    nativePlayer.play();
  } catch {
    // ignore audio playback errors
  }
}

/**
 * Triggers a crisp bell "Ting!" chime + tactile success haptic vibration
 * when all daily tasks reach 100% completion.
 */
export function triggerAllTasksCompletedFeedback(): void {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([18, 45, 25]);
      }
      playWebTing();
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void playNativeTing();
    }
  } catch {
    // ignore unsupported platform feedback
  }
}
