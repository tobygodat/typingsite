import { useEffect, useRef } from 'react';
import { ARENA_REPLAY_HEIGHT, ARENA_STRIP_HEIGHT, ARENA_WIDTH, WEAPONS, createArenaSim, factionForSlot } from './arena-sim.js';
import type { ArenaSim, ArenaState, ArenaTelemetry } from './arena-sim.js';
import { drawFighterPortrait, renderArena } from './arena-render.js';

export interface ArenaStageProps {
  seed: string;
  variant?: 'strip' | 'replay';
  readTelemetry: () => ArenaTelemetry;
  active?: boolean;
  paused?: boolean;
  speed?: number;
  revision?: number;
  resetKey?: number;
  className?: string;
}

interface PlateNodes {
  root: HTMLDivElement;
  portrait: HTMLCanvasElement;
  name: HTMLSpanElement;
  meta: HTMLSpanElement;
  bar: HTMLSpanElement;
  slot: number;
  flipped: boolean;
}

function createPlateNodes(slot: number, flipped: boolean): PlateNodes {
  const root = document.createElement('div');
  root.className = 'arena-plate';

  const portrait = document.createElement('canvas');
  portrait.className = 'arena-portrait';
  portrait.width = 22;
  portrait.height = 22;

  const copy = document.createElement('div');
  copy.className = 'arena-plate-copy';

  const top = document.createElement('div');
  top.className = 'arena-plate-top';

  const name = document.createElement('span');
  name.className = 'arena-plate-name';

  const meta = document.createElement('span');
  meta.className = 'arena-plate-meta num';

  const track = document.createElement('div');
  track.className = 'arena-plate-track';

  const bar = document.createElement('span');
  track.append(bar);

  top.append(name, meta);
  copy.append(top, track);
  root.append(portrait, copy);

  const pCtx = portrait.getContext('2d');

  if (pCtx) {
    const faction = factionForSlot(slot);
    root.style.setProperty('--arena-seat', faction.primary);
    drawFighterPortrait(pCtx, faction.slot, flipped);
  }

  return { root, portrait, name, meta, bar, slot, flipped };
}

