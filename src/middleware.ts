import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { canAccessDashboardPath } from "@/lib/auth/rbac";
import { resolveHomePath } from "@/lib/auth/routing";

function matchesRoute(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function redirectWithCookies(
  request: NextRequest,
  pathname: string,
  sourceResponse: NextResponse,
  queryParams?: Record<string, string>
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";

  if (queryParams) {
    for (const [key, value] of Object.entries(queryParams)) {
      url.searchParams.set(key, value);
    }
  }

  const redirectResponse = NextResponse.redirect(url);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  return redirectResponse;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Explicitly allow public download, APIs (verified in route handlers),
  // static assets, and Android TWA / PWA verification endpoints.
  if (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    matchesRoute(pathname, "/download") ||
    pathname.startsWith("/.well-known/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js" ||
    pathname.startsWith("/icons/")
  ) {
    return NextResponse.next();
  }

  const isRoot = pathname === "/";
  const isLogin = matchesRoute(pathname, "/login");
  const isSuperAdminRoute = matchesRoute(pathname, "/super-admin");
  const isDashboardRoute = matchesRoute(pathname, "/dashboard");
  const isTeacherRoute = matchesRoute(pathname, "/teacher");
  const isLockedRoute = matchesRoute(pathname, "/subscription-locked");
  const isProtectedRoute =
    isSuperAdminRoute || isDashboardRoute || isTeacherRoute || isLockedRoute;

  if (!isRoot && !isLogin && !isProtectedRoute) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  if (!isSupabaseConfigured()) {
    if (isLogin) {
      return supabaseResponse;
    }
    return redirectWithCookies(request, "/login", supabaseResponse, {
      error: "config_missing",
    });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Verify session JWT with Supabase Auth and refresh cookies.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isLogin) {
      return supabaseResponse;
    }
    return redirectWithCookies(request, "/login", supabaseResponse);
  }

  // Single joined query (user_profiles + schools) — zero double round-trip.
  const { profile, errorCode } = await fetchUserProfile(
    supabase,
    user.id,
    user.email ?? null
  );

  if (!profile) {
    if (isLogin) {
      return supabaseResponse;
    }
    return redirectWithCookies(request, "/login", supabaseResponse, {
      error: errorCode ?? "profile_error",
    });
  }

  const destination = resolveHomePath(profile);

  if (isRoot || isLogin) {
    return redirectWithCookies(request, destination, supabaseResponse);
  }

  if (isSuperAdminRoute && destination !== "/super-admin") {
    return redirectWithCookies(request, destination, supabaseResponse);
  }

  if (isDashboardRoute && destination !== "/dashboard") {
    return redirectWithCookies(request, destination, supabaseResponse);
  }

  if (
    isDashboardRoute &&
    destination === "/dashboard" &&
    !canAccessDashboardPath(profile.role, pathname)
  ) {
    return redirectWithCookies(request, "/dashboard", supabaseResponse, {
      denied: "1",
    });
  }

  if (isTeacherRoute && destination !== "/teacher") {
    return redirectWithCookies(request, destination, supabaseResponse);
  }

  if (isLockedRoute && destination !== "/subscription-locked") {
    return redirectWithCookies(request, destination, supabaseResponse);
  }

  return supabaseResponse;
}

// Exclude /api, /.well-known/*, /download, static assets, fonts, manifest/sw, and images.
export const config = {
  matcher: [
    "/((?!api(?:/|$)|\\.well-known/|download(?:/|$)|_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|sw\\.js|manifest\\.webmanifest|manifest\\.json|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|css|js|map)$).*)",
  ],
};
