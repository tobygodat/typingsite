// Shared layout geometry cache between passage-view.ts (which owns the passage DOM)
// and motion.ts (which places the caret, line/tape scroll, word glide and ghost caret).
// Presentational only; scoring never reads from it.

export interface WordBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ExtraPoint {
  left: number;
  top: number;
  row: number;
  width: number;
}

export interface PassageGeometry {
  valid: boolean;
  tape: boolean;
  lineHeight: number;
  displayWidth: number;
  tapeInset: number;
  measuredFromWord: number;
  measuredToWord: number;
  charLeft: Float64Array;
  charTop: Float32Array;
  charRow: Float32Array;
  charWidth: Float32Array;
  wordLeft: Float64Array;
  wordTop: Float32Array;
  wordWidth: Float32Array;
  wordBoxLeft: Float64Array;
  wordBoxTop: Float32Array;
  wordBoxWidth: Float32Array;
  wordBoxHeight: Float32Array;
  extraPos: Map<number, ExtraPoint> | null;
}

export interface PassageBinding {
  readonly display: HTMLElement;
  readonly text: string;
  readonly characters: HTMLSpanElement[];
  readonly wordIndexes: number[];
  readonly wordElements: HTMLSpanElement[];
  readonly wordStartChar: number[];
  readonly wordLimitChar: number[];
  readonly wordCount: number;
  readonly extraSpans: Map<number, HTMLSpanElement[]>;
  firstRenderedWord: number;
  mountedWordCount: number;
  mountedCharCount: number;
  currentWordIndex: number;
  nextWordIndex: number;
  spacerElement: HTMLSpanElement | null;
  spacerHeight: number;
  spacerWidth: number;
  caretAnchor: HTMLElement | null;
  geometry: PassageGeometry | null;
  onWordsAppended?: (fromWord: number, toWord: number) => void;
  onLayoutInvalidated?: () => void;
  onTrimmed?: (firstRenderedWord: number, spacerHeight: number, spacerWidth: number) => void;
}

const bindings = new WeakMap<HTMLElement, PassageBinding>();

export function registerPassageBinding(display: HTMLElement, binding: PassageBinding) {
  bindings.set(display, binding);
}

export function getPassageBinding(display: HTMLElement): PassageBinding | undefined {
  return bindings.get(display);
}

// Offsets relative to the display, fast-pathing direct offsetParent children.
export function offsetIn(element: HTMLElement, display: HTMLElement) {
  if (element.offsetParent === display) return { left: element.offsetLeft, top: element.offsetTop };
  let left = 0;
  let top = 0;

  for (let node: HTMLElement | null = element; node && node !== display; node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }

  return { left, top };
}

function allocateGeometry(charCount: number, wordCount: number, tape: boolean): PassageGeometry {
  return {
    valid: false,
    tape,
    lineHeight: 48,
    displayWidth: 0,
    tapeInset: 0,
    measuredFromWord: 0,
    measuredToWord: 0,
    charLeft: new Float64Array(charCount),
    charTop: new Float32Array(charCount),
    charRow: new Float32Array(charCount),
    charWidth: new Float32Array(charCount),
    wordLeft: new Float64Array(wordCount),
    wordTop: new Float32Array(wordCount),
    wordWidth: new Float32Array(wordCount),
    wordBoxLeft: new Float64Array(wordCount),
    wordBoxTop: new Float32Array(wordCount),
    wordBoxWidth: new Float32Array(wordCount),
    wordBoxHeight: new Float32Array(wordCount),
    extraPos: null,
  };
}

// Batch-measures words [fromWord .. toWord) in one read pass so per-keystroke updates
// never read computed styles, offsets, or bounding rects from the DOM.
export function measurePassageRange(
  binding: PassageBinding,
  wrap: HTMLElement,
  tape: boolean,
  fromWord: number,
  toWord: number,
  resetHeader: boolean,
): boolean {
  const { display, characters, wordElements, wordStartChar, wordLimitChar, extraSpans } = binding;
  let geom = binding.geometry;

  if (!geom || geom.charLeft.length !== characters.length || geom.wordLeft.length !== binding.wordCount) {
    geom = allocateGeometry(characters.length, binding.wordCount, tape);
    binding.geometry = geom;
  }

  if (resetHeader) {
    const displayWidth = display.clientWidth;

    if (!displayWidth) {
      geom.valid = false;

      return false;
    }

    geom.displayWidth = displayWidth;
    geom.lineHeight = parseFloat(getComputedStyle(display).lineHeight) || 48;
    geom.tapeInset = tape ? (parseFloat(getComputedStyle(wrap).getPropertyValue('--tape-inset')) || 0) : 0;
    geom.tape = tape;
    geom.measuredFromWord = fromWord;
    geom.measuredToWord = fromWord;
    geom.extraPos = null;
  }

  const lineHeight = geom.lineHeight;
  const origin = display.getBoundingClientRect();
  const originLeft = origin.left + display.clientLeft;
  const originTop = origin.top + display.clientTop;

  const {
    charLeft, charTop, charRow, charWidth,
    wordLeft, wordTop, wordWidth,
    wordBoxLeft, wordBoxTop, wordBoxWidth, wordBoxHeight,
  } = geom;

  const endWord = Math.min(toWord, binding.mountedWordCount);

  for (let w = fromWord; w < endWord; w += 1) {
    const wordEl = wordElements[w];

    if (!wordEl || !wordEl.isConnected) continue;

    if (wordEl.offsetParent === display) {
      wordLeft[w] = wordEl.offsetLeft;
      wordTop[w] = wordEl.offsetTop;
    } else {
      const off = offsetIn(wordEl, display);
      wordLeft[w] = off.left;
      wordTop[w] = off.top;
    }

    wordWidth[w] = wordEl.offsetWidth;
    const box = wordEl.getBoundingClientRect();
    wordBoxLeft[w] = box.left - originLeft;
    wordBoxTop[w] = box.top - originTop;
    wordBoxWidth[w] = box.width;
    wordBoxHeight[w] = box.height;

    const start = wordStartChar[w] ?? 0;
    const limit = wordLimitChar[w] ?? start;

    for (let i = start; i < limit; i += 1) {
      const ch = characters[i];

      if (!ch) continue;
      let left: number;
      let top: number;

      if (ch.offsetParent === display) {
        left = ch.offsetLeft;
        top = ch.offsetTop;
      } else {
        const off = offsetIn(ch, display);
        left = off.left;
        top = off.top;
      }

      charLeft[i] = left;
      charTop[i] = top;
      charRow[i] = Math.floor((top + lineHeight * 0.25) / lineHeight) * lineHeight;
      charWidth[i] = ch.offsetWidth;
    }
  }

  if (extraSpans.size > 0) {
    const extraPos = geom.extraPos ?? new Map<number, ExtraPoint>();
    extraPos.clear();

    for (const [end, spans] of extraSpans) {
      const tail = spans.at(-1);

      if (!tail?.isConnected) continue;
      const off = offsetIn(tail, display);
      extraPos.set(end, {
        left: off.left,
        top: off.top,
        row: Math.floor((off.top + lineHeight * 0.25) / lineHeight) * lineHeight,
        width: tail.offsetWidth,
      });
    }

    geom.extraPos = extraPos;
  } else {
    geom.extraPos = null;
  }

  if (endWord > geom.measuredToWord) geom.measuredToWord = endWord;

  if (resetHeader) geom.valid = true;

  return true;
}
