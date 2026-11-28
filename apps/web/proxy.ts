import { type NextRequest, NextResponse } from "next/server";

import {
  createGuestWorkspaceId,
  SESSION_COOKIE_NAME,
  SESSION_TOKEN_HEADER_NAME,
  sessionCookieOptions,
  type SessionPayload,
  signSessionToken,
  verifySessionToken,
} from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  const existingToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const verified = await verifySessionToken(existingToken);

  let signedToken: string;
  let shouldSetCookie = false;

  if (verified && existingToken) {
    signedToken = existingToken;
  } else {
    const guestSession: SessionPayload = {
      workspaceId: createGuestWorkspaceId(),
      userId: null,
      email: null,
      displayName: null,
      issuedAt: Date.now(),
    };
    signedToken = await signSessionToken(guestSession);
    shouldSetCookie = true;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(SESSION_TOKEN_HEADER_NAME);
  requestHeaders.set(SESSION_TOKEN_HEADER_NAME, signedToken);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (shouldSetCookie) {
    response.cookies.set(SESSION_COOKIE_NAME, signedToken, sessionCookieOptions());
  }

  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|opus|mp3|wav|ogg|webm|m4a)$).*)",
  ],
};
