"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { BrandedSplash } from "./branded-splash";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/** Only expose simulated forms after browser event handlers and state are ready. */
export function ClientReady({ children }: { children: ReactNode }) {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  return ready ? children : <BrandedSplash />;
}
