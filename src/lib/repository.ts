import type { DemoData } from './models';
import { withPeople } from './people';
import { makeSeed, migrateProjectExamples, type DemoScenario } from './seed';
import { validateDemoData } from './validation';

export type DemoChange = (draft: DemoData) => DemoData | void;

/** Replace the adapter here when the demo transitions to a server API. */
export interface DemoRepository {
  getSnapshot(): DemoData;
  getServerSnapshot(): DemoData;
  subscribe(listener: () => void): () => void;
  update(change: DemoChange): DemoData;
  reset(scenario?: DemoScenario): DemoData;
}

const storageKey = 'siteflow-phase-1:workspace:v1';

export function createBrowserRepository(): DemoRepository {
  const initial = makeSeed();
  let current = initial;
  let loaded = false;
  let persistenceAvailable = true;
  const listeners = new Set<() => void>();

  function persist(data: DemoData) {
    if (typeof window === 'undefined' || !persistenceAvailable) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // Keep the demonstration usable within this tab if storage is disabled.
      persistenceAvailable = false;
    }
  }

  function loadStoredValue(): DemoData | undefined {
    if (typeof window === 'undefined' || !persistenceAvailable) return undefined;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return undefined;
      const previous = JSON.parse(raw) as DemoData;
      const migrated = migrateProjectExamples(previous);
      const stored = withPeople(migrated);
      validateDemoData(stored);
      if (migrated !== previous) persist(stored);
      return stored;
    } catch {
      // Stale or malformed local data must not prevent the workspace opening.
      return undefined;
    }
  }

  function publish() {
    for (const listener of listeners) listener();
  }

  function syncFromStorage(event: StorageEvent) {
    if (event.key !== storageKey && event.key !== null) return;
    current = loadStoredValue() ?? makeSeed();
    publish();
  }

  function loadOnce() {
    if (loaded || typeof window === 'undefined') return;
    loaded = true;
    current = loadStoredValue() ?? initial;
  }

  function commit(next: DemoData) {
    const data = withPeople(next);
    validateDemoData(data);
    current = data;
    persist(data);
    publish();
    return current;
  }

  return {
    getSnapshot: () => {
      loadOnce();
      return current;
    },
    getServerSnapshot: () => initial,
    subscribe(listener) {
      loadOnce();
      if (listeners.size === 0 && typeof window !== 'undefined') {
        window.addEventListener('storage', syncFromStorage);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== 'undefined') {
          window.removeEventListener('storage', syncFromStorage);
        }
      };
    },
    update(change) {
      loadOnce();
      // Rebase on the last persisted snapshot for sequential edits across tabs.
      const draft = structuredClone(loadStoredValue() ?? current);
      return commit(change(draft) ?? draft);
    },
    reset(scenario = 'review') {
      loaded = true;
      return commit(makeSeed(scenario));
    },
  };
}
