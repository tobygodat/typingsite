import type { createApplicationLifetime } from './application-lifetime.js';

const px = (value: number) => `${value}px`;

interface Box { x: number; y: number; width: number; height: number }

interface InkLabelPlan {
  hidden: boolean;
  text: string;
  sig: string;
  left: string;
  top: string;
  width: string;
  height: string;
  padding: string;
  columnGap: string;
  justifyContent: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  fontStyle: string;
  letterSpacing: string;
  lineHeight: string;
}

interface GroupPlan {
  container: HTMLElement;
  mark: HTMLElement;
  isInk: boolean;
  visible: boolean;
  labels?: InkLabelPlan[];
  clip?: { t: string; r: string; b: string; l: string } | null;
  pill?: { x: string; y: string; w: string; h: string } | null;
}

// A node's box inside the group, to the fraction of a pixel: whole-pixel offsets leave the ink up to a pixel off
// a label set in sub-pixel type. A pressed choice is scaled about its centre, so its centre holds and its layout
// size stands in for the scaled one.
function boxIn(group: DOMRect, clientLeft: number, clientTop: number, node: HTMLElement): Box {
  const box = node.getBoundingClientRect();
  const still = getComputedStyle(node).transform === 'none';
  const width = still ? box.width : node.offsetWidth;
  const height = still ? box.height : node.offsetHeight;

  return {
    x: box.left + (box.width - width) / 2 - group.left - clientLeft,
    y: box.top + (box.height - height) / 2 - group.top - clientTop,
    width, height,
  };
}

function setVar(node: HTMLElement, name: string, value: string) {
  if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
}

// The ink layer is a native host: one copy of each choice's label, set where the label sits and in its type, so
// the clipped window shows the chosen label in ink exactly over the one it hides. All geometry reads happen
// before any style writes so updating a row never forces per-button layout passes.
function measureInk(container: HTMLElement, ink: HTMLElement, target: HTMLElement | null) {
  const items = [...container.querySelectorAll<HTMLElement>(':scope > button')];
  const group = container.getBoundingClientRect();
  const { clientLeft, clientTop } = container;

  const labels: InkLabelPlan[] = items.map((label) => {
    if (!label.offsetWidth) {
      return {
        hidden: true, text: '', sig: 'H',
        left: '', top: '', width: '', height: '', padding: '', columnGap: '', justifyContent: '',
        fontFamily: '', fontSize: '', fontWeight: '', fontStyle: '', letterSpacing: '', lineHeight: '',
      };
    }

    const style = getComputedStyle(label);
    const { x, y, width, height } = boxIn(group, clientLeft, clientTop, label);
    const text = label.textContent ?? '';
    const left = px(x);
    const top = px(y);
    const w = px(width);
    const h = px(height);
    const padding = style.padding;
    const columnGap = style.columnGap;
    const justifyContent = style.display.includes('flex') ? style.justifyContent : 'center';
    const fontFamily = style.fontFamily;
    const fontSize = style.fontSize;
    const fontWeight = style.fontWeight;
    const fontStyle = style.fontStyle;
    const letterSpacing = style.letterSpacing;
    const lineHeight = style.lineHeight;
    const sig = `${text}\0${left}|${top}|${w}|${h}|${padding}|${columnGap}|${justifyContent}|${fontFamily}|${fontSize}|${fontWeight}|${fontStyle}|${letterSpacing}|${lineHeight}`;

    return {
      hidden: false, text, sig, left, top, width: w, height: h,
      padding, columnGap, justifyContent, fontFamily, fontSize, fontWeight, fontStyle, letterSpacing, lineHeight,
    };
  });

  if (!target) return { labels, clip: null };
  const layer = boxIn(group, clientLeft, clientTop, ink);
  const chosen = boxIn(group, clientLeft, clientTop, target);

  return {
    labels,
    clip: {
      t: px(chosen.y - layer.y),
      r: px(layer.x + layer.width - chosen.x - chosen.width),
      b: px(layer.y + layer.height - chosen.y - chosen.height),
      l: px(chosen.x - layer.x),
    },
  };
}

function measurePill(target: HTMLElement | null) {
  if (!target) return null;

  return {
    x: px(target.offsetLeft),
    y: px(target.offsetTop),
    w: px(target.offsetWidth),
    h: px(target.offsetHeight),
  };
}

