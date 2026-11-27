import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const nonce = randomBytes(18).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const mainPage = ["/","/en","/bn","/verify","/portal"].includes(request.nextUrl.pathname.replace(/\/$/,"") || "/");
  // Request nonces belong to dynamic pages. Canonical static pages can cache
  // their framework hydration payload alongside their independently verified data.
  const scripts = mainPage ? "'self' 'nonce-"+nonce+"' 'strict-dynamic'" : "'self' 'unsafe-inline'";
  const policy = [
    "default-src 'self'",
    "script-src "+scripts+(dev?" 'unsafe-eval'":""),
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self'"+(dev ? " ws://localhost:* ws://127.0.0.1:*" : ""),
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy",policy);
  if (mainPage) headers.set("x-nonce",nonce);
  else headers.delete("x-nonce");
  const response = NextResponse.next({request:{headers}});
  response.headers.set("Content-Security-Policy",policy);
  if (mainPage) response.headers.set("Cache-Control","private, no-store");
  return response;
}

export const config = {
  matcher:["/((?!api/|_next/|favicon.ico|openapi.json|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpe?g|webp|woff2?)$).*)"],
};
