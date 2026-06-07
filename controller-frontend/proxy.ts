import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE } from "./lib/constants";

export function proxy(request: NextRequest) {
  const basicAuth = requireBasicAuth(request);
  if (basicAuth) return basicAuth;

  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/_next")) return NextResponse.next();

  if (!request.cookies.get(ADMIN_COOKIE)?.value) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

function requireBasicAuth(request: NextRequest) {
  const user = process.env.CONTROLLER_BASIC_AUTH_USER;
  const password = process.env.CONTROLLER_BASIC_AUTH_PASSWORD;
  if (!user || !password) return null;

  const header = request.headers.get("authorization");
  const expected = `Basic ${btoa(`${user}:${password}`)}`;
  if (header === expected) return null;

  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="Ohonik Controller"' },
  });
}

export const config = {
  matcher: ["/((?!favicon.ico).*)"],
};