function syncHudDom(
  hudEl: HTMLDivElement,
  statusEl: HTMLSpanElement,
  venueEl: HTMLSpanElement,
  plates: Map<number, PlateNodes>,
  state: ArenaState,
) {
  const fighters = state.fighters;
  const count = fighters.length;
  hudEl.dataset.seats = String(Math.max(2, count));

  const wantedSlots = new Set<number>();

  for (let idx = 0; idx < fighters.length; idx += 1) {
    const f = fighters[idx]!;
    wantedSlots.add(f.slot);
    const flipped = count === 2 ? idx === 1 : idx === count - 1;
    let node = plates.get(f.slot);

    if (!node || node.flipped !== flipped) {
      node = createPlateNodes(f.slot, flipped);
      plates.set(f.slot, node);
    }

    if (hudEl.children[idx] !== node.root) {
      hudEl.append(node.root);
    }

    const isLeader = state.leaderSlot === f.slot && (state.dominance > 0.16 || state.finisherTriggered);
    node.root.toggleAttribute('data-lead', isLeader);
    node.root.toggleAttribute('data-offline', !f.connected || f.left);
    node.name.textContent = f.name;
    const weapon = WEAPONS[f.weaponTier]?.label ?? 'Twig';

    const metaText = !f.connected
      ? 'waiting'
      : f.left
        ? 'left'
        : f.finished
          ? `${Math.round(f.wpm)} wpm · done`
          : `${Math.round(f.wpm)} wpm · ${weapon}`;

    if (node.meta.textContent !== metaText) node.meta.textContent = metaText;
    node.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, f.progress / 100))})`;
  }

  for (const [slot, node] of plates) {
    if (!wantedSlots.has(slot)) {
      node.root.remove();
      plates.delete(slot);
    }
  }

  if (statusEl.textContent !== state.statusText) statusEl.textContent = state.statusText;

  if (venueEl.textContent !== state.layout.venueName) venueEl.textContent = state.layout.venueName;
}

export function ArenaStage({
  seed,
  variant = 'strip',
  readTelemetry,
  active = true,
  paused = false,
  speed = 1,
  revision = 0,
  resetKey = 0,
  className = '',
}: ArenaStageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const venueRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const platesRef = useRef<Map<number, PlateNodes>>(new Map());
  const readRef = useRef(readTelemetry);
  readRef.current = readTelemetry;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const simRef = useRef<ArenaSim | null>(null);
  const height = variant === 'replay' ? ARENA_REPLAY_HEIGHT : ARENA_STRIP_HEIGHT;

  useEffect(() => {
    simRef.current = createArenaSim(seed, height);
  }, [seed, height, resetKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const hud = hudRef.current;
    const status = statusRef.current;
    const venue = venueRef.current;

    if (!canvas || !wrap || !hud || !status || !venue || !active) return;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;

    if (!simRef.current) simRef.current = createArenaSim(seed, height);
    const sim = simRef.current;
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    let reduced = Boolean(media?.matches);
    let frame = 0;
    let timer = 0;
    let lastNow = performance.now();
    let lastHudNow = 0;
    let lastLeader = '';

    const applyLeaderAccent = () => {
      const slot = sim.state.dominance > 0.16 ? sim.state.leaderSlot : null;
      const next = slot ? factionForSlot(slot).primary : '';

      if (next === lastLeader) return;
      lastLeader = next;

      if (next) wrap.style.setProperty('--arena-leader', next);
      else wrap.style.removeProperty('--arena-leader');
    };

    const syncHud = (force = false) => {
      const now = performance.now();

      if (!force && now - lastHudNow < 95) return;
      lastHudNow = now;
      syncHudDom(hud, status, venue, platesRef.current, sim.state);
    };

    const drawReduced = () => {
      const telemetry = readRef.current();
      sim.snapshotStatic(telemetry);
      renderArena(ctx, sim.state, { reducedMotion: true });
      applyLeaderAccent();
      syncHud(true);
    };

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      const telemetry = readRef.current();

      if (!pausedRef.current) {
        sim.step(telemetry, dt * speedRef.current);
      }

      renderArena(ctx, sim.state, { reducedMotion: false });
      applyLeaderAccent();
      syncHud(false);

      if (!reduced) frame = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      frame = 0;
      timer = 0;

      if (reduced) {
        drawReduced();
        timer = window.setInterval(drawReduced, 450);
      } else {
        lastNow = performance.now();
        sim.step(readRef.current(), 0.016);
        renderArena(ctx, sim.state, { reducedMotion: false });
        applyLeaderAccent();
        syncHud(true);
        frame = requestAnimationFrame(tick);
      }
    };

    const onMotionChange = () => {
      reduced = Boolean(media?.matches);
      startLoop();
    };

    media?.addEventListener('change', onMotionChange);
    startLoop();

    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      media?.removeEventListener('change', onMotionChange);
      wrap.style.removeProperty('--arena-leader');
    };
  }, [seed, height, active, resetKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const hud = hudRef.current;
    const status = statusRef.current;
    const venue = venueRef.current;
    const sim = simRef.current;

    if (!canvas || !hud || !status || !venue || !sim || !active) return;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      sim.snapshotStatic(readRef.current());
      renderArena(ctx, sim.state, { reducedMotion: true });
      syncHudDom(hud, status, venue, platesRef.current, sim.state);
    } else if (paused) {
      renderArena(ctx, sim.state, { reducedMotion: false });
      syncHudDom(hud, status, venue, platesRef.current, sim.state);
    }
  }, [revision, paused, active]);

  return (
    <div
      ref={wrapRef}
      className={`arena-stage arena-stage-${variant}${className ? ` ${className}` : ''}`}
      data-arena-variant={variant}
      aria-hidden="true"
    >
      <div ref={hudRef} className="arena-hud" />
      <div className="arena-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="arena-canvas"
          width={ARENA_WIDTH}
          height={height}
        />
      </div>
      <div className="arena-footer">
        <span ref={statusRef} className="arena-status num" />
        <span ref={venueRef} className="arena-venue num" />
      </div>
    </div>
  );
}
