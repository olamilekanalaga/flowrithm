"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ReviewMatrix } from "./review-tables";
import styles from "./photo-attachments.module.css";

export type ReviewPhotoAttachment = {
  id: string;
  file: File;
  capturedAt: string;
  capturedBy: string;
  source: "camera" | "upload";
  status: "processing" | "ready" | "failed";
  progress: number;
  error?: string;
};

type PendingPhoto = ReviewPhotoAttachment & { simulateFailure?: boolean };

const maxPhotoBytes = 10 * 1024 * 1024;
const acceptedType = /^image\/(?:jpeg|png|webp|gif|heic|heif)$/i;
const acceptedExtension = /\.(?:jpe?g|png|webp|gif|heic|heif)$/i;
const photoTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const now = () => new Date();

function photoError(file: File) {
  if (file.size === 0) return "This photo is empty.";
  if (file.size > maxPhotoBytes) return "This photo exceeds 10 MB.";
  if (file.type ? !acceptedType.test(file.type) : !acceptedExtension.test(file.name)) {
    return "Choose a JPG, PNG, WebP, GIF or HEIC photo.";
  }
  return undefined;
}

export function usePhotoAttachments({
  actor,
  maxFiles = 6,
  clock = now,
}: {
  actor: string;
  maxFiles?: number;
  clock?: () => Date;
}) {
  const [state, setState] = useState<{ attachments: PendingPhoto[]; message: string }>({ attachments: [], message: "" });
  const busy = state.attachments.some(photo => photo.status === "processing");

  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => {
      setState(current => ({
        ...current,
        attachments: current.attachments.map(photo => {
          if (photo.status !== "processing") return photo;
          const progress = Math.min(100, photo.progress + 20);
          if (progress < 100) return { ...photo, progress };
          return photo.simulateFailure
            ? { ...photo, progress, status: "failed", error: "Photo preparation failed. Retake or replace this photo." }
            : { ...photo, progress, status: "ready" };
        }),
      }));
    }, 125);
    return () => window.clearInterval(timer);
  }, [busy]);

  function addFiles(files: File[], source: ReviewPhotoAttachment["source"], replaceId?: string, simulateFailure = false) {
    if (!files.length) return;
    const capturedAt = clock().toISOString();
    const additions = files.map((file, index): PendingPhoto => {
      const error = photoError(file);
      return {
        id: index === 0 && replaceId ? replaceId : crypto.randomUUID(),
        file,
        capturedAt,
        capturedBy: actor,
        source,
        status: error ? "failed" : "processing",
        progress: 0,
        error,
        simulateFailure: simulateFailure && index === 0,
      };
    });
    setState(current => {
      if (replaceId) {
        return {
          message: "",
          attachments: current.attachments.map(photo => photo.id === replaceId ? additions[0] : photo),
        };
      }
      const available = Math.max(0, maxFiles - current.attachments.length);
      return {
        attachments: [...current.attachments, ...additions.slice(0, available)],
        message: additions.length > available ? `A maximum of ${maxFiles} photos can be attached.` : "",
      };
    });
  }

  function remove(id: string) {
    setState(current => ({ message: "", attachments: current.attachments.filter(photo => photo.id !== id) }));
  }

  function invalidPreview(id: string, file: File) {
    setState(current => ({
      ...current,
      attachments: current.attachments.map(photo => photo.id === id && photo.file === file
        ? { ...photo, status: "failed", error: "A preview could not be opened. Retake or replace this photo." }
        : photo),
    }));
  }

  return {
    ...state,
    ready: state.attachments.filter(photo => photo.status === "ready"),
    failed: state.attachments.some(photo => photo.status === "failed"),
    busy,
    maxFiles,
    addFiles,
    remove,
    invalidPreview,
    reset: () => setState({ attachments: [], message: "" }),
  };
}

type PhotoPicker = ReturnType<typeof usePhotoAttachments>;

function PhotoPreview({
  file,
  onError,
}: {
  file: File;
  onError?: () => void;
}) {
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The preview is a temporary local object URL and has no optimisable source.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={styles.preview} ref={image} alt={file.name} onError={onError} />;
}

