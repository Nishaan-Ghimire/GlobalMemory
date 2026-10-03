import type { NextConfig } from "next";

const portArgument = process.argv.findIndex((argument) => argument === "-p" || argument === "--port");
const requestedPort = process.env.PORT ?? (portArgument >= 0 ? process.argv[portArgument + 1] : undefined) ?? "3000";
const developmentPort = /^\d+$/.test(requestedPort) ? requestedPort : "3000";

const nextConfig: NextConfig = {
  // Dev servers and production builds must not overwrite each other's assets.
  distDir: process.env.NODE_ENV === "development" ? `.next-dev-${developmentPort}` : ".next",
  serverExternalPackages: ["@prisma/client", "prisma"],
  experimental: { serverActions: { bodySizeLimit: "1mb" } },
};

export default nextConfig;
