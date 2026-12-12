import "server-only";
import type { CookieOptions } from "@supabase/ssr";

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function appOrigin() {
  const configured = process.env.SITEFLOW_URL
    ?? (process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : "http://localhost:3000");
  const url = new URL(configured);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("The Flowgrithm URL must use HTTPS.");
  }
  return url.origin;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: appOrigin().startsWith("https://"),
    sameSite: "lax" as const,
    path: "/",
  };
}

export const browserSessionCookie = "flowgrithm-browser-session";

export function authCookieOptions(options: CookieOptions, sessionOnly: boolean): CookieOptions {
  if (!sessionOnly || (options.maxAge !== undefined && options.maxAge <= 0)) return options;

  // Preserve cookie security attributes and deletion instructions on refresh.
  return { ...options, maxAge: undefined, expires: undefined };
}
