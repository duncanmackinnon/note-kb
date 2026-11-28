import { NextResponse } from "next/server";
import { z } from "zod";

import { resolveRequestSession } from "@/lib/auth/server-session";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "@/lib/auth/session";
import { loginUserAccount } from "@/lib/repository";

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid email address and password." },
      { status: 400 },
    );
  }

  try {
    const current = await resolveRequestSession();
    const account = await loginUserAccount({
      email: parsed.data.email,
      password: parsed.data.password,
      currentWorkspaceId: current.workspaceId,
    });

    const token = await signSessionToken({
      workspaceId: account.workspaceId,
      userId: account.userId,
      email: account.email,
      displayName: account.displayName,
      issuedAt: Date.now(),
    });

    const response = NextResponse.json({
      data: {
        user: {
          id: account.userId,
          email: account.email,
          displayName: account.displayName,
        },
        workspaceId: account.workspaceId,
      },
    });
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sign in failed." },
      { status: 401 },
    );
  }
}
