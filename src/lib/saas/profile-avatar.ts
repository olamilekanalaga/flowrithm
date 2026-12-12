import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

export const profileAvatarBucket = "flowgrithm-profile-avatars";
const avatarVersion = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function profileAvatarUrl(userId: string, path: unknown) {
  if (userId.length !== 36 || !avatarVersion.test(userId) || typeof path !== "string" || !path.startsWith(userId + "/") || !path.endsWith(".webp")) {
    return null;
  }
  const version = path.slice(userId.length + 1, -5);
  return version.length === 36 && avatarVersion.test(version) ? "/api/profile/avatar?v=" + version : null;
}

export function profileAvatarChangesConfigured() {
  return Boolean(supabaseConfig() && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function profileAvatarWriter() {
  const database = supabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!database || !serviceKey) return null;
  const client = createClient(database.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return { client, storage: client.storage.from(profileAvatarBucket) };
}
