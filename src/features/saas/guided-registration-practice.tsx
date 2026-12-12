"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { prepareAvatarPhoto } from "@/lib/saas/prepare-avatar-photo";
import { saveGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";
import { ReviewRegistrationFields } from "./review-registration-fields";

export function GuidedRegistrationPractice({ editing, returnToProfile }: { editing: boolean; returnToProfile: boolean }) {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>();
  const [photoError, setPhotoError] = useState<string>();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const photoRequest = useRef(0);
  const photo = selectedPhoto === null ? undefined : selectedPhoto ?? registration?.photo;

  const shouldContinue = ready && registration !== null && !editing;
  useEffect(() => {
    if (shouldContinue) router.replace("/app/projects");
  }, [router, shouldContinue]);

  async function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const request = ++photoRequest.current;
    setPhotoError(undefined);
    setReadingPhoto(true);
    try {
      const prepared = await prepareAvatarPhoto(file);
      if (photoRequest.current === request) setSelectedPhoto(prepared);
    } catch {
      if (photoRequest.current === request) setPhotoError("The photo could not be opened. Choose another image.");
    } finally {
      if (photoRequest.current === request) setReadingPhoto(false);
    }
  }

  function removePhoto() {
    photoRequest.current += 1;
    setSelectedPhoto(null);
    setPhotoError(undefined);
    setReadingPhoto(false);
  }

  function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readingPhoto) return;
    saveGuidedRegistration(new FormData(event.currentTarget), photo);
    if (editing) router.replace(returnToProfile ? "/profile" : "/app/projects");
  }

  if (shouldContinue || (editing && !ready)) return <p className="subtle" role="status">Loading…</p>;

  return <form className="stack" method="post" noValidate onSubmit={saveRegistration}>
    <ReviewRegistrationFields
      values={registration?.details ?? {}}
      photo={photo}
      photoError={photoError}
      onPhotoChange={changePhoto}
      onPhotoRemove={removePhoto}
    />
    <button className="button button-primary" disabled={!ready || readingPhoto}>{editing ? "Save changes" : "Create account"}</button>
  </form>;
}
