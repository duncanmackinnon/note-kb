import { cookies, headers } from "next/headers";

import {
  SESSION_COOKIE_NAME,
  SESSION_USER_HEADER_NAME,
  type SessionPayload,
  verifySessionToken,
  WORKSPACE_HEADER_NAME,
} from "./session";

export type ResolvedWorkspaceSession = {
  workspaceId: string;
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
  } | null;
  fromRequest: boolean;
};

export const DEFAULT_LOCAL_WORKSPACE_ID = "ws-local-notebook";

export async function resolveRequestSession(): Promise<ResolvedWorkspaceSession> {
  try {
    const headerStore = await headers();
    const headerWorkspaceId = headerStore.get(WORKSPACE_HEADER_NAME);
    const headerUserRaw = headerStore.get(SESSION_USER_HEADER_NAME);
    if (headerWorkspaceId) {
      let user: ResolvedWorkspaceSession["user"] = null;
      if (headerUserRaw) {
        try {
          const parsed = JSON.parse(headerUserRaw) as {
            userId?: string;
            email?: string | null;
            displayName?: string | null;
          };
          if (parsed.userId) {
            user = {
              id: parsed.userId,
              email: parsed.email ?? null,
              displayName: parsed.displayName ?? null,
            };
          }
        } catch {
          user = null;
        }
      }
      return {
        workspaceId: headerWorkspaceId,
        user,
        fromRequest: true,
      };
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verified: SessionPayload | null = await verifySessionToken(token);
    if (verified) {
      return {
        workspaceId: verified.workspaceId,
        user: verified.userId
          ? {
              id: verified.userId,
              email: verified.email,
              displayName: verified.displayName,
            }
          : null,
        fromRequest: true,
      };
    }
  } catch {
    // Outside a Next.js request lifecycle (e.g. Vitest unit tests)
  }

  return {
    workspaceId: DEFAULT_LOCAL_WORKSPACE_ID,
    user: null,
    fromRequest: false,
  };
}
