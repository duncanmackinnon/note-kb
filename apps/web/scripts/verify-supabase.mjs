import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(scriptDirectory, "..");
const repositoryRoot = path.resolve(webRoot, "../..");
const envPath = path.join(webRoot, ".env.local");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing environment file: ${filePath}`);
  }

  return Object.fromEntries(
    fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
}

function assertFile(relativePath, expectedText) {
  const absolutePath = path.join(webRoot, relativePath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Missing required file: apps/web/${relativePath}`);
  }

  if (
    expectedText &&
    !fs.readFileSync(absolutePath, "utf8").includes(expectedText)
  ) {
    throw new Error(
      `apps/web/${relativePath} is missing required behavior: ${expectedText}`,
    );
  }
}

async function main() {
  const env = loadEnvFile(envPath);
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set.",
    );
  }

  assertFile("utils/supabase/client.ts", "createBrowserClient");
  assertFile("utils/supabase/server.ts", "createServerClient");
  assertFile("utils/supabase/middleware.ts", "supabase.auth.getClaims()");
  assertFile("proxy.ts", "updateSession(request)");
  assertFile("app/supabase-example/page.tsx", '.from("todos")');

  const migrationPath = path.join(
    repositoryRoot,
    "supabase/migrations/202606190005_todos_example.sql",
  );
  if (!fs.existsSync(migrationPath)) {
    throw new Error("Missing todos example migration.");
  }

  const healthResponse = await fetch(`${supabaseUrl}/auth/v1/health`, {
    headers: { apikey: supabaseKey },
  });
  if (!healthResponse.ok) {
    throw new Error(
      `Supabase Auth health check failed with HTTP ${healthResponse.status}.`,
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  const { data, error } = await supabase
    .from("todos")
    .select("id, name")
    .limit(10);

  if (error) {
    throw new Error(`Todos query failed: ${error.code} ${error.message}`);
  }

  console.log("Supabase verification passed.");
  console.log(`Auth health: HTTP ${healthResponse.status}`);
  console.log(`Todos rows readable: ${data.length}`);
  console.log("SSR clients: browser, server, and proxy helpers present");
}

main().catch((error) => {
  console.error(`Supabase verification failed: ${error.message}`);
  process.exitCode = 1;
});
