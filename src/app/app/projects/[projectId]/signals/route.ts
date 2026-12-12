import { sessionUser } from "@/lib/saas/access";
import { getProjectRevision } from "@/lib/saas/project-signals";

export const runtime = "nodejs";
export const maxDuration = 30;

const headers = { "Cache-Control": "private, no-store", Vary: "Accept, Cookie" };

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const session = await sessionUser();
  if (!session) return new Response(null, { status: 401, headers });
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(projectId)) {
    return new Response(null, { status: 404, headers });
  }

  const { client } = session;
  const { data: project, error } = await client.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (error) return new Response(null, { status: 503, headers });
  if (!project) return new Response(null, { status: 404, headers });

  if (!request.headers.get("accept")?.includes("text/event-stream")) {
    const revision = await getProjectRevision(client, projectId);
    return revision === null
      ? new Response(null, { status: 503, headers })
      : Response.json({ revision }, { headers });
  }

  const filter = { schema: "public", table: "project_revisions", filter: `project_id=eq.${projectId}` };
  const channel = client.channel(`project-signals:${projectId}`);
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let pending: ReturnType<typeof setTimeout> | undefined;
      let reading = false;
      let dirty = false;
      let lastRevision: string | null = null;

      const send = (message: string) => {
        if (!closed) controller.enqueue(encoder.encode(message));
      };

      const heartbeat = setInterval(() => send(": keepalive\n\n"), 10_000);
      const timeout = setTimeout(() => close(), 23_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearTimeout(pending);
        clearTimeout(timeout);
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", close);
        void client.realtime.disconnect().catch(() => {});
      };

      function close() {
        if (closed) return;
        cleanup();
        controller.close();
      }

      async function publishRevision() {
        if (closed) return;
        if (reading) {
          dirty = true;
          return;
        }
        reading = true;
        try {
          const revision = await getProjectRevision(client, projectId);
          if (revision === null) {
            close();
            return;
          }
          if (revision !== lastRevision) {
            send(`event: revision\ndata: ${revision}\n\n`);
            lastRevision = revision;
          }
        } catch {
          close();
        } finally {
          reading = false;
          if (dirty && !closed) {
            dirty = false;
            scheduleRevision();
          }
        }
      }

      function scheduleRevision() {
        clearTimeout(pending);
        pending = setTimeout(() => void publishRevision(), 80);
      }

      if (request.signal.aborted) {
        close();
        return;
      }
      request.signal.addEventListener("abort", close, { once: true });
      send("retry: 3000\n\n");
      // The SSR client supplies the caller's session to Realtime on the server.
      try {
        channel
          .on("postgres_changes", { ...filter, event: "INSERT" }, scheduleRevision)
          .on("postgres_changes", { ...filter, event: "UPDATE" }, scheduleRevision)
          .subscribe(status => {
            if (status === "SUBSCRIBED") void publishRevision();
            else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") close();
          }, 5_000);
      } catch {
        close();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no" } });
}
