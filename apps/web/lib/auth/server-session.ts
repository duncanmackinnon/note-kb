import { cookies, headers } from "next/headers";

import {
  SESSION_COOKIE_NAME,
  SESSION_TOKEN_HEADER_NAME,
  type SessionPayload,
  verifySessionToken,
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

function toResolvedSession(verified: SessionPayload): ResolvedWorkspaceSession {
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

export async function resolveRequestSession(): Promise<ResolvedWorkspaceSession> {
  try {
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verifiedCookie = await verifySessionToken(cookieToken);
    if (verifiedCookie) {
      return toResolvedSession(verifiedCookie);
    }

    const headerStore = await headers();
    const headerToken = headerStore.get(SESSION_TOKEN_HEADER_NAME);
    const verifiedHeader = await verifySessionToken(headerToken);
    if (verifiedHeader) {
      return toResolvedSession(verifiedHeader);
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
