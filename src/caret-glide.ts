// How the caret moves between letters. Display only, never a test condition. Spring carries its
// momentum from key to key (src/motion.ts), Smooth glides over CARET_GLIDE, Instant jumps. A profile
// that chose Smooth or Instant keeps it; one that never chose gets Spring.
export type TypingMotion = 'spring' | 'smooth' | 'instant';

export const TYPING_MOTIONS: readonly TypingMotion[] = ['spring', 'smooth', 'instant'];

export function normalizeTypingMotion(value: unknown): TypingMotion {
  return value === 'smooth' || value === 'instant' ? value : 'spring';
}

// How long the Smooth caret takes to glide to the next letter, in whole milliseconds. Shorter is
// faster. Profiles saved before the setting existed get the default.
export const CARET_GLIDE = { min: 40, max: 160, step: 10, default: 80 } as const;

export function normalizeCaretGlide(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return CARET_GLIDE.default;
  const stepped = Math.round(value / CARET_GLIDE.step) * CARET_GLIDE.step;

  return Math.min(CARET_GLIDE.max, Math.max(CARET_GLIDE.min, stepped));
}

// The Spring caret: a critically damped spring, so a burst of keys carries one smooth motion from
// letter to letter with no overshoot. omega is its natural frequency, per second. A spring still
// moving after maxSettleMs since its target last changed is placed on the letter, so it never runs on.
export const CARET_SPRING = { omega: 38, settle: 0.1, settleSpeed: 2, maxSettleMs: 300 } as const;

export interface SpringState { x: number; v: number }

// Single keys and medium-speed typing glide with a fluid, Monkeytype-like ease-out (omega 26);
// only fast bursts (>110 wpm, <110 ms between keys) tighten smoothly up to omega 56 so the caret
// stays right on the typist's fingertips without ever feeling stiff at relaxed speeds.
export function typingFrequency(intervalMs: number) {
  return 26 + 30 * Math.max(0, Math.min(1, (110 - intervalMs) / 65));
}

// Preserve forward momentum across fast bursts (C1 continuity, never overshooting) while giving
// relaxed/single-key steps and Backspace reversals a smooth ease-out lift (0.65 * gap * omega)
// so each letter glides fluidly into place instead of hesitating or snapping rigidly.
export function springVelocity(x: number, v: number, target: number, omega: number) {
  const gap = target - x;

  if (!gap) return 0;
  const dir = Math.sign(gap);
  const aligned = dir * v;
  const lift = Math.abs(gap) * omega * 0.65;

  if (aligned > 0) return dir * Math.min(Math.abs(gap) * omega, Math.max(aligned, lift));

  return dir * lift;
}

// The exact solution of the critically damped spring over dtS seconds, not a numerical step, so any
// frame rate and any dropped frame land on the same curve and can never diverge.
export function springStep({ x, v }: SpringState, target: number, dtS: number, omega: number = CARET_SPRING.omega): SpringState {
  const t = Number.isFinite(dtS) ? Math.max(0, dtS) : 0;
  const offset = x - target;
  const slope = v + omega * offset;
  const decay = Math.exp(-omega * t);

  return { x: target + (offset + slope * t) * decay, v: (v - omega * slope * t) * decay };
}

export const springSettled = ({ x, v }: SpringState, target: number) => Math.abs(target - x) < CARET_SPRING.settle && Math.abs(v) < CARET_SPRING.settleSpeed;
