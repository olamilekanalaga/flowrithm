"use server";

import { redirect } from "next/navigation";
import { requireUser } from "./access";
import { appOrigin, supabaseConfig } from "./config";
import { authPath, employeeRoles, formText, safeNext } from "./forms";
import { isRegistrationReview, registrationReviewWorkspacePath } from "./guided-review";
import { clearInvitationCode, lookupInvitation, parseInvitation, redeemStoredInvitation, storedInvitationCode, storeInvitationCode } from "./project-invitations";
import { serverClient, setSessionPersistence } from "./supabase";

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

function validPhone(phone: string) {
  const digits = phone.replace(/\D/g, "").length;
  return phone.length <= 40 && /^[+0-9().\s-]+$/.test(phone) && digits >= 7 && digits <= 15;
}

function companyRegistrationFields(form: FormData) {
  const name = formText(form, "company_name");
  const number = formText(form, "registration_number");
  const fullName = formText(form, "full_name");
  const phone = formText(form, "phone");
  const address = formText(form, "registered_address");
  const postcode = formText(form, "registered_postcode").toUpperCase().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 160 || !/^[A-Za-z0-9]{8}$/.test(number)
    || fullName.length < 2 || fullName.length > 120 || !validPhone(phone)
    || address.length < 5 || address.length > 500 || !/^[A-Z0-9][A-Z0-9 -]{1,14}[A-Z0-9]$/.test(postcode)) {
    return null;
  }
  return { name, number, fullName, phone, address, postcode };
}

export type SignInState = {
  email: string;
  attempt: number;
  keepSignedIn: boolean;
  error?: "configuration" | "credentials" | "unverified";
};

export async function signIn(previous: SignInState, form: FormData): Promise<SignInState> {
  const next = isRegistrationReview() ? "/app" : safeNext(formText(form, "next"));
  const keepSignedIn = form.get("keep_signed_in") === "on";
  const state = { email: formText(form, "email").slice(0, 254), attempt: previous.attempt + 1, keepSignedIn };
  if (!supabaseConfig()) return { ...state, error: "configuration" };
  const client = await serverClient({ sessionOnly: !keepSignedIn });
  const { error } = await client.auth.signInWithPassword(credentials(form));
  if (error) return { ...state, error: error.code === "email_not_confirmed" ? "unverified" : "credentials" };
  await setSessionPersistence(keepSignedIn);
  redirect(next);
}

export async function signOut() {
  const { client } = await requireUser();
  await client.auth.signOut({ scope: "local" });
  await clearInvitationCode();
  redirect("/login");
}

export async function registerCompanyAccount(form: FormData) {
  if (!supabaseConfig()) redirect("/register?error=configuration");
  const { email, password } = credentials(form);
  const fields = companyRegistrationFields(form);
  if (!fields || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !validPassword(password) || password !== form.get("confirmation")) redirect("/register?error=details");
  const { fullName, ...draft } = fields;

  const client = await serverClient();
  const { error } = await client.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: callback("/register"),
      data: { full_name: fullName, company_registration_draft: draft },
    },
  });
  if (error) redirect("/register?error=registration");
  redirect("/register?sent=1");
}

export async function submitCompanyRegistration(form: FormData) {
  const { client, user } = await requireUser();
  if (!user.email_confirmed_at) redirect("/register?error=verification");
  const fields = companyRegistrationFields(form);
  if (!fields) redirect("/register?error=details");
  const { error } = await client.rpc("submit_company_registration", {
    p_name: fields.name, p_registration_number: fields.number, p_contact_name: fields.fullName,
    p_contact_phone: fields.phone, p_registered_address: fields.address, p_registered_postcode: fields.postcode,
  });
  if (error) redirect("/register?error=company");
  if (user.user_metadata.company_registration_draft) await client.auth.updateUser({ data: { company_registration_draft: null } });
  redirect("/app");
}

export async function enterProjectInvitation(form: FormData) {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
  const code = parseInvitation(formText(form, "invitation"));
  if (!supabaseConfig()) redirect("/join?error=configuration");
  const invitation = code ? await lookupInvitation(await serverClient(), code) : null;
  if (!code || !invitation) {
    await clearInvitationCode();
    redirect("/join?error=invitation");
  }
  await storeInvitationCode(code, invitation.expires_at);
  redirect("/join");
}

export async function changeProjectInvitation() {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
  await clearInvitationCode();
  redirect("/join");
}

export async function registerEmployee(form: FormData) {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
  if (!supabaseConfig()) redirect("/join?error=configuration");
  const code = await storedInvitationCode();
  if (!code) redirect("/join?error=invitation");
  const { email, password } = credentials(form);
  const firstName = formText(form, "first_name");
  const lastName = formText(form, "last_name");
  const phone = formText(form, "phone");
  if (!firstName || firstName.length > 59 || !lastName || lastName.length > 60
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !validPhone(phone)
    || !validPassword(password) || password !== form.get("confirmation")) {
    redirect("/join?error=details");
  }

  const client = await serverClient();
  if (!await lookupInvitation(client, code)) redirect("/join?error=invitation");
  const { error } = await client.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: callback("/join"),
      data: {
        full_name: `${firstName} ${lastName}`,
        project_profile_draft: { first_name: firstName, last_name: lastName, phone },
      },
    },
  });
  if (error) redirect("/join?error=registration");
  redirect("/join?sent=1");
}

export async function joinWithProjectInvitation() {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
  const { client, user } = await requireUser();
  if (!user.email_confirmed_at) redirect("/join?error=verification");
  const projectId = await redeemStoredInvitation(client);
  if (!projectId) redirect("/join?error=redeem");
  redirect(`/app/projects/${projectId}`);
}

export async function resendApplication(applicationId: string, form: FormData) {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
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
  if (isRegistrationReview() && (requestedNext.startsWith("/join") || type === "invite")) {
    redirect(registrationReviewWorkspacePath);
  }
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
    if (user?.email_confirmed_at && details && typeof details.name === "string" && typeof details.number === "string"
      && typeof details.phone === "string" && typeof details.address === "string" && typeof details.postcode === "string"
      && typeof name === "string") {
      const { error } = await client.rpc("submit_company_registration", {
        p_name: details.name, p_registration_number: details.number, p_contact_name: name,
        p_contact_phone: details.phone, p_registered_address: details.address, p_registered_postcode: details.postcode,
      });
      if (!error) {
        await client.auth.updateUser({ data: { company_registration_draft: null } });
        redirect("/app");
      }
    }
  }
  if (requestedNext === "/join") {
    const projectId = await redeemStoredInvitation(client);
    if (projectId) redirect(`/app/projects/${projectId}`);
  }
  if (requestedNext.startsWith("/join/")) redirect(`/join#${requestedNext.slice("/join/".length)}`);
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
