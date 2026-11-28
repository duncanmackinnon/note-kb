import { NextResponse } from "next/server";

import {
  createGuestWorkspaceId,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "@/lib/auth/session";

export async function POST() {
  const freshWorkspaceId = createGuestWorkspaceId();
  const token = await signSessionToken({
    workspaceId: freshWorkspaceId,
    userId: null,
    email: null,
    displayName: null,
    issuedAt: Date.now(),
  });

  const response = NextResponse.json({
    data: {
      user: null,
      workspaceId: freshWorkspaceId,
    },
  });
  response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  return response;
}
