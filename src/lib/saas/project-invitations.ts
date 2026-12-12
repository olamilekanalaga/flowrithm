import "server-only";

import { cookies } from "next/headers";
import { sessionCookieOptions } from "./config";
import { isInvitation } from "./forms";
import { serverClient } from "./supabase";

const cookieName = "flowgrithm_project_invitation";

export type Invitation = {
  project_id: string;
  project_name: string;
  company_name: string;
  requested_role: string;
  expires_at: string;
};

type Supabase = Awaited<ReturnType<typeof serverClient>>;

export function parseInvitation(input: string) {
  if (isInvitation(input)) return input;
  if (input.length > 500) return null;
  try {
    const url = new URL(input, "https://flowgrithm.invalid");
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const code = /^\/join\/?$/.test(url.pathname)
      ? url.hash.slice(1)
      : url.pathname.match(/^\/join\/([0-9a-f]+)\/?$/)?.[1];
    return code && isInvitation(code) ? code : null;
  } catch {
    return null;
  }
}

export async function storedInvitationCode() {
  const code = (await cookies()).get(cookieName)?.value;
  return code && isInvitation(code) ? code : null;
}

export async function storeInvitationCode(code: string, expiresAt: string) {
  const maxAge = Math.min(2 * 60 * 60, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000));
  if (maxAge > 0) (await cookies()).set(cookieName, code, { ...sessionCookieOptions(), maxAge });
}

export async function clearInvitationCode() {
  (await cookies()).set(cookieName, "", { ...sessionCookieOptions(), maxAge: 0 });
}

export async function lookupInvitation(client: Supabase, code: string) {
  const { data, error } = await client.rpc("resolve_project_invitation", { p_token: code });
  return !error && Array.isArray(data) && data.length ? data[0] as Invitation : null;
}

export async function redeemStoredInvitation(client: Supabase) {
  const code = await storedInvitationCode();
  if (!code) return null;
  const { data, error } = await client.rpc("redeem_project_invitation", { p_token: code });
  const result = Array.isArray(data) ? data[0] : null;
  if (error || (result?.outcome !== "joined" && result?.outcome !== "existing_access") || typeof result.project_id !== "string") return null;

  await clearInvitationCode();
  if (result.outcome === "joined") await client.auth.updateUser({ data: { project_profile_draft: null } });
  return result.project_id as string;
}
