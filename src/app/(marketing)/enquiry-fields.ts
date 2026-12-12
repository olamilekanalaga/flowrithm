export type EnquiryKind = "demo" | "contact";

export type EnquiryFieldName =
  | "full_name" | "company_name" | "work_email" | "phone"
  | "job_title" | "preferred_date" | "message";

type EnquiryField = {
  name: EnquiryFieldName;
  label: string;
  required?: boolean;
  autoComplete?: string;
  type?: "email" | "tel" | "date" | "textarea";
  minLength?: number;
  maxLength?: number;
};

const name: EnquiryField = { name: "full_name", label: "Full name", required: true, autoComplete: "name", minLength: 2, maxLength: 120 };
const company: EnquiryField = { name: "company_name", label: "Company", required: true, autoComplete: "organization", minLength: 2, maxLength: 160 };
const email: EnquiryField = { name: "work_email", label: "Work email", required: true, type: "email", autoComplete: "email", maxLength: 254 };
const phone: EnquiryField = { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel", maxLength: 40 };

export const enquiryFields: Record<EnquiryKind, readonly EnquiryField[]> = {
  demo: [
    name,
    company,
    email,
    { ...phone, required: true },
    { name: "job_title", label: "Job title", required: true, autoComplete: "organization-title", maxLength: 120 },
    { name: "preferred_date", label: "Preferred date", required: true, type: "date" },
    { name: "message", label: "Additional information", type: "textarea", maxLength: 2000 },
  ],
  contact: [
    name,
    company,
    email,
    phone,
    { name: "message", label: "Your message", required: true, type: "textarea", maxLength: 2000 },
  ],
};

export type EnquiryState = {
  status: "idle" | "error" | "success";
  message?: string;
  fields?: Partial<Record<EnquiryFieldName, string>>;
};
