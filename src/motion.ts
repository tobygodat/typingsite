import { at as indexed } from './domain-values.js';
import { tapeOffset } from './tape.js';
import { CARET_SPRING, springSettled, springStep, springVelocity, typingFrequency } from './caret-glide.js';
import type { PassageBinding, PassageGeometry, WordBox } from './passage-geometry.js';
import { getPassageBinding, measurePassageRange, offsetIn } from './passage-geometry.js';

export interface TypingFxOptions { replayGap?: (gap: number) => void; tape?: () => boolean; ensureCharacters?: (index: number) => void }

type GhostSpot = { index: number; hidden: true } | { index: number; hidden: false; target: HTMLElement; left: number; row: number; width: number };

interface Ghost { cps: number; points: [number, number][] | null; cursor: number; start: number; frame: number; spot: GhostSpot | null; armed: boolean; seeked: number }
// Typing-surface motion: a sliding caret, line scrolling, and an optional
// ghost caret (the pace caret, or a friend's recorded run in a ghost race) that
// glides through the letters rather than hopping from one to the next.
// Everything here is presentational; scoring never reads from it.

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const IDLE_AFTER_MS = 800;

// A recorded run glides into each key over at most this long, so it moves at the
// friend's speed while typing and still waits out their pauses.
const REPLAY_GLIDE_MS = 150;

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
  let shown: WordBox | null = null;
  let cap = 0;
  let hidden = false;
  let snapping = false;
  let snapAt = -Infinity;

  function applyBox(box: WordBox | null, instant: boolean) {
    const nextHidden = !box;

    if (nextHidden !== hidden) {
      element.classList.toggle('is-hidden', nextHidden);
      hidden = nextHidden;
    }

    if (!box) {
      shown = null;

      return;
    }

    const { left, top, width, height } = box;

    if (shown && left === shown.left && top === shown.top && width === shown.width && height === shown.height) return;
    const jump = instant || !shown || Math.abs(top - shown.top) > height / 2 || reducedMotion.matches;
    cap ||= end.offsetWidth;

    if (jump) {
      if (!snapping) {
        element.classList.add('is-snapping');
        snapping = true;
      }

      snapAt = performance.now();
    } else if (snapping) {
      // Only flush layout if a snap occurred in this same frame (e.g. preview glide animating from an offset).
      if (performance.now() - snapAt < 16) element.getBoundingClientRect();
      element.classList.remove('is-snapping');
      snapping = false;
    }

    if (height !== shown?.height) element.style.height = `${height}px`;
    element.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    fill.style.transform = `scaleX(${Math.max(0, width - 2 * cap)})`;
    end.style.transform = `translateX(${width - cap}px)`;

    shown = { left, top, width, height };
  }

  return {
    element,
    followBox(box: WordBox | null, { instant = false } = {}) {
      applyBox(box, instant);
    },
    follow(word: HTMLElement | null, { instant = false } = {}) {
      if (!word) {
        applyBox(null, instant);

        return;
      }

      const container = element.parentElement;

      if (!container) return;
      const box = word.getBoundingClientRect();
      const origin = container.getBoundingClientRect();
      applyBox({
        left: box.left - origin.left - container.clientLeft,
        top: box.top - origin.top - container.clientTop,
        width: box.width,
        height: box.height,
      }, instant);
    },
    resetCap() {
      cap = 0;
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
  let glideWordIdx = -1;

  let characters: (HTMLElement | undefined)[] = [];
  let binding: PassageBinding | null = null;
  let position = 0;
  let caretRow = 0;
  let frame = 0;
  let appendMeasureFrame = 0;
  // moved: when the target last changed, so a spring that has not settled by maxSettleMs is placed.
  const spring = { x: 0, v: 0, target: 0, frame: 0, last: -1, moved: -Infinity, omega: typingFrequency(Infinity) };
  let framePeriodMs = 1000 / 60;
  let lastSpringRaf = 0;
  let snapNext = true;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let lastActiveAt = -Infinity;
  let caretState = '';
  let blockedState: boolean | null = null;
  let caretTransform = '';
  let caretSnapping = false;
  let ghostHidden = true;
  let ghostTransform = '';
  let scrollTransform = '';
  // Tape mode (one line): the scroll, and what the caret was doing at the last measure.
  let tapeScroll = 0;
  let tapeWord: HTMLElement | null = null;
  let tapeWordIdx = -1;
  let measuredPosition = 0;
  let wasTape = false;
  let lastWrapWidth = -1;
  let lastWrapHeight = -1;

  function setState(state: string) {
    if (caretState === state) return;
    caretState = state;
    wrap.dataset.caret = state;
  }

  function setBlocked(blocked: boolean) {
    if (blockedState === blocked) return;
    blockedState = blocked;
    wrap.dataset.blocked = String(blocked);
  }

  function setCaretTransform(x: number, row: number) {
    const transform = `translate3d(${x}px, ${row}px, 0)`;

    if (caretTransform === transform) return;
    caretTransform = transform;
    caret.style.transform = transform;
  }

  function setCaretSnapping(snap: boolean) {
    if (caretSnapping === snap) return;
    caretSnapping = snap;
    caret.classList.toggle('is-snapping', snap);
  }

  function setGhostHidden(hidden: boolean) {
    if (ghostHidden === hidden) return;
    ghostHidden = hidden;
    ghostCaret.classList.toggle('is-hidden', hidden);
  }

  function clearIdleTimer() {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
  }

  function armIdleTimer(delayMs: number) {
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      const remaining = IDLE_AFTER_MS - (performance.now() - lastActiveAt);

      if (remaining > 8) armIdleTimer(remaining);
      else setState('idle');
    }, delayMs);
  }

  function invalidateGeometry() {
    if (binding?.geometry) binding.geometry.valid = false;
    ghost.spot = null;
    glideWord = null;
    glideWordIdx = -1;
  }

  function cancelAppendMeasure() {
    if (appendMeasureFrame) {
      cancelAnimationFrame(appendMeasureFrame);
      appendMeasureFrame = 0;
    }
  }

  function scheduleAppendMeasure() {
    if (appendMeasureFrame || !binding?.geometry?.valid) return;
    appendMeasureFrame = requestAnimationFrame(() => {
      appendMeasureFrame = 0;

      if (!binding || binding.characters !== characters) return;
      const geom = binding.geometry;

      if (!geom?.valid || geom.measuredToWord >= binding.mountedWordCount) return;
      measurePassageRange(binding, wrap, geom.tape, geom.measuredToWord, binding.mountedWordCount, false);
    });
  }

  function detachBinding() {
    if (!binding) return;
    binding.onWordsAppended = undefined;
    binding.onLayoutInvalidated = undefined;
    binding.onTrimmed = undefined;
    binding = null;
  }

  function attachBinding(nextCharacters: (HTMLElement | undefined)[]) {
    detachBinding();
    const candidate = getPassageBinding(display);

    if (!candidate || candidate.characters !== nextCharacters) return;
    binding = candidate;
    binding.caretAnchor = wordGlide.element;
    binding.onWordsAppended = () => scheduleAppendMeasure();
    binding.onLayoutInvalidated = () => { invalidateGeometry(); };

    binding.onTrimmed = () => {
      if (ghost.spot && !ghost.spot.hidden && !ghost.spot.target.isConnected) {
        ghost.spot = null;

        if (ghost.armed) setGhostHidden(true);
      }
    };
  }

  function ensurePositionMeasured(tape: boolean, index: number): PassageGeometry | null {
    if (!binding || binding.characters !== characters) return null;
    const geom = binding.geometry;

    if (geom?.valid && geom.tape === tape) {
      const wordIdx = index < binding.wordIndexes.length
        ? (binding.wordIndexes[index] ?? 0)
        : Math.max(0, binding.mountedWordCount - 1);

      if (wordIdx >= geom.measuredFromWord && wordIdx < geom.measuredToWord) return geom;

      if (wordIdx >= geom.measuredToWord && wordIdx < binding.mountedWordCount) {
        measurePassageRange(binding, wrap, tape, geom.measuredToWord, binding.mountedWordCount, false);

        return geom;
      }
    }

    const ok = measurePassageRange(binding, wrap, tape, binding.firstRenderedWord, binding.mountedWordCount, true);

    return ok ? binding.geometry : null;
  }

  // A re-layout or restart jumps straight to the new position; only steps use the
  // ~150 ms scroll from the stylesheet.
  function setScroll(transform: string, instant: boolean) {
    if (!instant) {
      if (scrollTransform !== transform) {
        display.style.transform = transform;
        scrollTransform = transform;
      }

      return;
    }

    display.style.transition = 'none';
    display.style.transform = transform;
    scrollTransform = transform;
    // A style flush commits the jump without a transition; it needs no layout.
    getComputedStyle(display).getPropertyValue('opacity');
    display.style.transition = '';
  }

  // One line: the caret travels right, and the tape steps by whole words near the right edge.
  function measureTapeCached(x: number, geom: PassageGeometry, realign: boolean) {
    if (!binding) return;
    const forward = position > measuredPosition;
    measuredPosition = position;
    const wordIdx = position < characters.length && binding.text[position] !== ' ' ? (binding.wordIndexes[position] ?? -1) : -1;
    const entered = wordIdx >= 0 && (realign || (forward && wordIdx !== tapeWordIdx));

    if (wordIdx >= 0) tapeWordIdx = wordIdx;
    let span = null;

    if (entered) {
      if (wordIdx >= geom.measuredToWord && wordIdx < binding.mountedWordCount) {
        measurePassageRange(binding, wrap, true, geom.measuredToWord, binding.mountedWordCount, false);
      }

      const left = geom.wordLeft[wordIdx] ?? 0;
      span = { left, right: left + (geom.wordWidth[wordIdx] ?? 0) };
    }

    tapeScroll = tapeOffset({
      offset: tapeScroll,
      caret: x,
      word: span,
      width: geom.displayWidth,
      margin: geom.lineHeight * 0.6,
      inset: geom.tapeInset,
      realign,
    });
    setScroll(tapeScroll ? `translateX(-${tapeScroll}px)` : '', realign);
  }

  function measureTapeFallback(x: number, current: HTMLElement | undefined, lineHeight: number, realign: boolean) {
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

  function stopSpring() {
    cancelAnimationFrame(spring.frame);
    spring.frame = 0;
  }

  // A move to another line, a restart or a re-layout jumps, so the caret never sweeps across lines.
  function placeCaret(x: number, row: number, snap: boolean, now: number) {
    const springing = document.body.dataset.typingMotion === 'spring' && !reducedMotion.matches;

    if (!springing || snap) {
      stopSpring();
      spring.x = x;
      spring.v = 0;
      spring.target = x;
      spring.last = -1;
      spring.moved = -Infinity;
      setCaretSnapping(snap);
      setCaretTransform(x, row);

      return;
    }

    setCaretSnapping(false);

    if (spring.target === x) return;
    spring.omega = typingFrequency(now - spring.moved);
    spring.moved = now;
    spring.target = x;
    spring.v = springVelocity(spring.x, spring.v, x, spring.omega);

    // Step strictly on VSync rAF frames so 60 Hz / 120 Hz ProMotion cadence stays even with zero clock skew.
    if (!spring.frame) {
      spring.last = -1;
      spring.frame = requestAnimationFrame(stepSpring);
    }
  }

  function stepSpring(now: number) {
    if (lastSpringRaf > 0) {
      const gap = now - lastSpringRaf;

      if (gap > 2 && gap < 40) framePeriodMs = framePeriodMs * 0.8 + gap * 0.2;
    }

    lastSpringRaf = now;
    const dtMs = spring.last < 0 ? framePeriodMs : Math.min(50, Math.max(0, now - spring.last));
    const next = springStep(spring, spring.target, dtMs / 1000, spring.omega);
    const settled = springSettled(next, spring.target) || performance.now() - spring.moved >= CARET_SPRING.maxSettleMs;

    if (settled) {
      spring.x = spring.target;
      spring.v = 0;
      spring.last = -1;
      spring.frame = 0;
    } else {
      spring.x = next.x;
      spring.v = next.v;
      spring.last = now;
      spring.frame = requestAnimationFrame(stepSpring);
    }

    setCaretTransform(spring.x, caretRow);
  }

  // The word the highlight is on (body[data-word-highlight]), measured only when it changes.
  function placeGlideCached(geom: PassageGeometry, instant: boolean) {
    if (!binding) return;
    const { wordHighlight, wordHighlightSlide } = document.body.dataset;

    if (wordHighlightSlide !== 'true' || wordHighlight === 'off') return;
    const wordIdx = wordHighlight === 'next' ? binding.nextWordIndex : binding.currentWordIndex;

    if (wordIdx === glideWordIdx && !instant) return;
    glideWordIdx = wordIdx;

    if (wordIdx < 0) {
      wordGlide.followBox(null, { instant });

      return;
    }

    if (wordIdx >= geom.measuredToWord && wordIdx < binding.mountedWordCount) {
      measurePassageRange(binding, wrap, geom.tape, geom.measuredToWord, binding.mountedWordCount, false);
    }

    wordGlide.followBox({
      left: geom.wordBoxLeft[wordIdx] ?? 0,
      top: geom.wordBoxTop[wordIdx] ?? 0,
      width: geom.wordBoxWidth[wordIdx] ?? 0,
      height: geom.wordBoxHeight[wordIdx] ?? 0,
    }, { instant });
  }

  function placeGlideFallback(instant: boolean) {
    const { wordHighlight, wordHighlightSlide } = document.body.dataset;

    if (wordHighlightSlide !== 'true' || wordHighlight === 'off') return;
    const word = display.querySelector<HTMLElement>(wordHighlight === 'next' ? '.word-next' : '.word-current');

    if (word === glideWord && !instant) return;
    glideWord = word;
    wordGlide.follow(word, { instant });
  }

  function applyFallback(now: number) {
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

    const row = Math.floor((top + lineHeight * 0.25) / lineHeight) * lineHeight;
    const tape = Boolean(options.tape?.());
    const switched = tape !== wasTape;

    if (switched) {
      wasTape = tape;
      tapeScroll = 0;
      tapeWord = null;
      tapeWordIdx = -1;
    }

    if (tape) measureTapeFallback(x, current, lineHeight, snapNext || switched);
    else {
      const spacer = display.querySelector<HTMLElement>('.passage-spacer');
      const spacerHeight = spacer?.offsetHeight || 0;
      const logicalTop = top - spacerHeight;
      const line = Math.floor((logicalTop + lineHeight * 0.25) / lineHeight);
      const scrollY = spacerHeight + Math.max(0, line - 1) * lineHeight;
      setScroll(scrollY ? `translateY(-${scrollY}px)` : '', switched);
    }

    placeGlideFallback(snapNext);
    const rowChanged = row !== caretRow;
    caretRow = row;
    placeCaret(x, row, snapNext || rowChanged, now);
    snapNext = false;
  }

  function applyPosition(now: number): boolean {
    if (!binding || binding.characters !== characters) {
      applyFallback(now);

      return true;
    }

    const tape = Boolean(options.tape?.());
    const switched = tape !== wasTape;

    if (switched) {
      // Switching layouts starts the tape from the beginning of the line; realign places it.
      wasTape = tape;
      tapeScroll = 0;
      tapeWord = null;
      tapeWordIdx = -1;
      invalidateGeometry();
    }

    const geom = ensurePositionMeasured(tape, position);

    if (!geom) return false;

    let x = 0;
    let top = 0;
    let row = 0;
    const extra = geom.extraPos?.get(position);

    if (extra) {
      x = extra.left + extra.width;
      top = extra.top;
      row = extra.row;
    } else if (position < characters.length) {
      x = geom.charLeft[position] ?? 0;
      top = geom.charTop[position] ?? 0;
      row = geom.charRow[position] ?? 0;
    } else if (characters.length > 0) {
      const last = characters.length - 1;
      x = (geom.charLeft[last] ?? 0) + (geom.charWidth[last] ?? 0);
      top = geom.charTop[last] ?? 0;
      row = geom.charRow[last] ?? 0;
    }

    if (tape) measureTapeCached(x, geom, snapNext || switched);
    else {
      const spacerHeight = binding.spacerHeight;
      const logicalTop = top - spacerHeight;
      const line = Math.floor((logicalTop + geom.lineHeight * 0.25) / geom.lineHeight);
      const scrollY = spacerHeight + Math.max(0, line - 1) * geom.lineHeight;
      // Leaving the tape lands the three lines on the caret's line at once; after that they scroll.
      setScroll(scrollY ? `translateY(-${scrollY}px)` : '', switched);
    }

    placeGlideCached(geom, snapNext);
    const rowChanged = row !== caretRow;
    caretRow = row;
    placeCaret(x, row, snapNext || rowChanged, now);
    snapNext = false;

    return true;
  }

  function measure(now: number) {
    const placed = applyPosition(now);

    if (placed && ghost.armed && !ghost.start) placeGhost(0);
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
    const clampedIndex = Math.min(index, characters.length - 1);
    const target = characters[clampedIndex];

    if (!target?.isConnected) return { index, hidden: true };

    const tape = Boolean(options.tape?.());
    const geom = ensurePositionMeasured(tape, clampedIndex);

    if (geom) {
      let left = geom.charLeft[clampedIndex] ?? 0;
      const row = geom.charRow[clampedIndex] ?? 0;
      const width = geom.charWidth[clampedIndex] ?? 0;

      if (index >= characters.length) left += width;
      ghost.spot = { index, target, hidden: false, left, row, width: index >= characters.length ? 0 : width };

      return ghost.spot;
    }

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
    setGhostHidden(spot.hidden);

    if (spot.hidden) return;
    const left = spot.left + (clamped - index) * spot.width;
    const transform = `translate3d(${left}px, ${spot.row}px, 0)`;

    if (ghostTransform !== transform) {
      ghostTransform = transform;
      ghostCaret.style.transform = transform;
    }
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

  // Catch any wrap resize (sidebar toggle, hidden->visible screen switch, font-size, tape toggle, viewport).
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
    const entry = entries.at(-1);

    if (!entry) return;
    const width = Math.round(entry.contentRect.width * 100);
    const height = Math.round(entry.contentRect.height * 100);

    if (width === lastWrapWidth && height === lastWrapHeight) return;
    lastWrapWidth = width;
    lastWrapHeight = height;

    if (!width) {
      invalidateGeometry();

      return;
    }

    if (!characters.length) return;
    invalidateGeometry();
    wordGlide.resetCap();
    snapNext = true;
    schedule();
  }) : null;

  resizeObserver?.observe(wrap);

  return {
    reset(nextCharacters: (HTMLElement | undefined)[]) {
      characters = nextCharacters;
      position = 0;
      tapeScroll = 0;
      tapeWord = null;
      tapeWordIdx = -1;
      measuredPosition = 0;
      clearIdleTimer();
      cancelAppendMeasure();
      stopSpring();

      // Into or out of the tape, the old scroll drops at once: easing it would slide the passage.
      if (scrollTransform !== '' || wasTape || options.tape?.()) setScroll('', true);

      setBlocked(false);
      stopGhost();
      ghost.spot = null;
      ghost.cursor = 0;
      glideWord = null;
      glideWordIdx = -1;
      display.append(wordGlide.element, ghostCaret, caret);
      attachBinding(nextCharacters);
      setGhostHidden(!ghost.armed);
      setState('idle');
      snapNext = true;
      schedule();
    },

    // outcome: 'correct' | 'wrong' | 'blocked' | 'delete'. Only position and blocked affect the caret.
    update(nextPosition: number, _outcome: string | null, blocked: boolean) {
      position = nextPosition;

      if (ghost.points && !ghost.frame) reportGap();
      setBlocked(Boolean(blocked));
      const now = performance.now();
      lastActiveAt = now;
      setState('typing');

      if (idleTimer === undefined) armIdleTimer(IDLE_AFTER_MS);
      const hadPendingFrame = frame !== 0;

      if (hadPendingFrame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }

      const placed = applyPosition(now);

      if (!placed) {
        snapNext = true;
        schedule();
      } else if (hadPendingFrame && ghost.armed && !ghost.start) {
        placeGhost(0);
      }
    },

    finish() {
      stopGhost();
      stopSpring();
      setGhostHidden(true);
      clearIdleTimer();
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
          setGhostHidden(true);
        } else if (startTime && !reducedMotion.matches) {
          ghost.start = startTime;

          if (!ghost.frame) ghost.frame = requestAnimationFrame(ghostTick);
        } else if (!frame || binding?.geometry?.valid) {
          placeGhost(0);
        } else {
          setGhostHidden(false);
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
        setGhostHidden(!ghost.armed);

        if (ghost.armed && (!frame || binding?.geometry?.valid)) placeGhost(0);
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
        setGhostHidden(true);
      },
    },

    dispose() {
      resizeObserver?.disconnect();
      detachBinding();
      stopGhost();
      stopSpring();
      cancelAnimationFrame(frame);
      cancelAppendMeasure();
      clearIdleTimer();
      caret.remove();
      ghostCaret.remove();
      wordGlide.element.remove();
    },

    relayout() {
      invalidateGeometry();
      wordGlide.resetCap();

      if (!characters.length) return;
      snapNext = true;
      schedule();
    },
  };
}