function photoFields(photo: ReviewPhotoAttachment) {
  return [
    <strong key="filename">{photo.file.name}</strong>,
    photo.capturedBy,
    photo.source === "camera" ? "Camera" : "Upload",
    <time key="timestamp" dateTime={photo.capturedAt}>{photoTime.format(new Date(photo.capturedAt))}</time>,
  ];
}

export function PhotoEvidenceTable({ attachments, label }: {
  attachments: readonly ReviewPhotoAttachment[]; label: string;
}) {
  if (!attachments.length) return null;
  return <section className="stack">
    <h3>{label}</h3>
    <ReviewMatrix label={label} columns={["Photo", "Added by", "Source", "Recorded", "Preview"]}
      rows={attachments.map(photo => [...photoFields(photo), <PhotoPreview key={photo.id} file={photo.file} />])} />
  </section>;
}

export function PhotoAttachments({
  value,
  label = "Photo evidence",
  required = false,
}: {
  value: PhotoPicker;
  label?: string;
  required?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const replacement = useRef<string | undefined>(undefined);
  const [failNext, setFailNext] = useState(false);
  const isFull = value.attachments.length >= value.maxFiles;

  function select(source: ReviewPhotoAttachment["source"], replaceId?: string) {
    const input = source === "camera" ? camera.current : library.current;
    if (!input) return;
    replacement.current = replaceId;
    input.value = "";
    input.click();
  }

  function selected(event: ChangeEvent<HTMLInputElement>, source: ReviewPhotoAttachment["source"]) {
    const files = Array.from(event.currentTarget.files ?? []);
    if (!files.length) return;
    value.addFiles(files, source, replacement.current, failNext);
    replacement.current = undefined;
    setFailNext(false);
  }

  return <section className={styles.picker} aria-label={label}>
    <div className={styles.heading}>
      <h3>{label}</h3>
      <span>{required ? "Required · " : ""}{value.attachments.length} of {value.maxFiles}</span>
    </div>
    <input ref={camera} type="file" accept="image/*" capture="environment" onChange={event => selected(event, "camera")} hidden />
    <input ref={library} type="file" accept="image/*" multiple onChange={event => selected(event, "upload")} hidden />
    <div className={styles.buttons}>
      <button type="button" className="button button-secondary" disabled={isFull} onClick={() => select("camera")}>Take photo</button>
      <button type="button" className="button button-secondary" disabled={isFull} onClick={() => select("upload")}>Upload photos</button>
    </div>
    <label className={styles.failure}>
      <input type="checkbox" checked={failNext} onChange={event => setFailNext(event.currentTarget.checked)} />
      Simulate next photo failure
    </label>
    {value.message && <p className={styles.error} role="alert">{value.message}</p>}
    {value.attachments.length > 0 && <ReviewMatrix label={`${label} attachments`}
      columns={["Photo", "Added by", "Source", "Recorded", "Preview", "Status", "Actions"]}
      rows={value.attachments.map((photo, index) => [
        ...photoFields(photo),
        photo.status !== "failed"
          ? <PhotoPreview key={photo.id} file={photo.file} onError={() => value.invalidPreview(photo.id, photo.file)} />
          : "—",
        photo.status === "processing" ? <label key="progress" className={styles.progress}>
          Preparing photo {photo.progress}%
          <progress max={100} value={photo.progress} aria-label={`Preparing photo ${index + 1}`} />
        </label> : photo.status === "ready" ? <span key="ready" className={styles.ready}>Ready</span>
          : <p key="error" className={styles.error} role="alert">{photo.error}</p>,
        <div key="actions" className={styles.photoActions}>
          <button type="button" className="button button-ghost" aria-label={`Retake photo ${index + 1}`} onClick={() => select("camera", photo.id)}>Retake</button>
          <button type="button" className="button button-ghost" aria-label={`Replace photo ${index + 1}`} onClick={() => select("upload", photo.id)}>Replace</button>
          <button type="button" className="button button-ghost" aria-label={`Remove photo ${index + 1}`} onClick={() => value.remove(photo.id)}>Remove</button>
        </div>,
      ])} />}
  </section>;
}
