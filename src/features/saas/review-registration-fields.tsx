"use client";

import { useId, useState, type ChangeEvent, type HTMLAttributes } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Field } from "@/components/ui";
import styles from "./registration-fields.module.css";

export const reviewRegistrationFieldLabels = {
  firstName: "First name",
  lastName: "Last name",
  companyName: "Company name",
  email: "Email address",
  phone: "Company phone number",
  registrationNumber: "Companies House registration number",
  representative: "Authorised representative",
  address: "Company address",
  postcode: "Postcode",
};

export type ReviewRegistrationField = keyof typeof reviewRegistrationFieldLabels;

export function representativeName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

type ReviewRegistrationFieldsProps = {
  logo?: string;
  onLogoChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onLogoRemove: () => void;
  values: Partial<Record<ReviewRegistrationField, string>>;
  logoError?: string;
};

function RegistrationTextField({ field, value, inputMode, required, onChange }: {
  field: ReviewRegistrationField;
  value?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return <Field label={reviewRegistrationFieldLabels[field]}>
    <input name={field} type="text" inputMode={inputMode} defaultValue={value ?? ""} autoComplete="off" required={required} onChange={onChange} />
  </Field>;
}

export function ReviewRegistrationFields({ logo, onLogoChange, onLogoRemove, values, logoError }: ReviewRegistrationFieldsProps) {
  const logoErrorId = useId();
  const logoLabel = logo ? "Change company logo" : "Add company logo";
  const name = values.companyName ?? "Company";
  const [firstName, setFirstName] = useState(values.firstName ?? "");
  const [lastName, setLastName] = useState(values.lastName ?? "");

  return <>
    <div className={styles.logoSection}>
      <label className={styles.logoPicker}>
        <span className={styles.logoCircle} aria-hidden="true">
          {logo ? <ProfileAvatar className="company-avatar" name={name} src={logo} size={90} />
            : <span className={styles.logoAdd}>+</span>}
        </span>
        <span>{logoLabel}</span>
        <input className={styles.logoInput} type="file" accept="image/jpeg,image/png,image/webp"
          onChange={onLogoChange} aria-invalid={Boolean(logoError)} aria-describedby={logoError ? logoErrorId : undefined} />
      </label>
      {logo && <button className="button button-ghost" type="button" onClick={onLogoRemove}>Remove company logo</button>}
      {logoError && <p className="field-error" id={logoErrorId} role="alert">{logoError}</p>}
    </div>
    <div className={styles.paired}>
      <RegistrationTextField field="firstName" value={values.firstName} required onChange={event => setFirstName(event.currentTarget.value)} />
      <RegistrationTextField field="lastName" value={values.lastName} required onChange={event => setLastName(event.currentTarget.value)} />
    </div>
    <RegistrationTextField field="companyName" value={values.companyName} />
    <div className={styles.paired}>
      <RegistrationTextField field="email" value={values.email} inputMode="email" />
      <RegistrationTextField field="phone" value={values.phone} />
    </div>
    <div className={styles.paired}>
      <RegistrationTextField field="registrationNumber" value={values.registrationNumber} />
      <Field label={reviewRegistrationFieldLabels.representative}>
        <input name="representative" value={representativeName(firstName, lastName)} readOnly />
      </Field>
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
