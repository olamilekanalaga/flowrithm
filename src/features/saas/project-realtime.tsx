"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export function ProjectRealtime({ projectId, revision = null }: { projectId: string; revision?: string | null }) {
  const router = useRouter();
  const current = useRef({ projectId, revision });

  useEffect(() => {
    if (current.current.projectId !== projectId) current.current = { projectId, revision };
  }, [projectId, revision]);

  useEffect(() => {
    const path = `/app/projects/${encodeURIComponent(projectId)}/signals`;
    let source: EventSource | null = null;
    let request: AbortController | null = null;
    let realtimeReady = false;
    let stopped = false;
    let denied = false;
    let lastCheck = 0;
    let consecutiveErrors = 0;
    let reconnect: number | undefined;

    function accept(value: unknown) {
      if (stopped || denied || typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) return;
      if (current.current.revision === value) return;
      current.current = { projectId, revision: value };
      router.refresh();
    }

    async function checkRevision() {
      if (request || stopped || denied || realtimeReady || document.hidden) return;
      if (Date.now() - lastCheck < 9_000) return;
      lastCheck = Date.now();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          denied = true;
          source?.close();
          router.refresh();
        } else if (response.ok) {
          const payload = await response.json();
          if (!controller.signal.aborted) accept(payload.revision);
        }
      } catch {
        // Try the next visible check if the network is temporarily unavailable.
      } finally {
        if (request === controller) request = null;
      }
    }

    function connect() {
      if (document.hidden || denied || stopped) return;
      if (typeof EventSource === "function" && !source) {
        const connection = new EventSource(path);
        source = connection;
        connection.addEventListener("revision", event => {
          if (source !== connection) return;
          realtimeReady = true;
          consecutiveErrors = 0;
          request?.abort();
          accept(event.data);
        });
        connection.addEventListener("error", () => {
          if (source !== connection) return;
          if (!realtimeReady) consecutiveErrors += 1;
          realtimeReady = false;
          if (consecutiveErrors >= 2) {
            connection.close();
            source = null;
            reconnect = window.setTimeout(() => {
              consecutiveErrors = 0;
              connect();
            }, 60_000);
          }
          void checkRevision();
        });
      }
      void checkRevision();
    }

    function syncVisibility() {
      if (document.hidden) {
        source?.close();
        source = null;
        realtimeReady = false;
        request?.abort();
        request = null;
        window.clearTimeout(reconnect);
      } else {
        lastCheck = 0;
        consecutiveErrors = 0;
        connect();
      }
    }

    connect();
    const fallback = window.setInterval(() => void checkRevision(), 10_000);
    document.addEventListener("visibilitychange", syncVisibility);

    return () => {
      stopped = true;
      source?.close();
      request?.abort();
      window.clearInterval(fallback);
      window.clearTimeout(reconnect);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [projectId, router]);

  return null;
}

export function ProjectNotificationClock() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) router.refresh();
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
