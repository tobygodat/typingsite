import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createStore, isBatchingStores } from './store.js';
import { ArenaStage } from './arena-stage.js';
import type { ArenaTelemetry } from './arena-sim.js';

interface GhostArenaView {
  visible: boolean;
  seed: string;
  resetKey: number;
  revision: number;
}

const EMPTY: ArenaTelemetry = { phase: 'waiting', elapsedMs: 0, fighters: [] };

export function createGhostArena() {
  const view = createStore<GhostArenaView>({ visible: false, seed: 'ghost', resetKey: 0, revision: 0 });
  let reader: () => ArenaTelemetry = () => EMPTY;

  const publish = (next: GhostArenaView) => {
    const apply = () => view.publish(next);

    if (isBatchingStores()) apply();
    else flushSync(apply);
  };

  return {
    view,
    configure(read: () => ArenaTelemetry) { reader = read; },
    readTelemetry() { return reader(); },
    sync({ visible, seed, reset = false }: { visible: boolean; seed?: string; reset?: boolean }) {
      const current = view.getSnapshot();
      const nextSeed = seed ?? current.seed;
      const nextReset = reset ? current.resetKey + 1 : current.resetKey;

      if (current.visible === visible && current.seed === nextSeed && current.resetKey === nextReset) return;
      publish({ visible, seed: nextSeed, resetKey: nextReset, revision: current.revision + 1 });
    },
    bump() {
      const current = view.getSnapshot();

      if (!current.visible) return;
      publish({ ...current, revision: current.revision + 1 });
    },
  };
}

export type GhostArenaController = ReturnType<typeof createGhostArena>;

export function GhostArena({ controller }: { controller: GhostArenaController }) {
  const view = useSyncExternalStore(controller.view.subscribe, controller.view.getSnapshot, controller.view.getSnapshot);

  if (!view.visible) return null;

  return <ArenaStage
    seed={view.seed}
    variant="strip"
    className="arena-stage-ghost"
    readTelemetry={controller.readTelemetry}
    active={view.visible}
    revision={view.revision}
    resetKey={view.resetKey}
  />;
}
