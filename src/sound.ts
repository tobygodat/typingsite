export type KeyOutcome = 'correct' | 'wrong' | 'delete' | 'blocked';

export interface SoundSettings { mode: string; volume: number }

interface SoundsOptions { settings?: () => SoundSettings; running?: () => boolean; AudioContextClass?: typeof AudioContext; defer?: (callback: () => void) => void; page?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> }

const audioHost: typeof globalThis & { webkitAudioContext?: typeof AudioContext } = globalThis;
// Typing sounds: a quiet click for each key and, if chosen, a low tick for a mistyped letter.
// Synthesised in code, so there are no audio files: every click is rendered once into a buffer when
// the context is built. Presentational only: the app tells this module what a key did after scoring
// has handled it, and nothing here is ever read back.

export const SOUND_MODES = ['off', 'clicks', 'clicks-errors'];
export const SOUND_LABELS = { off: 'off', clicks: 'clicks', 'clicks-errors': 'clicks + error tick' };
export const DEFAULT_SOUND_MODE = 'off';
export const DEFAULT_SOUND_VOLUME = 50;

// What scoring made of one key: an accepted letter, a mistyped letter, a backspace, or a key refused
// because stop on error is waiting for a correction.
export const KEY_OUTCOME = Object.freeze({ correct: 'correct', wrong: 'wrong', delete: 'delete', blocked: 'blocked' });
const KEY_OUTCOMES = Object.values(KEY_OUTCOME);

// Peak gain at full volume. Every voice is short and sits well below full scale.
const CLICK_PEAK = 0.9;
const TICK_PEAK = 0.36;

// A key outside a run, and the end of a run, suspend the context once the last key's voice (0.11 s at
// most) has played out.
const REST_AFTER_MS = 250;

export function normalizeSoundMode(value: unknown) {
  return typeof value === 'string' && SOUND_MODES.includes(value) ? value : DEFAULT_SOUND_MODE;
}

// Volume is a whole percentage, 0–100. Anything else (missing, text, NaN) falls back to the default.
export function normalizeSoundVolume(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SOUND_VOLUME;

  return Math.min(100, Math.max(0, Math.round(value)));
}

// Which sound a key makes, or null for silence. Off and volume 0 are silent. The tick is only for a
// mistyped letter, and only when the error tick is chosen; every other key is a click. A key refused
// under stop on error is a click: the tick already marked the letter that needs fixing.
export function soundFor(mode: string, volume: number, outcome: string) {
  if (!SOUND_MODES.includes(mode) || mode === 'off') return null;

  if (typeof volume !== 'number' || !(volume > 0)) return null;

  if (!KEY_OUTCOMES.some((known) => known === outcome)) return null;

  return outcome === KEY_OUTCOME.wrong && mode === 'clicks-errors' ? 'tick' : 'click';
}

// One key's outcome from scoring's verdict on each character it typed: an accent commit types two
// ("h). Each change is { correct, blocked }: correct is false for a key scored as a mistake (a wrong
// letter, a refused strict space), and blocked is set for a key that typed nothing. A mistake anywhere
// in the key outranks the rest; a key whose every character was refused is blocked.
export function keyOutcome(changes: { correct?: boolean; blocked?: boolean }[]) {
  if (changes.some((change) => change.correct === false)) return KEY_OUTCOME.wrong;

  return changes.every((change) => change.blocked) ? KEY_OUTCOME.blocked : KEY_OUTCOME.correct;
}

// Loudness follows the square of the slider so the low end stays usable.
export function gainFor(volume: unknown) {
  const level = normalizeSoundVolume(volume) / 100;

  return level * level;
}

// Which click a key makes: Backspace a soft muted tick, Space and Enter a deeper thock, every other
// key a letter click.
export type ClickVoice = 'letter' | 'space' | 'delete';

export function clickVoice(outcome: string, key?: string): ClickVoice {
  if (outcome === KEY_OUTCOME.delete) return 'delete';

  return key === ' ' || key === '\n' ? 'space' : 'letter';
}

// A key bottoming out, as three layers: a low body thump whose pitch drops as it lands, a short
// resonance of the case, and a crisp band of noise for the keycap's contact. Gains are relative to
// the voice's own peak, which `level` sets against the letter click.
interface VoiceSpec {
  seconds: number;
  level: number;
  body: { hz: number; drop: number; tau: number };
  shell: { hz: number; tau: number; gain: number };
  snap: { hz: number; q: number; tau: number; gain: number };
  rattle?: { at: number; gain: number };
}

