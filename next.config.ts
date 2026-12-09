import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // globalNotFound: src/app/global-not-found.tsx -> out/404.html (no top-level root layout).
  // NIFKIT_BUILD_CPUS sets how many workers generate the ~38k static pages (memory bound: about 2-3 GB each).
  experimental: {
    globalNotFound: true,
    ...(process.env.NIFKIT_BUILD_CPUS ? { cpus: Number(process.env.NIFKIT_BUILD_CPUS), webpackMemoryOptimizations: true } : {}),
  },
  webpack(cfg, { isServer, webpack }) {
    if (!isServer) {
      // Some browser libraries (e.g. pptxgenjs) carry Node-only branches that import "node:fs" and friends.
      // Strip the scheme so the fallbacks below apply, and stub those modules out of the browser bundle.
      cfg.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:/, (r: { request: string }) => (r.request = r.request.replace(/^node:/, ""))));
      cfg.resolve.fallback = { ...cfg.resolve.fallback, fs: false, path: false, os: false, https: false, http: false, url: false, stream: false, zlib: false, crypto: false };
    }
    return cfg;
  },
};

export default config;
