export interface Readable<T> {
  getSnapshot(): T;
  subscribe(listener: () => void): () => void;
}

let batchDepth = 0;
const pendingListeners = new Set<() => void>();

export function isBatchingStores() { return batchDepth > 0; }

// Coalesces multiple store publishes during one state transition into a single React flush.
export function batchStoreUpdates<T>(run: () => T, flush?: (fn: () => void) => void): T {
  batchDepth += 1;
  let result: T;

  try {
    result = run();
  } finally {
    batchDepth -= 1;

    if (batchDepth === 0 && pendingListeners.size) {
      const listeners = [...pendingListeners];
      pendingListeners.clear();
      const notify = () => { for (const listener of listeners) listener(); };

      if (flush) flush(notify);
      else notify();
    }
  }

  return result;
}

export function createStore<T>(initial: T) {
  let snapshot = initial;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);

      return () => { listeners.delete(listener); };
    },
    publish(next: T) {
      if (Object.is(snapshot, next)) return;
      snapshot = next;

      if (batchDepth > 0) {
        for (const listener of listeners) pendingListeners.add(listener);

        return;
      }

      for (const listener of listeners) listener();
    },
  };
}