export const CLICK_VOICES: Readonly<Record<ClickVoice, VoiceSpec>> = Object.freeze({
  letter: { seconds: 0.055, level: 1, body: { hz: 230, drop: 0.7, tau: 0.008 }, shell: { hz: 1250, tau: 0.003, gain: 0.32 }, snap: { hz: 4300, q: 1.1, tau: 0.0011, gain: 0.6 } },
  space: { seconds: 0.085, level: 0.75, body: { hz: 140, drop: 0.6, tau: 0.016 }, shell: { hz: 560, tau: 0.006, gain: 0.42 }, snap: { hz: 2600, q: 0.9, tau: 0.0015, gain: 0.34 }, rattle: { at: 0.009, gain: 0.16 } },
  delete: { seconds: 0.04, level: 0.3, body: { hz: 360, drop: 0.3, tau: 0.005 }, shell: { hz: 950, tau: 0.0025, gain: 0.22 }, snap: { hz: 1900, q: 0.8, tau: 0.0008, gain: 0.26 } },
});

// Letters get eight renders, two per group of keys, so a key sounds like itself and a doubled letter
// still alternates. The others get two each.
const VARIANTS: Readonly<Record<ClickVoice, number>> = { letter: 8, space: 2, delete: 2 };

// The peak sample of a letter click; chosen so its loudness matches the filtered noise burst that
// came before it.
const VOICE_PEAK = 0.88;

function random(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// One render of a voice as raw samples, peaking at VOICE_PEAK × level. `seed` picks the variant:
// each moves pitch, band and decay a little, as no two keys on a board sound alike.
export function renderVoice(spec: VoiceSpec, sampleRate: number, seed: number) {
  const next = random(seed);
  const vary = (amount: number) => 1 + (next() - 0.5) * amount;
  const length = Math.max(1, Math.round(sampleRate * spec.seconds));
  const out = new Float32Array(length);
  const dt = 1 / sampleRate;
  const bodyHz = spec.body.hz * vary(0.12);
  const bodyTau = spec.body.tau * vary(0.2);
  const shellHz = spec.shell.hz * vary(0.16);
  const snapHz = spec.snap.hz * vary(0.24);
  const dropTau = 0.003;
  // A constant-peak band-pass (RBJ) shapes the noise into the contact snap.
  const w = (2 * Math.PI * Math.min(snapHz, sampleRate * 0.45)) / sampleRate;
  const alpha = Math.sin(w) / (2 * spec.snap.q);
  const b0 = alpha / (1 + alpha);
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  // Every decay is a per-sample factor, so the loop calls no exp.
  const factor = (tau: number) => Math.exp(-dt / tau);
  const [attackStep, dropStep, bodyStep, shellStep, snapStep] = [factor(0.0004), factor(dropTau), factor(bodyTau), factor(spec.shell.tau), factor(spec.snap.tau)];
  let [attack, drop, bodyLevel, shellLevel, snapLevel, rattleLevel] = [1, 1, 1, spec.shell.gain, 3 * spec.snap.gain, 0];
  const rattleAt = spec.rattle ? Math.round(spec.rattle.at * sampleRate) : -1;
  const bodyTurn = 2 * Math.PI * bodyHz;
  const shellTurn = 2 * Math.PI * shellHz * dt;
  const clip = Math.tanh(1.6);
  const fadeFrom = Math.floor(length * 0.8);
  let peak = 0;

  for (let i = 0; i < length; i += 1) {
    const t = i * dt;
    // Soft clipping gives the thump harmonics a laptop speaker can play.
    const body = Math.tanh(1.6 * Math.sin(bodyTurn * (t + spec.body.drop * dropTau * (1 - drop))) * bodyLevel) / clip;
    const noise = next() * 2 - 1;
    const band = b0 * (noise - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = noise;
    y2 = y1;
    y1 = band;

    if (i === rattleAt) rattleLevel = 3 * spec.snap.gain * (spec.rattle?.gain ?? 0);
    const fade = i < fadeFrom ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - fadeFrom)) / (length - fadeFrom));
    const sample = (1 - attack) * fade * (body + shellLevel * Math.sin(shellTurn * i) + band * (snapLevel + rattleLevel));
    out[i] = sample;
    peak = Math.max(peak, Math.abs(sample));
    attack *= attackStep;
    drop *= dropStep;
    bodyLevel *= bodyStep;
    shellLevel *= shellStep;
    snapLevel *= snapStep;
    rattleLevel *= snapStep;
  }

  const scale = peak > 0 ? (VOICE_PEAK * spec.level) / peak : 0;

  for (let i = 0; i < length; i += 1) out[i] = (out[i] ?? 0) * scale;

  return out;
}

