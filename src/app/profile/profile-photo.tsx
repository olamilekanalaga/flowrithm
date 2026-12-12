"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button, Field, Notice } from "@/components/ui";
import styles from "./profile.module.css";

const acceptedFormats = ["image/jpeg", "image/png", "image/webp"];
const maximumBytes = 3 * 1024 * 1024;

type PendingPhoto = { file: File; preview: string };

export function ProfilePhotoEditor({ displayName, avatarUrl, enabled }: {
  displayName: string; avatarUrl: string | null; enabled: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [current, setCurrent] = useState(avatarUrl);
  const [pending, setPending] = useState<PendingPhoto | null>(null);
  const [operation, setOperation] = useState<"upload" | "remove" | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const inputLabel = current ? "Choose a replacement photo" : "Choose a profile photo";
  const preview = pending?.preview;
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function clearSelection() {
    if (input.current) input.current.value = "";
    setPending(null);
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!acceptedFormats.includes(file.type) || file.size <= 0 || file.size > maximumBytes) {
      clearSelection();
      setFeedback({ text: "Choose a JPEG, PNG or WebP image up to 3 MB.", error: true });
      return;
    }
    setFeedback(null);
    setPending({ file, preview: URL.createObjectURL(file) });
  }

  async function savePhoto(action: "upload" | "remove", event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!enabled || busy.current || (action === "upload" ? !pending : !current)) return;

    busy.current = true;
    setOperation(action);
    setFeedback(null);
    try {
      const body = action === "upload" && pending ? new FormData() : undefined;
      if (body && pending) body.set("photo", pending.file);
      const response = await fetch("/api/profile/avatar", { method: action === "upload" ? "POST" : "DELETE", body });
      const result: { avatarUrl?: unknown; error?: unknown } = await response.json();
      if (!response.ok) {
        setFeedback({ text: typeof result.error === "string" ? result.error : "Profile photo could not be updated. Try again.", error: true });
        return;
      }

      let next: string | null = null;
      if (action === "upload") {
        if (typeof result.avatarUrl !== "string") throw new Error("Missing profile photo URL");
        const url = new URL(result.avatarUrl, window.location.origin);
        if (url.origin !== window.location.origin || url.pathname !== "/api/profile/avatar" || url.username || url.password) {
          throw new Error("Invalid profile photo URL");
        }
        next = url.pathname + url.search;
      }
      setCurrent(next);
      clearSelection();
      setFeedback({ text: action === "remove" ? "Profile photo removed." : "Profile photo saved.", error: false });
      router.refresh();
    } catch {
      setFeedback({ text: "Profile photo could not be updated. Try again.", error: true });
    } finally {
      busy.current = false;
      setOperation(null);
    }
  }

  return <div className="stack">
    <div className={styles.editorPreview}>
      <ProfileAvatar name={displayName} src={preview ?? current} size={96} className={styles.avatar} />
    </div>
    {feedback && (feedback.error ? <Notice title={feedback.text} tone="negative" />
      : <div role="status"><Notice title={feedback.text} tone="positive" /></div>)}
    {!enabled && <Notice title="Photo changes are currently unavailable." />}
    <form className="stack" onSubmit={event => void savePhoto("upload", event)}>
      <Field label={inputLabel} hint="JPEG, PNG or WebP up to 3 MB.">
        <input ref={input} type="file" name="photo" aria-label={inputLabel} accept={acceptedFormats.join(",")} onChange={choosePhoto} disabled={!enabled || !!operation} />
      </Field>
      <div className="actions">
        <Button type="submit" disabled={!enabled || !pending || !!operation}>
          {operation === "upload" ? "Saving photo…" : "Save photo"}
        </Button>
        {pending && <Button variant="ghost" onClick={() => { clearSelection(); setFeedback(null); }} disabled={!!operation}>Cancel selection</Button>}
        {current && <Button variant="secondary" onClick={() => void savePhoto("remove")} disabled={!enabled || !!operation}>
          {operation === "remove" ? "Removing photo…" : "Remove photo"}
        </Button>}
      </div>
    </form>
  </div>;
}
