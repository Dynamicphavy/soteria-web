import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // node-postgres and PGlite are Node-native and must not be bundled.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
};

export default nextConfig;
