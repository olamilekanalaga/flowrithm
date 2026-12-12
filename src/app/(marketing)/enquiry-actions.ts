"use server";

import { redirect } from "next/navigation";
import { supabaseConfig } from "@/lib/saas/config";
import { formText, isInvitation } from "@/lib/saas/forms";
import { serverClient } from "@/lib/saas/supabase";
import { enquiryFields, type EnquiryFieldName, type EnquiryKind, type EnquiryState } from "./enquiry-fields";

const unavailable = "This form is unavailable right now. Please try again later.";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readableDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function submitEnquiry(kind: EnquiryKind, _state: EnquiryState, form: FormData): Promise<EnquiryState> {
  if (!supabaseConfig() || (kind !== "demo" && kind !== "contact")) return { status: "error", message: unavailable };
  if (formText(form, "website")) return { status: "success" };

  const values: Partial<Record<EnquiryFieldName, string>> = {};
  const fields: NonNullable<EnquiryState["fields"]> = {};
  for (const field of enquiryFields[kind]) {
    const value = formText(form, field.name);
    if (field.required && !value) {
      fields[field.name] = "Enter " + field.label.toLowerCase() + ".";
    } else if (field.minLength && value.length < field.minLength) {
      fields[field.name] = "Use at least " + field.minLength + " characters.";
    } else if (field.maxLength && value.length > field.maxLength) {
      fields[field.name] = "Use " + field.maxLength + " characters or fewer.";
    } else if (field.type === "email" && value && !emailPattern.test(value)) {
      fields[field.name] = "Enter a valid work email.";
    } else if (field.type === "tel" && value && value.replace(/\D/g, "").length < 7) {
      fields[field.name] = "Enter a valid phone number.";
    } else if (field.type === "date" && value && (!readableDate(value) || value < new Date().toISOString().slice(0, 10))) {
      fields[field.name] = "Choose today or a future date.";
    }
    values[field.name] = value;
  }
  if (Object.keys(fields).length) return { status: "error", message: "Check the highlighted fields.", fields };

  try {
    const client = await serverClient();
    const { data, error } = await client.rpc("submit_website_lead", {
      p_kind: kind,
      p_full_name: values.full_name ?? "",
      p_company_name: values.company_name ?? "",
      p_work_email: values.work_email?.toLowerCase() ?? "",
      p_phone: values.phone || null,
      p_job_title: values.job_title || null,
      p_preferred_date: values.preferred_date || null,
      p_message: values.message || null,
    });
    if (error?.code === "PT429") return { status: "error", message: "Too many requests. Please try again later." };
    if (error || typeof data !== "string" || !data) return { status: "error", message: unavailable };
  } catch {
    return { status: "error", message: unavailable };
  }
  return { status: "success" };
}

export async function continueWithInvitation(form: FormData) {
  const input = formText(form, "invitation");
  if (isInvitation(input)) redirect("/join/" + input);
  if (input.length <= 500) {
    let url: URL | undefined;
    try {
      url = new URL(input, "https://flowgrithm.invalid");
    } catch {
      // Invalid URLs are handled with the same message as invalid codes.
    }
    const path = url?.pathname.match(/^\/join\/([a-zA-Z0-9_-]+)\/?$/);
    if (url && (url.protocol === "https:" || url.protocol === "http:") && path && isInvitation(path[1])) {
      redirect("/join/" + path[1]);
    }
  }
  redirect("/join?error=invitation");
}
