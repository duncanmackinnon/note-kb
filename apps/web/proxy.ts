import { type NextRequest, NextResponse } from "next/server";

import {
  createGuestWorkspaceId,
  SESSION_COOKIE_NAME,
  SESSION_USER_HEADER_NAME,
  sessionCookieOptions,
  type SessionPayload,
  signSessionToken,
  verifySessionToken,
  WORKSPACE_HEADER_NAME,
} from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  const existingToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let session = await verifySessionToken(existingToken);
  let shouldSetCookie = false;

  if (!session) {
    session = {
      workspaceId: createGuestWorkspaceId(),
      userId: null,
      email: null,
      displayName: null,
      issuedAt: Date.now(),
    };
    shouldSetCookie = true;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(WORKSPACE_HEADER_NAME, session.workspaceId);
  if (session.userId) {
    requestHeaders.set(
      SESSION_USER_HEADER_NAME,
      JSON.stringify({
        userId: session.userId,
        email: session.email,
        displayName: session.displayName,
      }),
    );
  } else {
    requestHeaders.delete(SESSION_USER_HEADER_NAME);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (shouldSetCookie) {
    const token = await signSessionToken(session satisfies SessionPayload);
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|opus|mp3|wav|ogg|webm|m4a)$).*)",
  ],
};
