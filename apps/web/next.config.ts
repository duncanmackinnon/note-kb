import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "172.20.10.3"],
  transpilePackages: ["@note-kb/contracts", "@note-kb/note-schema"],
  typedRoutes: true,
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
};

export default nextConfig;
