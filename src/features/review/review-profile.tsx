"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge, Field, Notice } from "@/components/ui";
import { reviewHref, reviewRoles, type ReviewRole } from "./review-navigation";
import styles from "./review-profile.module.css";

const storageKey = "flowgrithm-review-profile-photos-v1";
const defaultPhoto = "/product/review-site-manager.webp";
const listeners = new Set<() => void>();
let rawPhotoState: string | null | undefined;
const initialPhotos: Partial<Record<ReviewRole, string | null>> = {};
let photoState = initialPhotos;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

function getPhotoState() {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw !== rawPhotoState) {
      rawPhotoState = raw;
      const data: unknown = raw ? JSON.parse(raw) : null;
      photoState = data && typeof data === "object" && !Array.isArray(data) ? data : initialPhotos;
    }
  } catch { /* Retain the photo in this tab when storage is unavailable. */ }
  return photoState;
}

function storePhoto(role: ReviewRole, src: string | null) {
  photoState = { ...getPhotoState(), [role]: src };
  try {
    const raw = JSON.stringify(photoState);
    window.localStorage.setItem(storageKey, raw);
    rawPhotoState = raw;
  } catch { /* Retain the photo in this tab when storage is unavailable. */ }
  listeners.forEach(listener => listener());
}

export function useReviewProfilePhoto(role: ReviewRole) {
  const photos = useSyncExternalStore(subscribe, getPhotoState, () => initialPhotos);
  const photo = photos[role];
  if (photo === null) return null;
  if (typeof photo === "string" && /^data:image\/(?:webp|png|jpeg);base64,/.test(photo)) return photo;
  return role === "site" ? defaultPhoto : null;
}

const icons = {
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM15.5 13.5a3.5 3.5 0 1 0-7 0 3.5 3.5 0 0 0 7 0",
  person: "M16 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2",
  security: "m12 22-3-2a9 9 0 0 1-5-8V5l8-3 8 3v7a9 9 0 0 1-5 8zM9 12l2 2 4-4",
  activity: "M3 20h18M6 17v-5m6 5V8m6 9V4",
};

function ProfileIcon({ name }: { name: keyof typeof icons }) {
  return <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

function ProfileRow({ icon, label, children }: {
  icon: keyof typeof icons; label: string; children: React.ReactNode;
}) {
  return <details className={styles.row}>
    <summary><ProfileIcon name={icon} /><span>{label}</span><span className={styles.chevron} aria-hidden="true" /></summary>
    <div className={styles.details}>{children}</div>
  </details>;
}

async function preparePhoto(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3_145_728) {
    throw new Error("Choose a JPEG, PNG or WebP image up to 3 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const size = Math.min(bitmap.width, bitmap.height);
    canvas.width = canvas.height = Math.min(size, 320);
    const context = canvas.getContext("2d");
    if (!context || !size) throw new Error("The photo could not be opened.");
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", .86);
  } finally {
    bitmap.close();
  }
}

export function ReviewProfile({ role, photo }: { role: ReviewRole; photo: string | null }) {
  const { actor, label } = reviewRoles[role];
  const company = role === "owner" ? "Flowgrithm" : "Alderbank Civils Ltd";
  const site = role === "owner" || role === "company" ? null : "Alderbank Works";
  const [pending, setPending] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function choosePhoto(file?: File) {
    setPending(undefined);
    setError("");
    setMessage("");
    if (!file) return;
    setReading(true);
    try { setPending(await preparePhoto(file)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "The photo could not be opened."); }
    finally { setReading(false); }
  }

  return <section className={"card " + styles.profile} aria-labelledby="review-profile-name">
    <div className={styles.identity}>
      <ProfileAvatar name={actor} src={photo} size={88} />
      <div className={styles.identityText}>
        <h2 id="review-profile-name">{actor}</h2>
        <p>{label}</p>
        <p>{[company, site].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
    <div className={styles.rows}>
      <ProfileRow icon="camera" label="Change profile photo">
        <Field label="Choose a profile photo" hint="Preview photos stay in this browser.">
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={reading} onChange={event => {
            void choosePhoto(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }} />
        </Field>
        {pending && <div className={styles.preview}><ProfileAvatar name={actor} src={pending} size={64} /><span>Photo preview</span></div>}
        <div className="actions">
          {pending && <button className="button button-primary" type="button" onClick={() => {
            storePhoto(role, pending); setPending(undefined); setMessage("Profile photo saved.");
          }}>Save profile photo</button>}
          {pending && <button className="button button-secondary" type="button" onClick={() => setPending(undefined)}>Cancel change</button>}
          {photo && <button className="button button-secondary" type="button" onClick={() => {
            storePhoto(role, null); setPending(undefined); setMessage("Profile photo removed."); setError("");
          }}>Remove profile photo</button>}
        </div>
        {error && <Notice title="Photo unavailable" tone="negative">{error}</Notice>}
        {message && <p role="status" className="subtle">{message}</p>}
      </ProfileRow>
      <ProfileRow icon="person" label="Personal information">
        <dl className={styles.facts}>
          <div><dt>Name</dt><dd>{actor}</dd></div>
          <div><dt>Role</dt><dd>{label}</dd></div>
          <div><dt>Company</dt><dd>{company}</dd></div>
          {site && <div><dt>Site</dt><dd>{site}</dd></div>}
        </dl>
      </ProfileRow>
      <ProfileRow icon="security" label="Account & security">
        <dl className={styles.facts}>
          <div><dt>Session</dt><dd><Badge>Fictional review</Badge></dd></div>
          <div><dt>Workspace access</dt><dd>{label}</dd></div>
        </dl>
      </ProfileRow>
      <ProfileRow icon="activity" label="My activity & AI usage">
        <div className="actions">
          <Link className="button button-secondary" href={reviewHref(role, role === "owner" ? "daily-intelligence" : "my-activity")}>
            {role === "owner" ? "Daily Intelligence" : "My activity"}
          </Link>
          <Link className="button button-secondary" href={reviewHref(role, "ai-usage")}>AI usage</Link>
        </div>
      </ProfileRow>
    </div>
  </section>;
}
