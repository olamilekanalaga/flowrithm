import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { sessionCookieOptions, supabaseConfig } from "./config";

export async function serverClient() {
  const config = supabaseConfig();
  if (!config) throw new Error("Flowgrithm has no configured Supabase connection.");
  const jar = await cookies();

  return createServerClient(config.url, config.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (entries) => {
        try {
          entries.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // The proxy refreshes cookies for Server Components.
        }
      },
    },
  });
}
