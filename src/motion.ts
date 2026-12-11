import { at as indexed } from './domain-values.js';

export interface TypingFxOptions { replayGap?: (gap: number) => void; tape?: () => boolean; ensureCharacters?: (index: number) => void }

type GhostSpot = { index: number; hidden: true } | { index: number; hidden: false; target: HTMLElement; left: number; row: number; width: number };

interface Ghost { cps: number; points: [number, number][] | null; cursor: number; start: number; frame: number; spot: GhostSpot | null; armed: boolean; seeked: number }
// Typing-surface motion: a sliding caret, line scrolling, and an optional
// ghost caret (the pace caret, or a friend's recorded run in a ghost race) that
// glides through the letters rather than hopping from one to the next.
// Everything here is presentational; scoring never reads from it.

import { tapeOffset } from './tape.js';
import { CARET_SPRING, springSettled, springStep, typingFrequency } from './caret-glide.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const IDLE_AFTER_MS = 800;

// A recorded run glides into each key over at most this long, so it moves at the
// friend's speed while typing and still waits out their pauses.
const REPLAY_GLIDE_MS = 150;

// Offsets relative to the display, walking up through any positioned ancestors.
function offsetIn(element: HTMLElement, display: HTMLElement) {
  let left = 0;
  let top = 0;

  for (let node: HTMLElement | null = element; node && node !== display; node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }

  return { left, top };
}

// The sliding word highlight (settings → word highlight → slide): one tint that glides from word to
// word on transforms alone. Its two rounded ends only translate and the flat middle between them
// scales, so the corners keep their radius at every width. It moves within its container, so the line
// scroll and the tape carry it; a move to another line, or back into view, snaps instead of sweeping.
export function createWordGlide() {
  const element = document.createElement('span');
  element.className = 'word-glide';
  element.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  const end = document.createElement('span');
  element.append(fill, end);
  let shown: { left: number; top: number; width: number; height: number } | null = null;
  let cap = 0;

  return {
    element,
    follow(word: HTMLElement | null, { instant = false } = {}) {
      element.classList.toggle('is-hidden', !word);

      if (!word) {
        shown = null;

        return;
      }

      const container = element.parentElement;

      if (!container) return;
      const box = word.getBoundingClientRect();
      const origin = container.getBoundingClientRect();
      const left = box.left - origin.left - container.clientLeft;
      const top = box.top - origin.top - container.clientTop;

      if (shown && left === shown.left && top === shown.top && box.width === shown.width) return;
      const jump = instant || !shown || Math.abs(top - shown.top) > box.height / 2 || reducedMotion.matches;
      cap ||= end.offsetWidth;

      if (jump) element.classList.add('is-snapping');

      if (box.height !== shown?.height) element.style.height = `${box.height}px`;
      element.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      fill.style.transform = `scaleX(${Math.max(0, box.width - 2 * cap)})`;
      end.style.transform = `translateX(${box.width - cap}px)`;

      if (jump) {
        element.getBoundingClientRect();
        element.classList.remove('is-snapping');
      }

      shown = { left, top, width: box.width, height: box.height };
    },
  };
}