type VoiceBank = Record<ClickVoice, AudioBuffer[]>;

const SEEDS: Readonly<Record<ClickVoice, number>> = { letter: 0x5eed, space: 0x7a9c, delete: 0x3d1e };

// Every click is rendered once, when the context is built (never inside a key), so a key costs one
// buffer source and one gain node and nothing is filtered live.
function renderVoices(context: AudioContext): VoiceBank {
  const bank = (voice: ClickVoice) => Array.from({ length: VARIANTS[voice] }, (_, variant) => {
    const samples = renderVoice(CLICK_VOICES[voice], context.sampleRate, SEEDS[voice] + variant * 7919);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);

    return buffer;
  });

  return { letter: bank('letter'), space: bank('space'), delete: bank('delete') };
}

// Each voice fades in over a few milliseconds and dies away smoothly: a level that jumps or stops
// dead is heard as a sharp snap across the whole spectrum.
function envelope(param: AudioParam, at: number, peak: number, attack: number, decay: number) {
  param.setValueAtTime(0, at);
  param.linearRampToValueAtTime(peak, at + attack);
  param.setTargetAtTime(0, at + attack, decay);
}

// A pre-rendered click. The buffer carries its own shape; the gain only sets the level, opens in half
// a millisecond and closes once the buffer has played out.
function playClick(context: AudioContext, gain: number, buffer: AudioBuffer | undefined, seconds: number) {
  if (!buffer) return;
  const at = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const amp = context.createGain();
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(CLICK_PEAK * gain, at + 0.0005);
  amp.gain.setTargetAtTime(0, at + seconds, 0.002);
  source.connect(amp);
  amp.connect(context.destination);
  source.start(at);
  source.stop(at + seconds);
}

// A soft, falling low tone, a pure sine with no edge: different enough from the click to hear
// without looking.
function playTick(context: AudioContext, gain: number) {
  const at = context.currentTime;
  const tone = context.createOscillator();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(392, at);
  tone.frequency.exponentialRampToValueAtTime(262, at + 0.08);
  const amp = context.createGain();
  envelope(amp.gain, at, TICK_PEAK * gain, 0.008, 0.012);
  tone.connect(amp);
  amp.connect(context.destination);
  tone.start(at);
  tone.stop(at + 0.11);
}

// After the key's letter has painted: building an AudioContext can hold the main thread for tens of
// milliseconds, so it never happens inside input handling.
function afterPaint(callback: () => void) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(callback, 0));
  else setTimeout(callback, 0);
}

