import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITEFLOW_URL, SITEFLOW_OWNER_EMAIL, SITEFLOW_ISOLATED_PROJECT_URL } = process.env;

if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SITEFLOW_URL || !SITEFLOW_OWNER_EMAIL ||
  NEXT_PUBLIC_SUPABASE_URL !== SITEFLOW_ISOLATED_PROJECT_URL) {
  throw new Error("Set the verified isolated project URL, admin key, Flowgrithm URL and approved owner email.");
}

const origin = new URL(SITEFLOW_URL);
if (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(origin.hostname)) {
  throw new Error("The Flowgrithm URL must use HTTPS.");
}

const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const callback = new URL("/auth/confirm", origin);
callback.searchParams.set("next", "/reset-password");
const { data, error } = await supabase.auth.admin.inviteUserByEmail(SITEFLOW_OWNER_EMAIL, { redirectTo: callback.href });

if (error || !data?.user?.id) {
  process.exitCode = 1;
  console.error("Owner invitation failed.", error?.code ?? "");
} else {
  console.log("Invited Auth user ID", data.user.id);
}