export function createTypingFx(wrap: HTMLElement, display: HTMLElement, options: TypingFxOptions = {}) {
  const caret = document.createElement('span');
  caret.className = 'caret';
  const bar = document.createElement('span');
  bar.className = 'caret-bar';
  caret.append(bar);
  const ghostCaret = document.createElement('span');
  ghostCaret.className = 'ghost-caret is-hidden';

  for (const node of [caret, ghostCaret]) node.setAttribute('aria-hidden', 'true');
  // A pacer moves at `cps`; a recorded run follows `points`, [ms from the first key, characters typed].
  const ghost: Ghost = { cps: 0, points: null, cursor: 0, start: 0, frame: 0, spot: null, armed: false, seeked: 0 };
  const wordGlide = createWordGlide();
  let glideWord: HTMLElement | null = null;

  let characters: (HTMLElement | undefined)[] = [];
  let position = 0;
  let caretRow = 0;
  let frame = 0;
  // moved: when the target last changed, so a spring that has not settled by maxSettleMs is placed.
  const spring = { x: 0, v: 0, target: 0, frame: 0, last: 0, moved: -Infinity, omega: typingFrequency(Infinity) };
  let snapNext = true;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  // Tape mode (one line): the scroll, and what the caret was doing at the last measure.
  let tapeScroll = 0;
  let tapeWord: HTMLElement | null = null;
  let measuredPosition = 0;
  let wasTape = false;

  function setState(state: string) {
    wrap.dataset.caret = state;
  }

  // Tape mode: a re-layout or restart jumps straight to the new position; only steps use the
  // ~150 ms scroll from the stylesheet.
  function setScroll(transform: string, instant: boolean) {
    if (!instant) {
      if (display.style.transform !== transform) display.style.transform = transform;

      return;
    }

    display.style.transition = 'none';
    display.style.transform = transform;
    display.getBoundingClientRect();
    display.style.transition = '';
  }

  // One line: the caret travels right, and the tape steps by whole words near the right edge.
  function measureTape(x: number, current: HTMLElement | undefined, lineHeight: number, realign: boolean) {
    const forward = position > measuredPosition;
    measuredPosition = position;
    const word = current?.parentElement?.classList.contains('word') ? current.parentElement : null;
    const entered = word && (realign || (forward && word !== tapeWord));

    if (word) tapeWord = word;
    let span = null;

    if (entered) {
      const { left } = offsetIn(word, display);
      span = { left, right: left + word.offsetWidth };
    }

    const inset = parseFloat(getComputedStyle(wrap).getPropertyValue('--tape-inset')) || 0;
    tapeScroll = tapeOffset({ offset: tapeScroll, caret: x, word: span, width: display.clientWidth, margin: lineHeight * 0.6, inset, realign });
    setScroll(tapeScroll ? `translateX(-${tapeScroll}px)` : '', realign);
  }

  function measure(now: number) {
    const lineHeight = parseFloat(getComputedStyle(display).lineHeight) || 48;
    const current = characters[position];
    const last = characters.at(-1);
    let x = 0;
    let top = 0;

    // At a word's end with letters typed past it, the caret follows the last of them: a word that
    // long wraps inside itself, and its space would otherwise sit at the line's right edge.
    const word = current ? current.previousElementSibling : last?.parentElement;
    const tail = word?.classList.contains('word') ? word.lastElementChild : null;
    const extra = tail instanceof HTMLElement && tail.classList.contains('extra') ? tail : null;

    if (extra) {
      ({ left: x, top } = offsetIn(extra, display));
      x += extra.offsetWidth;
    } else if (current) {
      ({ left: x, top } = offsetIn(current, display));
    } else if (last) {
      ({ left: x, top } = offsetIn(last, display));
      x += last.offsetWidth;
    }

    // Keep the caret in the display's real content coordinates; the display
    // transform below removes the spacer from its visible position. Snap to
    // the row: a space's inline box sits lower than the letters around it.
    const row = Math.floor((top + lineHeight * 0.25) / lineHeight) * lineHeight;

    const tape = Boolean(options.tape?.());
    const switched = tape !== wasTape;

    if (switched) {
      // Switching layouts starts the tape from the beginning of the line; realign places it.
      wasTape = tape;
      tapeScroll = 0;
      tapeWord = null;
    }

    if (tape) measureTape(x, current, lineHeight, snapNext);
    else {
      const spacer = display.querySelector<HTMLElement>('.passage-spacer');
      const spacerHeight = spacer?.offsetHeight || 0;
      const logicalTop = top - spacerHeight;
      const line = Math.floor((logicalTop + lineHeight * 0.25) / lineHeight);
      const scrollY = spacerHeight + Math.max(0, line - 1) * lineHeight;
      // Leaving the tape lands the three lines on the caret's line at once; after that they scroll.
      setScroll(scrollY ? `translateY(-${scrollY}px)` : '', switched);
    }

    placeGlide(snapNext);
    placeCaret(x, row, snapNext || row !== caretRow, now);
    caretRow = row;
    snapNext = false;
  }

  function stopSpring() {
    cancelAnimationFrame(spring.frame);
    spring.frame = 0;
  }

  // A move to another line, a restart or a re-layout jumps, so the caret never sweeps across lines.
  function placeCaret(x: number, row: number, snap: boolean, now: number) {
    const springing = document.body.dataset.typingMotion === 'spring' && !reducedMotion.matches;

    if (!springing || snap) {
      stopSpring();
      Object.assign(spring, { x, v: 0, target: x, moved: -Infinity });
      caret.classList.toggle('is-snapping', snap);
      caret.style.transform = `translate3d(${x}px, ${row}px, 0)`;

      return;
    }

    if (spring.target === x) return;
    spring.omega = typingFrequency(now - spring.moved);
    spring.moved = now;
    spring.target = x;
    // Reverse immediately on deletion and keep enough damping to stop at the new letter.
    const gap = x - spring.x;
    spring.v = Math.sign(gap) * Math.min(Math.abs(gap) * spring.omega, Math.max(0, Math.sign(gap) * spring.v));

    // Begin moving in this measurement frame, even on the first key after a pause.
    if (!spring.frame) spring.last = now - 1000 / 60;
    else stopSpring();
    stepSpring(now);
  }

  function stepSpring(now: number) {
    const next = springStep(spring, spring.target, (now - spring.last) / 1000, spring.omega);
    const settled = springSettled(next, spring.target) || now - spring.moved >= CARET_SPRING.maxSettleMs;
    Object.assign(spring, settled ? { x: spring.target, v: 0, frame: 0 } : { ...next, frame: requestAnimationFrame(stepSpring) }, { last: now });
    caret.style.transform = `translate3d(${spring.x}px, ${caretRow}px, 0)`;
  }

  // The word the highlight is on (body[data-word-highlight]), measured only when it changes.
  function placeGlide(instant: boolean) {
    const { wordHighlight, wordHighlightSlide } = document.body.dataset;

    if (wordHighlightSlide !== 'true' || wordHighlight === 'off') return;
    const word = display.querySelector<HTMLElement>(wordHighlight === 'next' ? '.word-next' : '.word-current');

    if (word === glideWord && !instant) return;
    glideWord = word;
    wordGlide.follow(word, { instant });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame((now) => {
      frame = 0;
      measure(now);
    });
  }

  // Where the ghost sits at `index` (a letter's left edge, or past the last letter), measured
  // once per letter: in between, the frame only moves the caret along that letter's width.
  function ghostSpot(index: number): GhostSpot {
    if (ghost.spot?.index === index && ghost.spot.hidden === false && ghost.spot.target.isConnected) return ghost.spot;
    options.ensureCharacters?.(index);
    const target = characters[Math.min(index, characters.length - 1)];

    if (!target?.isConnected) return { index, hidden: true };
    const lineHeight = parseFloat(getComputedStyle(display).lineHeight) || 60;
    let { left, top } = offsetIn(target, display);
    const width = target.offsetWidth;

    if (index >= characters.length) left += width;
    const row = Math.floor((top + lineHeight * 0.25) / lineHeight) * lineHeight;
    ghost.spot = { index, target, hidden: false, left, row, width: index >= characters.length ? 0 : width };

    return ghost.spot;
  }

  // `at` is a position in characters, fractional while the ghost is between two letters.
  function placeGhost(at: number) {
    if (!characters.length) return;
    const clamped = Math.max(0, Math.min(at, characters.length));
    const index = Math.floor(clamped);
    const spot = ghostSpot(index);
    ghostCaret.classList.toggle('is-hidden', spot.hidden);

    if (spot.hidden) return;
    const left = spot.left + (clamped - index) * spot.width;
    ghostCaret.style.transform = `translate3d(${left}px, ${spot.row}px, 0)`;
  }

  // A recorded run's position at `elapsed`: still between keys, gliding into the next one.
  function replayAt(elapsed: number) {
    const points = ghost.points ?? [];

    while (ghost.cursor < points.length && indexed(points, ghost.cursor)[0] <= elapsed) ghost.cursor += 1;
    const [fromTime, from] = ghost.cursor ? indexed(points, ghost.cursor - 1) : [0, 0];
    const next = points[ghost.cursor];

    if (!next || reducedMotion.matches) return from;
    const glide = Math.min(REPLAY_GLIDE_MS, next[0] - fromTime);
    const progress = glide > 0 ? (elapsed - (next[0] - glide)) / glide : 0;

    return progress > 0 ? from + (next[1] - from) * Math.min(1, progress) : from;
  }

  let lastGap: number | null = null;

  // Compare the two actual insertion positions, never the animated pixels.
  function reportGap() {
    if (!options.replayGap || !ghost.points || !ghost.start) return;
    const gap = position - (ghost.points[ghost.cursor - 1]?.[1] ?? 0);

    if (gap === lastGap) return;
    lastGap = gap;
    options.replayGap(gap);
  }

  function ghostTick(now: number) {
    ghost.frame = 0;

    if (!ghost.armed || !ghost.start) return;
    const elapsed = now - ghost.start;
    let at;
    let done;

    if (ghost.points) {
      at = replayAt(elapsed);
      done = ghost.cursor >= ghost.points.length;
    } else {
      // The pacer moves continuously at its speed, so it glides through each letter.
      at = (elapsed / 1000) * ghost.cps;
      done = at >= characters.length;
    }

    placeGhost(at);

    if (ghost.points) reportGap();

    if (!done) ghost.frame = requestAnimationFrame(ghostTick);
  }

  function stopGhost() {
    cancelAnimationFrame(ghost.frame);
    ghost.frame = 0;
    ghost.start = 0;
  }

  return {
    reset(nextCharacters: (HTMLElement | undefined)[]) {
      characters = nextCharacters;
      position = 0;
      tapeScroll = 0;
      tapeWord = null;
      measuredPosition = 0;
      clearTimeout(idleTimer);

      // Into or out of the tape, the old scroll drops at once: easing it would slide the passage.
      if (wasTape || options.tape?.()) setScroll('', true);
      else display.style.transform = '';
      wrap.dataset.blocked = 'false';
      stopGhost();
      ghost.spot = null;
      ghost.cursor = 0;
      glideWord = null;
      display.append(wordGlide.element, ghostCaret, caret);
      ghostCaret.classList.toggle('is-hidden', !ghost.armed);

      if (ghost.armed) requestAnimationFrame(() => { if (ghost.armed) placeGhost(0); });
      setState('idle');
      snapNext = true;
      schedule();
    },

    // outcome: 'correct' | 'wrong' | 'blocked' | 'delete'. Only position and blocked affect the caret.
    update(nextPosition: number, _outcome: string | null, blocked: boolean) {
      position = nextPosition;

      if (ghost.points && !ghost.frame) reportGap();
      wrap.dataset.blocked = String(Boolean(blocked));
      setState('typing');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => setState('idle'), IDLE_AFTER_MS);
      schedule();
    },

    finish() {
      stopGhost();
      stopSpring();
      ghostCaret.classList.add('is-hidden');
      clearTimeout(idleTimer);
      setState('done');
    },

    // Ghost pacer: moves at a fixed characters-per-second from the first keystroke.
    ghost: {
      // startTime joins a run already in progress: the next frame places the caret where the
      // pace has reached, so it never jumps back to the start.
      arm(cps: number, startTime = 0) {
        ghost.armed = cps > 0;
        ghost.cps = cps;
        ghost.points = null;
        ghost.cursor = 0;
        ghost.spot = null;
        ghostCaret.removeAttribute('data-replay');

        if (!ghost.armed) {
          stopGhost();
          ghostCaret.classList.add('is-hidden');
        } else if (startTime && !reducedMotion.matches) {
          ghost.start = startTime;

          if (!ghost.frame) ghost.frame = requestAnimationFrame(ghostTick);
        } else {
          placeGhost(0);
        }
      },
      // A friend's recorded run: the ghost glides to where their caret was at each of their keys.
      replay(points: [number, number][] | null) {
        stopGhost();
        lastGap = null;
        ghost.points = points?.length ? points : null;
        ghost.armed = Boolean(ghost.points);
        ghost.cps = 0;
        ghost.cursor = 0;
        ghost.seeked = 0;
        ghost.spot = null;
        ghostCaret.toggleAttribute('data-replay', ghost.armed);
        ghostCaret.classList.toggle('is-hidden', !ghost.armed);

        if (ghost.armed) placeGhost(0);
      },
      // The recorded run where it was `elapsed` ms in, for a replay that keeps its own clock.
      seek(elapsed: number) {
        if (!ghost.points) return;
        stopGhost();

        if (elapsed < ghost.seeked) ghost.cursor = 0;
        ghost.seeked = elapsed;
        placeGhost(replayAt(elapsed));
      },
      run(startTime: number) {
        // The pacer is decoration and stays put under reduced motion. A recorded run is the race
        // itself, so under reduced motion it still steps from key to key, with no glide.
        if (!ghost.armed || (reducedMotion.matches && !ghost.points)) return;
        ghost.start = startTime;

        if (!ghost.frame) ghost.frame = requestAnimationFrame(ghostTick);
      },
      disarm() {
        ghost.armed = false;
        stopGhost();
        ghostCaret.classList.add('is-hidden');
      },
    },

    dispose() {
      stopGhost();
      stopSpring();
      cancelAnimationFrame(frame);
      clearTimeout(idleTimer);
      caret.remove();
      ghostCaret.remove();
      wordGlide.element.remove();
    },

    relayout() {
      ghost.spot = null;

      if (!characters.length) return;
      snapNext = true;
      schedule();
    },
  };
}
