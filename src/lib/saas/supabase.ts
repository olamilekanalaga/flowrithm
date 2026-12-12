import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authCookieOptions, browserSessionCookie, sessionCookieOptions, supabaseConfig } from "./config";

export async function serverClient({ sessionOnly }: { sessionOnly?: boolean } = {}) {
  const config = supabaseConfig();
  if (!config) throw new Error("Flowgrithm has no configured Supabase connection.");
  const jar = await cookies();
  const useBrowserSession = sessionOnly ?? jar.has(browserSessionCookie);

  return createServerClient(config.url, config.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (entries) => {
        try {
          entries.forEach(({ name, value, options }) => jar.set(name, value, authCookieOptions(options, useBrowserSession)));
        } catch {
          // The proxy refreshes cookies for Server Components.
        }
      },
    },
  });
}

export async function setSessionPersistence(keepSignedIn: boolean) {
  const jar = await cookies();
  jar.set(browserSessionCookie, keepSignedIn ? "" : "1", {
    ...sessionCookieOptions(),
    maxAge: keepSignedIn ? 0 : undefined,
  });
}
