import type { NextConfig } from "next";

const proxyTarget = process.env.API_PROXY_TARGET?.trim();
if (proxyTarget) {
  const url = new URL(proxyTarget);
  if (url.origin !== proxyTarget.replace(/\/$/, "")) throw new Error("API_PROXY_TARGET must be an origin such as https://apmis-api.vercel.app (no path).");
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("API_PROXY_TARGET must use HTTPS in production.");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: { cpus: 1, workerThreads: true, webpackBuildWorker: false }
};

export default nextConfig;
