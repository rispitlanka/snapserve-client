let audioContext: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
};

/** Short cashier alert — plays /notification.mp3 if present, otherwise falls back to synthesized AudioContext tones. */
export const playPublicOrderNotificationSound = (): void => {
  if (typeof window === 'undefined') return;

  const audio = new Audio('/universfield-new-notification-036-485897.mp3');
  audio.play().catch(() => {
    // Fallback to synthesized sound if custom file fails to play or doesn't exist
    playSynthesizedBeep();
  });
};

const playSynthesizedBeep = (): void => {
  const ctx = getAudioContext();
  if (!ctx) return;

  void ctx.resume().catch(() => undefined);

  const now = ctx.currentTime;
  const tones = [
    { freq: 880, start: now, duration: 0.12 },
    { freq: 1174.66, start: now + 0.14, duration: 0.16 },
  ];

  for (const tone of tones) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = tone.freq;
    gain.gain.setValueAtTime(0.0001, tone.start);
    gain.gain.exponentialRampToValueAtTime(0.18, tone.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, tone.start + tone.duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(tone.start);
    oscillator.stop(tone.start + tone.duration + 0.02);
  }
};
