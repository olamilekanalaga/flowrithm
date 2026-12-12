import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, browserSessionCookie, sessionCookieOptions, supabaseConfig } from "@/lib/saas/config";
import { isRegistrationReview, isRegistrationReviewRoute, registrationReviewWorkspacePath } from "@/lib/saas/guided-review";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isRegistrationReview()) {
    const headers = { "Cache-Control": "private, no-store" };
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse("This action is unavailable here.", { status: 403, headers });
    }
    if (!isRegistrationReviewRoute(pathname)) {
      const destination = pathname === "/" ? "/register" : registrationReviewWorkspacePath;
      return NextResponse.redirect(new URL(destination, request.url), { headers });
    }
    return NextResponse.next({ request, headers });
  }

  let response = NextResponse.next({ request });
  if (pathname === "/review" || pathname.startsWith("/review/") || /\.(?:svg|png|jpg|jpeg|gif|webp)$/.test(pathname)) {
    return response;
  }
  const config = supabaseConfig();
  if (!config) return response;

  const sessionOnly = request.cookies.has(browserSessionCookie);
  const supabase = createServerClient(config.url, config.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (entries, headers) => {
        entries.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        entries.forEach(({ name, value, options }) => response.cookies.set(name, value, authCookieOptions(options, sessionOnly)));
        if (headers) {
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        }
      },
    },
  });

  await supabase.auth.getUser();
  response.headers.set("Cache-Control", "private, no-store");
  // Keep the same-origin header available to native form posts before JavaScript hydrates.
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|apple-icon.png|icons/).*)"],
};
