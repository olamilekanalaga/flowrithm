import "server-only";

export function walletAskTestEnabled() {
  if (process.env.FLOWGRITHM_AI_WALLET_TEST !== "1" || process.env.VERCEL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  try {
    const database = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return ["http:", "https:"].includes(database.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname);
  } catch {
    return false;
  }
}
