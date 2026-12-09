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

    // Iconic iPhone-style ascending "Ting-Ting!" double chime (B5 -> E6)
    const notes = [
      {
        offset: 0,
        partials: [
          { freq: 987.77, gain: 0.22, decay: 0.34 }, // B5 fundamental
          { freq: 1975.53, gain: 0.11, decay: 0.24 }, // B6 harmonic
          { freq: 2959.96, gain: 0.045, decay: 0.16 }, // F#7 sparkle
        ],
      },
      {
        offset: 0.135,
        partials: [
          { freq: 1318.51, gain: 0.26, decay: 0.62 }, // E6 fundamental
          { freq: 2637.02, gain: 0.13, decay: 0.42 }, // E7 harmonic
          { freq: 3951.07, gain: 0.055, decay: 0.26 }, // B7 sparkle
        ],
      },
    ];

    for (const note of notes) {
      const t0 = now + note.offset;
      for (const p of note.partials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, t0);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(p.gain, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decay);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + p.decay + 0.02);
      }
    }

    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 950);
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
