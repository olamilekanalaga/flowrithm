"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/** Only expose simulated forms after browser event handlers and state are ready. */
export function ClientReady({ children }: { children: ReactNode }) {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  if (ready) return children;

  return <main className="site-container" aria-busy="true">
    <h1>SiteFlow</h1>
    <div className="card"><p className="subtle" role="status">Loading demo workspace…</p></div>
  </main>;
}
