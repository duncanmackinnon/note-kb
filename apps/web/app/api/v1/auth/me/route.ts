import { NextResponse } from "next/server";

import { resolveRequestSession } from "@/lib/auth/server-session";
import { isPostgresCloudMode } from "@/lib/store/postgres-store";

export async function GET() {
  const session = await resolveRequestSession();
  return NextResponse.json({
    data: {
      user: session.user,
      workspaceId: session.workspaceId,
      storageMode: isPostgresCloudMode() ? "postgres" : "local",
    },
  });
}
