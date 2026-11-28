import { NextResponse } from "next/server";
import { z } from "zod";

import { resolveRequestSession } from "@/lib/auth/server-session";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "@/lib/auth/session";
import { registerUserAccount } from "@/lib/repository";

const registerSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  displayName: z.string().min(1).max(120),
});

export async function POST(request: Request) {
  const parsed = registerSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid name, email address, and password (at least 8 characters)." },
      { status: 400 },
    );
  }

  try {
    const current = await resolveRequestSession();
    const created = await registerUserAccount({
      email: parsed.data.email,
      password: parsed.data.password,
      displayName: parsed.data.displayName,
      currentWorkspaceId: current.workspaceId,
    });

    const token = await signSessionToken({
      workspaceId: created.workspaceId,
      userId: created.userId,
      email: created.email,
      displayName: created.displayName,
      issuedAt: Date.now(),
    });

    const response = NextResponse.json(
      {
        data: {
          user: {
            id: created.userId,
            email: created.email,
            displayName: created.displayName,
          },
          workspaceId: created.workspaceId,
        },
      },
      { status: 201 },
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create account." },
      { status: 400 },
    );
  }
}
