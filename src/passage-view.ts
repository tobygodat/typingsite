import { wordIndexes, wordsAt } from './word-highlight.js';
import { MISSED } from './word-flow.js';
import type { PassageBinding } from './passage-geometry.js';
import { getPassageBinding, registerPassageBinding } from './passage-geometry.js';

const APPEND_CHUNK_WORDS = 20;
const SYNC_AHEAD_CHARS = 60;
const PREFETCH_AHEAD_CHARS = 220;
const DEFER_AFTER_PAINT_MS = 16;

interface PassageWords {
  indexes: ReturnType<typeof wordIndexes>;
  elements: HTMLSpanElement[];
  current: number;
  next: number;
  binding: PassageBinding;
}

const passageWords = new WeakMap<HTMLSpanElement[], PassageWords>();

function markWords(characters: HTMLSpanElement[], position: number) {
  const words = passageWords.get(characters);

  if (!words) return;
  const { current, next } = wordsAt(words.indexes, words.elements.length, position);

  if (current !== words.current) {
    words.elements[words.current]?.classList.remove('word-current');
    words.elements[current]?.classList.add('word-current');
    words.current = current;
    words.binding.currentWordIndex = current;
  }

  if (next !== words.next) {
    words.elements[words.next]?.classList.remove('word-next');
    words.elements[next]?.classList.add('word-next');
    words.next = next;
    words.binding.nextWordIndex = next;
  }
}

