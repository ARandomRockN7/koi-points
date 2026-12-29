const KEY = 'khoi:sound';
const listeners = new Set<() => void>();

export function soundEnabled() {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'off');
  } catch {}
  listeners.forEach((l) => l());
}

export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function respectMuteSwitch() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = 'ambient';
  } catch {}
}

function audioContextCtor() {
  return (
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

let ctx: AudioContext | null = null;

function mark(state: string) {
  document.documentElement.dataset.sound = state;
}

/** Create or resume audio during a tap so a later completion can play. */
export function unlockSound() {
  if (!soundEnabled() || reducedMotion()) return;
  respectMuteSwitch();
  const AudioCtx = audioContextCtor();
  if (!AudioCtx) return;
  try {
    ctx ??= new AudioCtx();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {}
}

export function armSound() {
  const arm = () => unlockSound();
  window.addEventListener('pointerdown', arm, { capture: true });
  window.addEventListener('keydown', arm, { capture: true });
}

/** Short success ping. Skips when sound is off, motion is reduced, or the browser stays silent. */
export function playSuccess() {
  if (!soundEnabled() || reducedMotion()) {
    mark('skipped');
    return;
  }
  respectMuteSwitch();
  const AudioCtx = audioContextCtor();
  if (!AudioCtx) {
    mark('skipped');
    return;
  }
  try {
    ctx ??= new AudioCtx();
    const start = () => {
      if (!ctx || ctx.state !== 'running') {
        mark('skipped');
        return;
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      gain.connect(ctx.destination);
      const tone = (freq: number, at: number) => {
        const osc = ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        osc.connect(gain);
        osc.start(at);
        osc.stop(at + 0.16);
      };
      tone(659, now);
      tone(880, now + 0.09);
      mark('played');
    };
    if (ctx.state === 'suspended') void ctx.resume().then(start, () => mark('skipped'));
    else start();
  } catch {
    mark('skipped');
  }
}
