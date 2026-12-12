"use client";

import { useId, type ChangeEvent, type HTMLAttributes } from "react";
import { PasswordField } from "@/components/password-field";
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
  address: "Company address",
  postcode: "Postcode",
};

export type ReviewRegistrationField = keyof typeof reviewRegistrationFieldLabels;

type ReviewRegistrationFieldsProps = {
  logo?: string;
  onLogoChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onLogoRemove: () => void;
  values: Partial<Record<ReviewRegistrationField, string>>;
  logoError?: string;
};

function RegistrationTextField({ field, value, inputMode, required }: {
  field: ReviewRegistrationField;
  value?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean;
}) {
  return <Field label={reviewRegistrationFieldLabels[field]}>
    <input name={field} type="text" inputMode={inputMode} defaultValue={value ?? ""} autoComplete="off" required={required} />
  </Field>;
}

export function ReviewRegistrationFields({ logo, onLogoChange, onLogoRemove, values, logoError }: ReviewRegistrationFieldsProps) {
  const logoErrorId = useId();
  const logoLabel = logo ? "Change company logo" : "Add company logo";
  const name = values.companyName ?? "Company";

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
    <div className={`${styles.paired} ${styles.mobilePair}`}>
      <RegistrationTextField field="firstName" value={values.firstName} required />
      <RegistrationTextField field="lastName" value={values.lastName} required />
    </div>
    <RegistrationTextField field="companyName" value={values.companyName} />
    <RegistrationTextField field="email" value={values.email} inputMode="email" />
    <div className={styles.paired}>
      <RegistrationTextField field="phone" value={values.phone} />
    </div>
    <div className={`${styles.paired} ${styles.mobilePair}`}>
      <RegistrationTextField field="registrationNumber" value={values.registrationNumber} />
      <RegistrationTextField field="postcode" value={values.postcode} />
    </div>
    <Field label={reviewRegistrationFieldLabels.address}>
      <textarea name="address" defaultValue={values.address ?? ""} autoComplete="off" />
    </Field>
    <div className={styles.paired}>
      <PasswordField autoComplete="off" showIcon />
      <PasswordField label="Confirm password" autoComplete="off" showIcon />
    </div>
  </>;
}