// Tape mode puts the passage on one line and changes how passed text is trimmed.
export function renderText(display: HTMLElement, text: string, { tape = () => false }: { tape?: () => boolean } = {}) {
  const words = text.split(' ');
  const indexes = wordIndexes(text);
  const elements: HTMLSpanElement[] = [];
  const characters = new Array<HTMLSpanElement>(text.length);
  const wordStartChar: number[] = [];
  const wordLimitChar: number[] = [];
  const groups: HTMLSpanElement[][] = [];
  const wordAt = (at: number) => (indexes[at] ?? 0) + (text[at] === ' ' ? 1 : 0);
  let nextCharacter = 0;
  let firstRenderedWord = 0;
  let lastTrimPosition = 0;
  let lastPosition = 0;
  let prefetchTargetWord = 0;
  let appendTimer: ReturnType<typeof setTimeout> | undefined;
  let trimTimer: ReturnType<typeof setTimeout> | undefined;
  const extraSpans = new Map<number, HTMLSpanElement[]>();

  const binding: PassageBinding = {
    display,
    text,
    characters,
    wordIndexes: indexes,
    wordElements: elements,
    wordStartChar,
    wordLimitChar,
    wordCount: words.length,
    extraSpans,
    firstRenderedWord: 0,
    mountedWordCount: 0,
    mountedCharCount: 0,
    currentWordIndex: -1,
    nextWordIndex: -1,
    spacerElement: null,
    spacerHeight: 0,
    spacerWidth: 0,
    caretAnchor: null,
    geometry: null,
  };

  registerPassageBinding(display, binding);

  const isActive = () => getPassageBinding(display) === binding;

  function cancelDeferred() {
    if (appendTimer !== undefined) {
      clearTimeout(appendTimer);
      appendTimer = undefined;
    }

    if (trimTimer !== undefined) {
      clearTimeout(trimTimer);
      trimTimer = undefined;
    }
  }

  function invalidateGeometry() {
    if (binding.geometry) binding.geometry.valid = false;
    binding.onLayoutInvalidated?.();
  }

  // Long timed tests supply thousands of words. Materialise only the next window,
  // keeping the full logical length for the pacer and for jumps in a replay.
  function appendWords(count: number) {
    const fragment = document.createDocumentFragment();
    const fromWord = groups.length;
    const end = Math.min(words.length, fromWord + count);

    while (groups.length < end) {
      const index = groups.length;
      const group = document.createElement('span');
      group.className = 'word';
      group.dataset.wordIndex = String(index);
      elements.push(group);
      const nodes = [group];
      groups.push(nodes);
      wordStartChar.push(nextCharacter);

      for (const letter of words[index] ?? '') {
        const span = document.createElement('span');
        span.className = 'char';
        span.textContent = letter;
        group.append(span);
        characters[nextCharacter++] = span;
      }

      if (index < words.length - 1) {
        const space = document.createElement('span');
        space.className = 'char';
        space.textContent = ' ';
        nodes.push(space);
        characters[nextCharacter++] = space;
      }

      wordLimitChar.push(nextCharacter);
      fragment.append(...nodes);
    }

    const anchor = binding.caretAnchor?.parentNode === display ? binding.caretAnchor : null;
    display.insertBefore(fragment, anchor);
    binding.mountedWordCount = groups.length;
    binding.mountedCharCount = nextCharacter;

    if (end > fromWord) binding.onWordsAppended?.(fromWord, end);
  }

  function schedulePrefetch() {
    if (appendTimer !== undefined || groups.length >= words.length) return;
    appendTimer = setTimeout(() => {
      appendTimer = undefined;

      if (!isActive() || groups.length >= words.length) return;

      if (prefetchTargetWord < groups.length) return;
      appendWords(APPEND_CHUNK_WORDS);

      if (prefetchTargetWord >= groups.length) schedulePrefetch();
    }, DEFER_AFTER_PAINT_MS);
  }

  function ensureForward(position: number) {
    if (groups.length >= words.length) return;
    const syncWord = wordAt(Math.min(position + SYNC_AHEAD_CHARS, characters.length - 1));

    if (syncWord >= groups.length) {
      appendWords(Math.max(APPEND_CHUNK_WORDS, syncWord - groups.length + 1));

      return;
    }

    const prefetchWord = wordAt(Math.min(position + PREFETCH_AHEAD_CHARS, characters.length - 1));

    if (prefetchWord > prefetchTargetWord) prefetchTargetWord = prefetchWord;

    if (prefetchWord >= groups.length) schedulePrefetch();
  }

  // Puts trimmed words back in place of their spacer.
  function remountTrimmed() {
    cancelDeferred();

    if (!firstRenderedWord) return;
    const fragment = document.createDocumentFragment();

    for (let index = 0; index < firstRenderedWord; index += 1) fragment.append(...groups[index] ?? []);
    binding.spacerElement?.remove();
    binding.spacerElement = null;
    binding.spacerHeight = 0;
    binding.spacerWidth = 0;
    const before = elements[firstRenderedWord] ?? (binding.caretAnchor?.parentNode === display ? binding.caretAnchor : null);
    display.insertBefore(fragment, before);
    firstRenderedWord = 0;
    binding.firstRenderedWord = 0;
    invalidateGeometry();
  }

  function applyTrim(firstKeptWord: number, height: number, width: number) {
    const firstKept = elements[firstKeptWord];

    if (!firstKept || firstKept.parentNode !== display) return;
    const startNode = binding.spacerElement?.parentNode === display ? binding.spacerElement : elements[firstRenderedWord];

    if (startNode && startNode.parentNode === display && startNode !== firstKept) {
      const range = document.createRange();
      range.setStartBefore(startNode);
      range.setEndBefore(firstKept);
      range.deleteContents();
    }

    const spacer = document.createElement('span');
    spacer.className = 'passage-spacer';

    if (width > 0) spacer.style.width = `${width}px`;
    else spacer.style.height = `${height}px`;
    display.insertBefore(spacer, firstKept);
    firstRenderedWord = firstKeptWord;
    binding.firstRenderedWord = firstKeptWord;
    binding.spacerElement = spacer;
    binding.spacerHeight = height;
    binding.spacerWidth = width;

    if (binding.geometry?.valid) binding.geometry.measuredFromWord = firstKeptWord;
    binding.onTrimmed?.(firstKeptWord, height, width);
  }

  // Tape mode: words more than two line-widths behind the caret give way to a spacer of the
  // same width, so nothing in view moves.
  function trimTape(position: number, current: HTMLSpanElement) {
    const geom = binding.geometry;
    const currentWord = indexes[Math.min(position, characters.length - 1)] ?? 0;

    if (geom?.valid && geom.tape && currentWord < geom.measuredToWord) {
      const currentLeft = text[position] === ' ' ? (geom.charLeft[position] ?? 0) : (geom.wordLeft[currentWord] ?? 0);
      const keepLeft = currentLeft - geom.displayWidth * 2;

      if (keepLeft <= 0) return;
      const limit = Math.min(groups.length, geom.measuredToWord);
      let firstKeptWord = -1;

      for (let w = firstRenderedWord; w < limit; w += 1) {
        if ((geom.wordLeft[w] ?? 0) >= keepLeft) {
          firstKeptWord = w;
          break;
        }
      }

      if (firstKeptWord <= firstRenderedWord) return;
      // The word's exact x, not the rounded offsetLeft; the shared transform cancels out.
      applyTrim(firstKeptWord, 0, geom.wordBoxLeft[firstKeptWord] ?? 0);

      return;
    }

    const keepLeft = (current.closest<HTMLElement>('.word') || current).offsetLeft - display.clientWidth * 2;

    if (keepLeft <= 0) return;
    let firstKeptWord = -1;

    for (let w = firstRenderedWord; w < groups.length; w += 1) {
      const wordEl = elements[w];

      if (wordEl && wordEl.offsetLeft >= keepLeft) {
        firstKeptWord = w;
        break;
      }
    }

    if (firstKeptWord <= firstRenderedWord) return;
    const firstKept = elements[firstKeptWord];

    if (!firstKept) return;
    applyTrim(firstKeptWord, 0, firstKept.getBoundingClientRect().left - display.getBoundingClientRect().left);
  }

  // Tape mode, backspacing: a step back can show up to a line-width behind the caret, so the
  // trimmed words come back before the spacer could show as a blank stretch.
  function nearTapeSpacer(position: number) {
    const spacer = binding.spacerElement;

    if (!spacer) return false;
    const index = Math.min(position, characters.length - 1);
    const at = characters[index];

    if (!at?.isConnected) return false;
    const geom = binding.geometry;

    if (geom?.valid && geom.tape && (indexes[index] ?? 0) < geom.measuredToWord) {
      return (geom.charLeft[index] ?? 0) - binding.spacerWidth < geom.displayWidth;
    }

    return at.offsetLeft - spacer.offsetWidth < display.clientWidth;
  }

  function runTrim(position: number) {
    if (!isActive()) return;
    const current = characters[position];

    if (!current?.isConnected) return;

    if (tape()) {
      trimTape(position, current);

      return;
    }

    const geom = binding.geometry;
    const currentWord = indexes[Math.min(position, characters.length - 1)] ?? 0;

    if (geom?.valid && !geom.tape && currentWord < geom.measuredToWord) {
      const lineHeight = geom.lineHeight;
      const currentTop = text[position] === ' ' ? (geom.charTop[position] ?? 0) : (geom.wordTop[currentWord] ?? 0);
      const keepTop = currentTop - lineHeight * 3;

      if (keepTop <= 0) return;
      const limit = Math.min(groups.length, geom.measuredToWord);
      let firstKeptWord = -1;

      for (let w = firstRenderedWord; w < limit; w += 1) {
        const top = geom.wordTop[w] ?? 0;

        if ((geom.wordLeft[w] ?? 0) <= 1 && top <= keepTop) firstKeptWord = w;
        else if (top > keepTop) break;
      }

      if (firstKeptWord <= firstRenderedWord) return;
      applyTrim(firstKeptWord, geom.wordTop[firstKeptWord] ?? 0, 0);

      return;
    }

    const lineHeight = parseFloat(getComputedStyle(display).lineHeight) || 48;
    const currentTop = (current.closest<HTMLElement>('.word') || current).offsetTop;
    const keepTop = currentTop - lineHeight * 3;

    if (keepTop <= 0) return;
    let firstKeptWord = -1;

    for (let w = firstRenderedWord; w < groups.length; w += 1) {
      const wordEl = elements[w];

      if (!wordEl) continue;
      const top = wordEl.offsetTop;

      if (wordEl.offsetLeft <= 1 && top <= keepTop) firstKeptWord = w;
      else if (top > keepTop) break;
    }

    if (firstKeptWord <= firstRenderedWord) return;
    const firstKept = elements[firstKeptWord];

    if (!firstKept) return;
    applyTrim(firstKeptWord, firstKept.offsetTop, 0);
  }

  display.replaceChildren();
  appendWords(40);
  characters[0]?.classList.add('current');
  passageWords.set(characters, { indexes, elements, current: -1, next: -1, binding });
  markWords(characters, 0);

  return {
    characters,
    // Letters typed past a word's end (fluid word flow), shown inside that word before its space.
    showExtras(extras: ReadonlyMap<number, string>) {
      if (extraSpans.size === 0 && extras.size === 0) return;
      let changed = false;

      for (const [end, spans] of extraSpans) {
        if (extras.has(end)) continue;

        for (const span of spans) span.remove();
        extraSpans.delete(end);
        changed = true;
      }

      for (const [end, letters] of extras) {
        const word = groups[wordAt(end - 1)]?.[0];

        if (!word) continue;
        const spans = extraSpans.get(end) ?? [];

        while (spans.length > letters.length) {
          spans.pop()?.remove();
          changed = true;
        }

        [...letters].forEach((letter, index) => {
          let span = spans[index];

          if (!span) {
            span = document.createElement('span');
            span.className = 'char extra';
            word.append(span);
            spans.push(span);
            changed = true;
          }

          if (span.textContent !== letter) {
            span.textContent = letter;
            changed = true;
          }
        });
        extraSpans.set(end, spans);
      }

      if (changed) invalidateGeometry();
    },
    ensureAhead(position: number) {
      const currentWord = wordAt(Math.min(position, characters.length - 1));
      const back = position < lastPosition;
      lastPosition = position;

      // A separator before the first mounted word maps to that word, but is
      // itself detached. Remount it when backspacing reaches the boundary.
      if (currentWord < firstRenderedWord || (currentWord === firstRenderedWord && !characters[position]?.isConnected)
        || (back && firstRenderedWord && tape() && nearTapeSpacer(position))) {
        remountTrimmed();
        lastTrimPosition = position;
      }

      ensureForward(position);
    },
    ensureForward,
    // Before switching between three lines and the tape: the spacer only fits the old layout.
    restore() {
      remountTrimmed();
      lastTrimPosition = 0;
    },
    trimBehind(position: number) {
      if (position - lastTrimPosition < 160) return;
      lastTrimPosition = position;

      if (trimTimer !== undefined) return;
      trimTimer = setTimeout(() => {
        trimTimer = undefined;
        runTrim(lastPosition);
      }, DEFER_AFTER_PAINT_MS);
    },
  };
}

export function updateCharacterStates(characters: HTMLSpanElement[], typed: string, target: string, start = 0) {
  const from = Math.max(0, Math.min(start, typed.length) - 1);
  const to = Math.min(characters.length, Math.max(typed.length + 2, start + 2));

  for (let index = from; index < to; index += 1) {
    let state = 'char';

    if (index < typed.length) state = typed[index] === target[index] ? 'char correct' : typed[index] === MISSED ? 'char missed' : 'char wrong';
    else if (index === typed.length) state = 'char current';

    // Only touch changed characters so settled letters keep their finished animation.
    const character = characters[index];

    if (character && character.className !== state) character.className = state;
  }

  markWords(characters, typed.length);
}

export type PassageView = ReturnType<typeof renderText>;
