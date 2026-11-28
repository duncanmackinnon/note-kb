import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.resolve(__dirname, "../..");
const allowedDevOrigins = [
  "127.0.0.1",
  ...(process.env.ALLOWED_DEV_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) ?? []),
];

const nextConfig: NextConfig = {
  allowedDevOrigins,
  outputFileTracingRoot: repoRoot,
  transpilePackages: ["@note-kb/contracts", "@note-kb/note-schema", "@note-kb/workflow"],
  typedRoutes: true,
  turbopack: {
    root: repoRoot,
  },
};

export default nextConfig;
