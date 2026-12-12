"use server";

import { redirect } from "next/navigation";
import { requireUser } from "./access";
import { appOrigin, supabaseConfig } from "./config";
import { authPath, employeeRoles, formText, isInvitation, safeNext } from "./forms";
import { serverClient } from "./supabase";

function passwordFrom(form: FormData) {
  const value = form.get("password");
  return typeof value === "string" ? value : "";
}

function validPassword(password: string) {
  return password.length >= 12 && new TextEncoder().encode(password).length <= 72;
}

function callback(next: string) {
  return appOrigin() + authPath("/auth/confirm", { next });
}

function credentials(form: FormData) {
  return { email: formText(form, "email").toLowerCase(), password: passwordFrom(form) };
}

export type SignInState = {
  email: string;
  attempt: number;
  error?: "configuration" | "credentials" | "unverified";
};

export async function signIn(previous: SignInState, form: FormData): Promise<SignInState> {
  const next = safeNext(formText(form, "next"));
  const state = { email: formText(form, "email").slice(0, 254), attempt: previous.attempt + 1 };
  if (!supabaseConfig()) return { ...state, error: "configuration" };
  const client = await serverClient();
  const { error } = await client.auth.signInWithPassword(credentials(form));
  if (error) return { ...state, error: error.code === "email_not_confirmed" ? "unverified" : "credentials" };
  redirect(next);
}

export async function signOut() {
  const { client } = await requireUser();
  await client.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function registerCompanyAccount(form: FormData) {
  if (!supabaseConfig()) redirect("/register?error=configuration");
  const { email, password } = credentials(form);
  const fullName = formText(form, "full_name");
  const name = formText(form, "company_name");
  const number = formText(form, "registration_number");
  if (fullName.length < 2 || fullName.length > 120 || name.length < 2 || name.length > 160 || !/^[A-Za-z0-9]{8}$/.test(number) ||
    !email || !validPassword(password)) redirect("/register?error=details");

  const client = await serverClient();
  const { error } = await client.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: callback("/register"),
      data: { full_name: fullName, company_registration_draft: { name, number } },
    },
  });
  if (error) redirect("/register?error=registration");
  redirect("/register?sent=1");
}

export async function submitCompanyRegistration(form: FormData) {
  const { client, user } = await requireUser();
  if (!user.email_confirmed_at) redirect("/register?error=verification");
  const { error } = await client.rpc("submit_company_registration", {
    p_name: formText(form, "company_name"),
    p_registration_number: formText(form, "registration_number"),
    p_contact_name: formText(form, "full_name"),
  });
  if (error) redirect("/register?error=company");
  redirect("/app");
}

export async function registerEmployee(token: string, form: FormData) {
  if (!isInvitation(token)) redirect("/login");
  const destination = "/join/" + token;
  if (!supabaseConfig()) redirect(destination + "?error=configuration");
  const { email, password } = credentials(form);
  const fullName = formText(form, "full_name");
  const requestedRole = formText(form, "requested_role");
  if (!fullName || fullName.length > 120 || !email || !validPassword(password) || !Object.hasOwn(employeeRoles, requestedRole)) {
    redirect(destination + "?error=details");
  }

  const client = await serverClient();
  const { data, error: lookupError } = await client.rpc("resolve_project_invitation", { p_token: token });
  if (lookupError || !data || (Array.isArray(data) && data.length === 0)) redirect(destination + "?error=invitation");
  const { error } = await client.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: callback(destination),
      data: { full_name: fullName, requested_role_draft: requestedRole },
    },
  });
  if (error) redirect(destination + "?error=registration");
  redirect(destination + "?sent=1");
}

export async function submitEmployeeApplication(token: string, form: FormData) {
  if (!isInvitation(token)) redirect("/login");
  const destination = "/join/" + token;
  const { client } = await requireUser();
  const requestedRole = formText(form, "requested_role");
  if (!Object.hasOwn(employeeRoles, requestedRole)) redirect(destination + "?error=role");
  const { error } = await client.rpc("submit_employee_application", { p_token: token, p_requested_role: requestedRole });
  if (error) redirect(destination + "?error=application");
  redirect("/app");
}

export async function resendApplication(applicationId: string, form: FormData) {
  const { client } = await requireUser();
  const requestedRole = formText(form, "requested_role");
  if (!Object.hasOwn(employeeRoles, requestedRole)) redirect("/app?error=application");
  const { error } = await client.rpc("resubmit_employee_application", {
    p_application_id: applicationId, p_requested_role: requestedRole,
  });
  redirect(error ? "/app?error=application" : "/app");
}

export async function requestReset(form: FormData) {
  const email = formText(form, "email");
  if (supabaseConfig() && email) {
    const client = await serverClient();
    await client.auth.resetPasswordForEmail(email, { redirectTo: callback("/reset-password") });
  }
  redirect("/forgot-password?sent=1");
}

export async function confirmEmail(form: FormData) {
  if (!supabaseConfig()) redirect("/login?error=configuration");
  const requestedNext = safeNext(formText(form, "next"));
  const code = formText(form, "code");
  const token = formText(form, "token_hash");
  const type = formText(form, "type");
  const client = await serverClient();

  if (token && (type === "signup" || type === "recovery" || type === "invite" || type === "email")) {
    const { error } = await client.auth.verifyOtp({ token_hash: token, type });
    if (error) redirect("/login?error=link");
  } else if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) redirect("/login?error=link");
  } else {
    redirect("/login?error=link");
  }

  if (type === "invite" || type === "recovery") redirect("/reset-password");
  if (requestedNext === "/register") {
    const { data: { user } } = await client.auth.getUser();
    const details = user?.user_metadata.company_registration_draft;
    const name = user?.user_metadata.full_name;
    if (user?.email_confirmed_at && details && typeof details.name === "string" && typeof details.number === "string" && typeof name === "string") {
      const { error } = await client.rpc("submit_company_registration", {
        p_name: details.name, p_registration_number: details.number, p_contact_name: name,
      });
      if (!error) redirect("/app");
    }
  }
  if (requestedNext.startsWith("/join/")) {
    const { data: { user } } = await client.auth.getUser();
    const role = user?.user_metadata.requested_role_draft;
    if (user?.email_confirmed_at && typeof role === "string" && Object.hasOwn(employeeRoles, role)) {
      const { error } = await client.rpc("submit_employee_application", {
        p_token: requestedNext.slice("/join/".length), p_requested_role: role,
      });
      if (!error) redirect("/app");
    }
  }
  redirect(requestedNext);
}

export async function updatePassword(form: FormData) {
  const { client } = await requireUser();
  const password = passwordFrom(form);
  if (!validPassword(password) || form.get("confirmation") !== password) redirect("/reset-password?error=details");
  const { error } = await client.auth.updateUser({ password });
  if (error) redirect("/reset-password?error=update");
  await client.auth.signOut({ scope: "others" });
  redirect("/app");
}
