import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Keep file tracing within this application even when a parent folder has
  // an unrelated package-lock.json.
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