// settings() returns { mode, volume } at the moment of each key. Every event only says what the
// context should be (want) and reconcile() moves it there:
//   closed  no context: nothing has asked for sound yet, or sound is off or at volume 0;
//   asleep  built and suspended: sound was chosen, the page is hidden, or no key for a while outside a run;
//   awake   built and running: a key was just typed, or a run is in progress.
// The context is built after the settings first ask for an audible sound (sync), whether a person
// chose it or a saved profile brought it, so the first key is heard. A key that finds no context, as
// after the browser closed one, asks for one after itself and stays silent. It is never built inside
// an event.
export function createSounds({ settings = () => ({ mode: 'off', volume: 0 }), running = () => false, AudioContextClass = audioHost.AudioContext || audioHost.webkitAudioContext, defer = afterPaint, page = globalThis.document }: SoundsOptions = {}) {
  let want = 'closed';
  let context: AudioContext | null = null;
  let voices: VoiceBank | null = null;
  let alternate = 0;
  // The state last requested of this context, null until a request is made. context.state changes
  // only once the audio thread has acted, so a request still in flight is judged by what was asked, and
  // by context.state too, since a context can change state by itself: a new one may report 'suspended'
  // and start running a moment later, so its state at construction says nothing about where it is going.
  let asked: 'awake' | 'asleep' | null = null;
  let pending = false;
  let failed = false;
  let resting: ReturnType<typeof setTimeout> | undefined;

  const audible = () => {
    const { mode, volume } = settings();

    return soundFor(mode, volume, 'correct') !== null;
  };

  const request = (method: 'resume' | 'suspend') => {
    asked = method === 'resume' ? 'awake' : 'asleep';

    try { Promise.resolve(context?.[method]()).catch(() => {}); } catch {}
  };

  function release() {
    clearTimeout(resting);
    resting = undefined;
    const closing = context;
    context = null;
    voices = null;
    asked = null;
    failed = false;

    if (!closing) return;

    try { Promise.resolve(closing.close?.()).catch(() => {}); } catch {}
  }

  function reconcile() {
    if (context?.state === 'closed') { context = null; voices = null; }

    if (want === 'closed') release();
    else if (!context) queueBuild();
    else if (want === 'awake' && (asked !== 'awake' || context.state !== 'running')) request('resume');
    else if (want === 'asleep' && (asked !== 'asleep' || context.state === 'running')) request('suspend');
  }

  function build() {
    if (context || failed || want === 'closed' || !audible() || !AudioContextClass) return;

    try {
      context = new AudioContextClass({ latencyHint: 'interactive' });
      voices = renderVoices(context);
      asked = null;
    } catch {
      // No audio device, or the browser refused: stay silent until sound is turned off and on again.
      const broken = context;
      context = null;
      voices = null;
      failed = true;

      try { Promise.resolve(broken?.close?.()).catch(() => {}); } catch {}

      return;
    }

    reconcile();
  }

  function queueBuild() {
    if (pending || failed || typeof AudioContextClass !== 'function') return;
    pending = true;
    defer(() => {
      pending = false;

      try { build(); } catch {}
    });
  }

  // Which render of a voice this key plays. A letter keeps to its key's pair; the pair alternates.
  function variant(voice: ClickVoice, key: string | undefined) {
    alternate ^= 1;

    if (voice !== 'letter') return alternate;
    const code = key ? key.charCodeAt(0) : Math.floor(Math.random() * 4);

    return (code % 4) * 2 + alternate;
  }

  // Never throws: a sound that can't play must not disturb input handling. `key` is the character the
  // key typed, when there is one: it picks the voice and its variant.
  function play(outcome: string, key?: string) {
    try {
      const { mode, volume } = settings();
      const kind = soundFor(mode, volume, outcome);

      if (!kind) {
        if (want === 'closed' && !context && resting === undefined) return null;
        sync();

        return null;
      }

      want = 'awake';
      reconcile();

      if (!running()) rest();
      else if (resting !== undefined) {
        clearTimeout(resting);
        resting = undefined;
      }

      if (!context) return null;

      if (kind === 'tick') playTick(context, gainFor(volume));
      else {
        const voice = clickVoice(outcome, key);
        playClick(context, gainFor(volume), voices?.[voice][variant(voice, key)], CLICK_VOICES[voice].seconds);
      }

      return kind;
    } catch {
      return null;
    }
  }

  // The settings changed or were loaded. Off or volume 0 closes the context, and a build still waiting
  // finds nothing to do. An audible setting queues the build for just after this change, never inside
  // it, and the context rests until the first key resumes it. That key's event is a user gesture, so
  // it also starts a context the browser built suspended for want of one, as Chrome does on a page
  // that has had no gesture yet and WebKit always does. A context already built keeps its state, so
  // moving the volume mid-run never delays the next click.
  function sync() {
    try {
      if (!audible()) want = 'closed';
      else if (want === 'closed') want = 'asleep';
      reconcile();
    } catch {}
  }

  function suspend() {
    clearTimeout(resting);
    resting = undefined;

    if (want === 'closed') return;
    want = 'asleep';
    reconcile();
  }

  // A key was typed or a run ended: suspend once the last voice has played out, unless a run is then in
  // progress. A pause mid-run stays awake; the run's end rests it again.
  function rest() {
    clearTimeout(resting);
    resting = setTimeout(() => {
      resting = undefined;

      try { if (!running()) suspend(); } catch {}
    }, REST_AFTER_MS);
  }

  const visibilityChanged = () => { if (page?.hidden) suspend(); };

  page?.addEventListener?.('visibilitychange', visibilityChanged);

  function dispose() {
    want = 'closed';
    page?.removeEventListener?.('visibilitychange', visibilityChanged);
    release();
  }

  return { play, sync, rest, dispose, hasContext: () => Boolean(context) };
}
