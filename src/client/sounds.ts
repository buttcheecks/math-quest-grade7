export type GameSound = 'correct' | 'incorrect' | 'levelComplete' | 'matchFound' | 'matchEnd';

const SOUND_NOTES: Record<GameSound, { notes: number[]; duration: number; waveform: OscillatorType }> = {
  correct: { notes: [660, 880], duration: 0.11, waveform: 'sine' },
  incorrect: { notes: [330, 247], duration: 0.14, waveform: 'triangle' },
  levelComplete: { notes: [523, 659, 784, 1047], duration: 0.14, waveform: 'sine' },
  matchFound: { notes: [440, 587, 784], duration: 0.12, waveform: 'triangle' },
  matchEnd: { notes: [784, 659, 523], duration: 0.16, waveform: 'sine' },
};

/** Small synthesized UI tones; no downloaded audio or additional dependencies. */
export function playGameSound(sound: GameSound, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  const AudioCtor = window.AudioContext;
  if (!AudioCtor) return;

  let context: AudioContext;
  try {
    context = new AudioCtor();
    const { notes, duration, waveform } = SOUND_NOTES[sound];
    const startAt = context.currentTime;

    notes.forEach((frequency, index) => {
      const start = startAt + index * duration * 0.82;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    });

    void context.resume().catch(() => undefined);
    window.setTimeout(() => void context.close().catch(() => undefined), notes.length * duration * 1000 + 180);
  } catch {
    // Audio is an enhancement and must never interrupt gameplay.
  }
}
