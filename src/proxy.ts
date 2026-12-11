import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Next.js 16: `proxy` menggantikan `middleware`. File ini di-root src/.
export function proxy(request: NextRequest) {
  const nrp = request.cookies.get("nrp")?.value;
  const { pathname } = request.nextUrl;

  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon");

  if (!nrp && !isPublic && (pathname === "/" || pathname.startsWith("/monitoring") || pathname.startsWith("/baca"))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (nrp && (pathname === "/" || pathname === "/login")) {
    return NextResponse.redirect(new URL("/baca", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/monitoring/:path*", "/baca/:path*"],
};
