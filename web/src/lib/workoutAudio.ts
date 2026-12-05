/**
 * Live Audio Workout Coach powered by browser Web Speech API + Web Audio API.
 * Completely client-side with zero external API dependencies.
 */

import type { AppLanguage } from "./i18n";

export interface CoachExerciseAudioInput {
  name: string;
  muscleGroup: string;
  benefits: readonly string[];
  formRules: readonly string[];
  breathingCue: string;
  inhalePhase: string;
  exhalePhase: string;
  metricType: "REPS" | "DURATION" | "DISTANCE";
  reps: number | null;
  durationSeconds: number | null;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(frequencyHz: number, durationMs: number, volume = 0.12) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequencyHz, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
  } catch {
    // gracefully ignore autoplay restrictions
  }
}

export function playCountdownTick(enabled: boolean) {
  if (!enabled) return;
  playTone(660, 110, 0.1);
}

export function playGoChime(enabled: boolean) {
  if (!enabled) return;
  playTone(880, 180, 0.14);
  window.setTimeout(() => playTone(1174.66, 220, 0.14), 130);
}

export function playRestCompleteChime(enabled: boolean) {
  if (!enabled) return;
  playTone(587.33, 140, 0.12);
  window.setTimeout(() => playTone(880, 200, 0.12), 140);
}

export function playWorkoutCompleteChime(enabled: boolean) {
  if (!enabled) return;
  playTone(523.25, 140, 0.12);
  window.setTimeout(() => playTone(659.25, 140, 0.12), 130);
  window.setTimeout(() => playTone(783.99, 180, 0.12), 260);
  window.setTimeout(() => playTone(1046.5, 300, 0.14), 410);
}

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopCoachSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakCoachCue(
  text: string,
  enabled: boolean,
  lang: AppLanguage = "en",
  interrupt = true
): void {
  if (!enabled || !isSpeechSupported() || !text.trim()) return;
  try {
    if (interrupt) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    const preferredLocale = lang === "kn" ? "kn-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utterance.lang = preferredLocale;
    utterance.rate = 0.98;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const exactVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith(preferredLocale.toLowerCase())) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (exactVoice) {
      utterance.voice = exactVoice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech errors in headless / restricted environments
  }
}

export function buildExerciseIntroSpeech(
  ex: CoachExerciseAudioInput,
  setNumber: number,
  totalSets: number,
  lang: AppLanguage
): string {
  const goalPhrase =
    ex.metricType === "DURATION" && ex.durationSeconds
      ? `${ex.durationSeconds} seconds`
      : `${ex.reps ?? 10} reps`;

  if (setNumber > 1) {
    if (lang === "kn") {
      return `ಸೆಟ್ ${setNumber} — ${ex.name}. ${ex.breathingCue}`;
    }
    if (lang === "hi") {
      return `सेट ${setNumber} — ${ex.name}. ${ex.breathingCue}`;
    }
    return `Set ${setNumber} of ${totalSets}: ${ex.name}, ${goalPhrase}. ${ex.breathingCue}`;
  }

  const benefit = ex.benefits[0] ?? "";
  const topRules = ex.formRules.slice(0, 2).join(" ");

  if (lang === "kn") {
    return `ಮುಂದಿನ ವ್ಯಾಯಾಮ ${ex.name}. ಗುರಿ: ${goalPhrase}. ಪ್ರಯೋಜನ: ${benefit} ನಿಯಮ: ${topRules} ಉಸಿರಾಟ: ${ex.breathingCue}`;
  }
  if (lang === "hi") {
    return `अगला व्यायाम ${ex.name}. लक्ष्य: ${goalPhrase}. लाभ: ${benefit} नियम: ${topRules} श्वास: ${ex.breathingCue}`;
  }

  return `Next exercise: ${ex.name}, targeting ${ex.muscleGroup}, for ${goalPhrase}. Benefit: ${benefit} Form rules: ${topRules} Breathing: ${ex.breathingCue}`;
}

export function buildCountdownSpeech(secondsLeft: number, lang: AppLanguage): string {
  if (lang === "kn") {
    if (secondsLeft === 3) return "ಮೂರು";
    if (secondsLeft === 2) return "ಎರಡು";
    if (secondsLeft === 1) return "ಒಂದು";
  }
  if (lang === "hi") {
    if (secondsLeft === 3) return "तीन";
    if (secondsLeft === 2) return "दो";
    if (secondsLeft === 1) return "एक";
  }
  return String(secondsLeft);
}

export function buildRestSpeech(
  restSeconds: number,
  nextExerciseName: string | null,
  lang: AppLanguage
): string {
  if (lang === "kn") {
    return nextExerciseName
      ? `${restSeconds} ಸೆಕೆಂಡ್ ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ. ಆಳವಾಗಿ ಉಸಿರಾಡಿ. ಮುಂದಿನದು: ${nextExerciseName}.`
      : `${restSeconds} ಸೆಕೆಂಡ್ ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ. ಆಳವಾಗಿ ಉಸಿರಾಡಿ.`;
  }
  if (lang === "hi") {
    return nextExerciseName
      ? `${restSeconds} सेकंड आराम करें। गहरी सांस लें। अगला व्यायाम: ${nextExerciseName}.`
      : `${restSeconds} सेकंड आराम करें। गहरी सांस लें।`;
  }
  return nextExerciseName
    ? `Rest for ${restSeconds} seconds. Catch your breath. Next up: ${nextExerciseName}.`
    : `Rest for ${restSeconds} seconds. Shake it out and breathe evenly.`;
}

export function buildBreathingCueSpeech(
  inhalePhase: string,
  exhalePhase: string,
  lang: AppLanguage
): string {
  if (lang === "kn") {
    return `ಉಸಿರು ಒಳಗೆ ತೆಗೆದುಕೊಳ್ಳಿ: ${inhalePhase}. ಉಸಿರು ಹೊರಗೆ ಬಿಡಿ: ${exhalePhase}.`;
  }
  if (lang === "hi") {
    return `सांस अंदर लें: ${inhalePhase}. सांस बाहर छोड़ें: ${exhalePhase}.`;
  }
  return `Breathe steady. Inhale: ${inhalePhase}. Exhale: ${exhalePhase}.`;
}
