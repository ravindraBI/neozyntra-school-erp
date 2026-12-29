import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import {
  hasSupabaseAuthCookie,
  isSupabaseNetworkError,
  OFFLINE_SESSION_HEADER,
} from "@/lib/auth/offline";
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

function createOfflineNextResponse(
  request: NextRequest,
  sourceResponse: NextResponse
): NextResponse {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(OFFLINE_SESSION_HEADER, "1");
  const nextRes = NextResponse.next({
    request: { headers: requestHeaders },
  });
  sourceResponse.cookies.getAll().forEach((cookie) => {
    nextRes.cookies.set(cookie);
  });
  nextRes.headers.set(OFFLINE_SESSION_HEADER, "1");
  return nextRes;
}

function redirectWithCookiesAndHeader(
  request: NextRequest,
  pathname: string,
  sourceResponse: NextResponse,
  headerName: string,
  headerValue: string
): NextResponse {
  const redirectResponse = redirectWithCookies(
    request,
    pathname,
    sourceResponse
  );
  redirectResponse.headers.set(headerName, headerValue);
  return redirectResponse;
}

const PORTAL_COOKIE_NAME = "nz_portal_session";

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + "=".repeat(padLen));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function hasValidPortalCookieEdge(
  token: string | undefined
): Promise<boolean> {
  if (!token) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return false;

  const payloadB64Url = token.slice(0, dotIdx);
  const sigB64Url = token.slice(dotIdx + 1);
  if (!payloadB64Url || !sigB64Url) return false;

  const secret =
    process.env.PORTAL_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (secret) {
    try {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey(
        "raw",
        enc.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify"]
      );
      const sigBytes = base64UrlToUint8Array(sigB64Url);
      const ok = await crypto.subtle.verify(
        "HMAC",
        key,
        sigBytes as BufferSource,
        enc.encode(payloadB64Url)
      );
      if (!ok) return false;
    } catch {
      return false;
    }
  }

  try {
    const payloadBytes = base64UrlToUint8Array(payloadB64Url);
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      schoolId?: unknown;
      familyId?: unknown;
      mode?: unknown;
      exp?: unknown;
    };
    return (
      typeof parsed.schoolId === "string" &&
      typeof parsed.familyId === "string" &&
      (parsed.mode === "parent" || parsed.mode === "student") &&
      typeof parsed.exp === "number" &&
      parsed.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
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

  // Isolated Parent & Student Self-Service Portal routing (does not interfere with staff auth).
  if (matchesRoute(pathname, "/portal")) {
    if (matchesRoute(pathname, "/portal/login")) {
      return NextResponse.next();
    }
    const token = request.cookies.get(PORTAL_COOKIE_NAME)?.value;
    const valid = await hasValidPortalCookieEdge(token);
    if (!valid) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/portal/login";
      loginUrl.search = "";
      const res = NextResponse.redirect(loginUrl);
      if (token) {
        res.cookies.set(PORTAL_COOKIE_NAME, "", {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 0,
        });
      }
      return res;
    }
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

  // Strip any client-spoofed offline-session header so only middleware sets it.
  const sanitizedHeaders = new Headers(request.headers);
  sanitizedHeaders.delete(OFFLINE_SESSION_HEADER);
  let supabaseResponse = NextResponse.next({
    request: { headers: sanitizedHeaders },
  });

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
  // When online, invalid/expired tokens always redirect to /login.
  // If getUser() fails strictly due to a network/offline error on non-Super-Admin
  // routes, check for an existing Supabase auth cookie (`sb-*-auth-token` or `.0`
  // chunk) and allow navigation into the app shell so Dexie cache loads cleanly.
  let user = null as { id: string; email?: string | null } | null;
  let authNetworkFailed = false;
  let authFailure: unknown = null;

  try {
    const {
      data: { user: verifiedUser },
      error: getUserError,
    } = await supabase.auth.getUser();

    if (verifiedUser) {
      user = verifiedUser;
    } else if (getUserError) {
      authFailure = getUserError;
    }
  } catch (err) {
    authFailure = err;
  }

  if (!user && authFailure && !isSuperAdminRoute && isSupabaseNetworkError(authFailure)) {
    authNetworkFailed = true;
    const hasAuthCookie = hasSupabaseAuthCookie(request.cookies.getAll());
    if (hasAuthCookie) {
      if (isProtectedRoute) {
        return createOfflineNextResponse(request, supabaseResponse);
      }
      if (isRoot) {
        return redirectWithCookiesAndHeader(
          request,
          "/dashboard",
          supabaseResponse,
          OFFLINE_SESSION_HEADER,
          "1"
        );
      }
      return createOfflineNextResponse(request, supabaseResponse);
    }
  }

  if (!user) {
    if (isLogin) {
      return supabaseResponse;
    }
    return redirectWithCookies(request, "/login", supabaseResponse);
  }

  // Single joined query (user_profiles + schools) — zero double round-trip.
  let profile = null;
  let errorCode: string | null = null;
  let profileNetworkFailed = false;

  try {
    const result = await fetchUserProfile(
      supabase,
      user.id,
      user.email ?? null
    );
    profile = result.profile;
    errorCode = result.errorCode;
    if (!profile && result.error && isSupabaseNetworkError(result.error)) {
      profileNetworkFailed = true;
    }
  } catch (err) {
    if (isSupabaseNetworkError(err)) {
      profileNetworkFailed = true;
    } else {
      errorCode = "profile_error";
    }
  }

  if (!profile) {
    if (isLogin) {
      return supabaseResponse;
    }
    if (
      !isSuperAdminRoute &&
      (profileNetworkFailed || authNetworkFailed || errorCode === "profile_error") &&
      hasSupabaseAuthCookie(request.cookies.getAll())
    ) {
      if (isProtectedRoute) {
        return createOfflineNextResponse(request, supabaseResponse);
      }
      if (isRoot) {
        return redirectWithCookiesAndHeader(
          request,
          "/dashboard",
          supabaseResponse,
          OFFLINE_SESSION_HEADER,
          "1"
        );
      }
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
