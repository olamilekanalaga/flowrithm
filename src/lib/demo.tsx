'use client';

import { createContext, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { DemoData, Role } from './models';
import { appendPersonActivity, demoPeopleUsers, getPerson, snapshotPersonActivity, withPeople } from './people';
import { createBrowserRepository, type DemoChange, type DemoRepository } from './repository';
import { readDemoSession } from './session';
import type { DemoScenario } from './seed';

export {
  formatDate,
  gbp,
  invoiceValue,
  orderValue,
  purposeLabels,
  reconciliation,
  turnaround,
  variance,
} from './calculations';
export { DEMO_DATE, demoUsers } from './seed';
export type { DemoScenario } from './seed';
export type { DemoChange, DemoRepository } from './repository';

interface DemoContextValue {
  data: DemoData;
  update(change: DemoChange): DemoData;
  projectId: string;
  setProjectId(id: string): void;
  reset(scenario?: DemoScenario): DemoData;
}

const DemoContext = createContext<DemoRepository | null>(null);

export function DemoProvider({ children, repository }: { children: ReactNode; repository?: DemoRepository }) {
  const [browserRepository] = useState(createBrowserRepository);
  return <DemoContext.Provider value={repository ?? browserRepository}>{children}</DemoContext.Provider>;
}

function useDemoRepository() {
  const source = useContext(DemoContext);
  if (!source) throw new Error('SiteFlow demo state must be wrapped in DemoProvider.');
  return source;
}

const demoRoles = new Set<Role>(demoPeopleUsers.flatMap((person) => person.roles));

function inferredPreviewRole(): Role | undefined {
  if (typeof window === 'undefined') return undefined;
  const match = /^\/demo\/([^/]+)/.exec(window.location.pathname)?.[1] as Role | undefined;
  return match && demoRoles.has(match) ? match : undefined;
}

export function useDemo(): DemoContextValue {
  const source = useDemoRepository();
  // Subscribe at each consumer so lazily hydrated routes use the server snapshot
  // before reading this browser's persisted records.
  const data = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);

  return useMemo<DemoContextValue>(() => {
    const owned = data.projects.filter((project) => project.companyId === data.company.id);
    const projectId = owned.find((project) => project.id === data.activeProjectId)?.id ?? owned[0]?.id ?? '';
    return {
      data,
      projectId,
      update(change) {
        const session = readDemoSession();
        const actorRole = session?.role ?? inferredPreviewRole();
        return source.update((draft) => {
          const actor = actorRole ? getPerson(draft, actorRole, projectId, session) : undefined;
          const before = snapshotPersonActivity(draft);
          const next = withPeople(change(draft) ?? draft);
          return appendPersonActivity(next, before, actor);
        });
      },
      reset: source.reset,
      setProjectId(id) {
        if (!owned.some((project) => project.id === id)) return;
        source.update((draft) => {
          draft.activeProjectId = id;
        });
      },
    };
  }, [data, source]);
}

export function newId(prefix: string): string {
  return prefix + '-' + crypto.randomUUID();
}

export const makeId = newId;
