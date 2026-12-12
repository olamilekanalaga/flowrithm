"use client";

import { useSyncExternalStore } from "react";

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function ConnectionNotice() {
  const connected = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return connected ? null : <p className="notice notice-warning" role="status">
    Offline. Reconnect before submitting a change.
  </p>;
}
