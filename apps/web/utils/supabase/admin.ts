import "server-only";

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

function readRootDevelopmentEnv(name: string) {
  if (process.env.NODE_ENV === "production") return undefined;

  for (const candidate of [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
  ]) {
    try {
      const contents = readFileSync(candidate, "utf8");
      const line = contents
        .split(/\r?\n/)
        .find((entry) => entry.startsWith(`${name}=`));
      const value = line?.slice(name.length + 1).trim();
      if (value) return value;
    } catch {
      // Try the next monorepo-relative location.
    }
  }
  return undefined;
}

function serverEnvironment(name: string) {
  return process.env[name] || readRootDevelopmentEnv(name);
}

export function createAdminClient() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || serverEnvironment("SUPABASE_URL");
  const serviceRoleKey = serverEnvironment("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceRoleKey) {
    throw new Error("Supabase server credentials are not configured");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export const localDevelopmentUser = {
  email: "note-tool-local@localhost.invalid",
  password() {
    const serviceRoleKey = serverEnvironment("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceRoleKey) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is required");
    }
    return createHash("sha256")
      .update(`note-tool-local-development:${serviceRoleKey}`)
      .digest("base64url");
  },
};
