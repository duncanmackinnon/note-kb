import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.resolve(__dirname, "../..");

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "172.20.10.3"],
  outputFileTracingRoot: repoRoot,
  transpilePackages: ["@note-kb/contracts", "@note-kb/note-schema", "@note-kb/workflow"],
  typedRoutes: true,
  turbopack: {
    root: repoRoot,
  },
};

export default nextConfig;
