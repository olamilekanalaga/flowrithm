"use client";

import { useState, type ChangeEvent } from "react";
import { Field } from "@/components/ui";
import { maximumEvidenceBytes } from "@/lib/saas/operational-evidence";

async function preparePhoto(input: File) {
  const source = await createImageBitmap(input);
  const factor = Math.min(1, 1440 / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * factor));
  canvas.height = Math.max(1, Math.round(source.height * factor));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    source.close();
    throw new Error("Image conversion unavailable");
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  for (const quality of [.82, .64, .46]) {
    const encoded = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (encoded && encoded.size <= maximumEvidenceBytes) return new File([encoded], "evidence.jpg", { type: "image/jpeg" });
  }
  throw new Error("Photo exceeds the upload limit");
}

export function EvidenceInput() {
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState(false);

  async function onChange(event: ChangeEvent<HTMLInputElement>) {
    const target = event.currentTarget;
    const file = target.files?.[0];
    setError(false);
    if (!file) return;
    setPreparing(true);
    target.disabled = true;
    try {
      const prepared = await preparePhoto(file);
      const replacement = new DataTransfer();
      replacement.items.add(prepared);
      target.files = replacement.files;
    } catch {
      if (file.size > maximumEvidenceBytes || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        target.value = "";
        setError(true);
      }
    } finally {
      target.disabled = false;
      setPreparing(false);
    }
  }

  return <>
    <Field label="Photo evidence">
      <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" onChange={onChange} required />
    </Field>
    {error && <p role="alert">Choose a JPEG, PNG or WebP photo under 800 KB.</p>}
    <div className="actions">
      <button className="button button-secondary" disabled={preparing}>{preparing ? "Preparing photo…" : "Add photo"}</button>
    </div>
  </>;
}