/* The list runs across or down, so its pill moves on both axes, by transform alone. */
export function createControlGlides(lifetime: ReturnType<typeof createApplicationLifetime>) {
  // A group re-measures when a choice, or the group, changes size, or when the app's type changes or a font
  // finishes loading without either: a label set in new type can move without its button changing size.
  const owners = new WeakMap<Element, HTMLElement>();
  const sizes = new WeakMap<Element, string>();
  const labelSigs = new WeakMap<HTMLElement, string>();
  const stale = new Set<HTMLElement>();
  let frame = 0;
  let resizes: ResizeObserver | null = null;

  function remeasure(container: HTMLElement) {
    stale.add(container);

    if (frame) return;
    frame = lifetime.frame(() => {
      frame = 0;
      const groups = [...stale].filter((group) => group.isConnected);
      stale.clear();
      const plans = groups.map((group) => measureGroup(group));

      for (const plan of plans) applyGroup(plan, true);
    });
  }

  const remeasureAll = () => document.querySelectorAll<HTMLElement>('.glide').forEach(remeasure);

  function watch(container: HTMLElement) {
    if (!resizes) {
      resizes = new ResizeObserver((entries) => {
        for (const { target, borderBoxSize, contentRect } of entries) {
          const box = borderBoxSize?.[0];
          const size = box ? `${box.inlineSize}x${box.blockSize}` : `${contentRect.width}x${contentRect.height}`;
          const before = sizes.get(target);
          sizes.set(target, size);
          const group = owners.get(target);

          // The first report only records the size the group was just measured at.
          if (before !== undefined && before !== size && group) remeasure(group);
        }
      });
      lifetime.signal.addEventListener('abort', () => resizes?.disconnect(), { once: true });
      lifetime.observeMutation(remeasureAll, document.documentElement, { attributeFilter: ['data-app-font', 'data-typing-font'] });
      document.fonts?.addEventListener('loadingdone', remeasureAll, { signal: lifetime.signal });
    }

    for (const node of [container, ...container.querySelectorAll<HTMLElement>(':scope > button')]) {
      if (owners.has(node)) continue;
      owners.set(node, container);
      resizes.observe(node);
    }
  }

  function measureGroup(container: HTMLElement): GroupPlan {
    watch(container);
    const pill = container.querySelector<HTMLElement>(':scope > .glide-pill');
    const ink = container.querySelector<HTMLElement>(':scope > .glide-ink');
    const mark = ink ?? pill;

    if (!mark) throw new Error('A React control group has no glide host');

    if (!container.offsetWidth) return { container, mark, isInk: Boolean(ink), visible: false };

    const chosen = container.querySelector<HTMLElement>(container.dataset.glide === 'current' ? ':scope > [aria-current="page"]' : ':scope > [aria-pressed="true"]');
    const target = chosen?.offsetWidth ? chosen : null;

    if (ink) {
      const { labels, clip } = measureInk(container, ink, target);

      return { container, mark: ink, isInk: true, visible: true, labels, clip };
    }

    return { container, mark, isInk: false, visible: true, pill: measurePill(target) };
  }

  function applyGroup(plan: GroupPlan, instant: boolean) {
    const { container, mark, isInk, visible } = plan;

    if (!visible) {
      setVar(mark, isInk ? '--ink-o' : '--pill-o', '0');

      return;
    }

    if (instant) container.classList.add('no-anim');

    if (isInk && plan.labels) {
      while (mark.children.length > plan.labels.length) mark.lastElementChild?.remove();

      while (mark.children.length < plan.labels.length) mark.append(document.createElement('span'));

      plan.labels.forEach((item, index) => {
        const copy = mark.children[index];

        if (!(copy instanceof HTMLElement)) return;

        if (labelSigs.get(copy) === item.sig) return;
        labelSigs.set(copy, item.sig);

        if (copy.className !== 'glide-ink-label') copy.className = 'glide-ink-label';
        copy.hidden = item.hidden;

        if (item.hidden) return;
        copy.textContent = item.text;
        Object.assign(copy.style, {
          left: item.left, top: item.top, width: item.width, height: item.height,
          padding: item.padding, columnGap: item.columnGap, justifyContent: item.justifyContent,
          fontFamily: item.fontFamily, fontSize: item.fontSize, fontWeight: item.fontWeight,
          fontStyle: item.fontStyle, letterSpacing: item.letterSpacing, lineHeight: item.lineHeight,
        });
      });

      if (plan.clip) {
        setVar(mark, '--ink-t', plan.clip.t);
        setVar(mark, '--ink-r', plan.clip.r);
        setVar(mark, '--ink-b', plan.clip.b);
        setVar(mark, '--ink-l', plan.clip.l);
      }

      setVar(mark, '--ink-o', plan.clip ? '1' : '0');
    } else if (!isInk) {
      if (plan.pill) {
        setVar(mark, '--pill-x', plan.pill.x);
        setVar(mark, '--pill-y', plan.pill.y);
        setVar(mark, '--pill-w', plan.pill.w);
        setVar(mark, '--pill-h', plan.pill.h);
      }

      setVar(mark, '--pill-o', plan.pill ? '1' : '0');
    }

    if (instant) lifetime.frame(() => lifetime.frame(() => container.classList.remove('no-anim')));
  }

  function update(container: HTMLElement, { instant = false } = {}) {
    applyGroup(measureGroup(container), instant);
  }

  function all(options?: { instant?: boolean }) {
    const instant = options?.instant ?? false;
    const plans = [...document.querySelectorAll<HTMLElement>('.glide')].map((container) => measureGroup(container));

    for (const plan of plans) applyGroup(plan, instant);
  }

  return { update, all };
}
