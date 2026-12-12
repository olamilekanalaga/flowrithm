"use client";

import { useId, type ChangeEvent, type HTMLAttributes } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Field } from "@/components/ui";
import styles from "./registration-fields.module.css";

export const reviewRegistrationFieldLabels = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email address",
  companyName: "Company name",
  registrationNumber: "Companies House registration number",
  representative: "Authorised representative",
  phone: "Company phone number",
  address: "Company address",
  postcode: "Postcode",
};

export type ReviewRegistrationField = keyof typeof reviewRegistrationFieldLabels;

type ReviewRegistrationFieldsProps = {
  photo?: string;
  onPhotoChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onPhotoRemove: () => void;
  values: Partial<Record<ReviewRegistrationField, string>>;
  photoError?: string;
};

function RegistrationTextField({ field, value, inputMode }: {
  field: ReviewRegistrationField;
  value?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  return <Field label={reviewRegistrationFieldLabels[field]}>
    <input name={field} type="text" inputMode={inputMode} defaultValue={value ?? ""} autoComplete="off" />
  </Field>;
}

export function ReviewRegistrationFields({ photo, onPhotoChange, onPhotoRemove, values, photoError }: ReviewRegistrationFieldsProps) {
  const photoErrorId = useId();
  const photoLabel = photo ? "Change profile photo" : "Add profile photo";
  const name = [values.firstName, values.lastName].filter(Boolean).join(" ");

  return <>
    <div className={styles.photoSection}>
      <label className={styles.photoPicker}>
        <span className={styles.photoCircle} aria-hidden="true">
          {photo ? <ProfileAvatar className={styles.photoPreview} name={name} src={photo} size={90} />
            : <><span className={styles.photoSilhouette} /><span className={styles.photoAdd}>+</span></>}
        </span>
        <span>{photoLabel}</span>
        <input className={styles.photoInput} type="file" accept="image/jpeg,image/png,image/webp"
          onChange={onPhotoChange} aria-invalid={Boolean(photoError)} aria-describedby={photoError ? photoErrorId : undefined} />
      </label>
      {photo && <button className="button button-ghost" type="button" onClick={onPhotoRemove}>Remove photo</button>}
      {photoError && <p className="field-error" id={photoErrorId} role="alert">{photoError}</p>}
    </div>
    <div className={styles.paired}>
      <RegistrationTextField field="firstName" value={values.firstName} />
      <RegistrationTextField field="lastName" value={values.lastName} />
    </div>
    <div className={styles.paired}>
      <RegistrationTextField field="email" value={values.email} inputMode="email" />
      <RegistrationTextField field="phone" value={values.phone} />
    </div>
    <RegistrationTextField field="companyName" value={values.companyName} />
    <div className={styles.paired}>
      <RegistrationTextField field="registrationNumber" value={values.registrationNumber} />
      <RegistrationTextField field="representative" value={values.representative} />
    </div>
    <Field label={reviewRegistrationFieldLabels.address}>
      <textarea name="address" defaultValue={values.address ?? ""} autoComplete="off" />
    </Field>
    <RegistrationTextField field="postcode" value={values.postcode} />
    <div className={styles.paired}>
      <Field label="Password"><input type="password" autoComplete="off" /></Field>
      <Field label="Confirm password"><input type="password" autoComplete="off" /></Field>
    </div>
  </>;
}
