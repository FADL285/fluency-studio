import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Local Demo Mode runs PGlite (Postgres in WASM) in-process; load it from node_modules
  // instead of bundling, and ship the SQL migrations it applies on start.
  serverExternalPackages: ["@electric-sql/pglite", "@electric-sql/pglite-pgvector"],
  outputFileTracingIncludes: { "/**": ["./migrations/**/*"] },
  experimental: {
    // Reuse a visited page's server payload for 5 min (the session cookie cache's age), so
    // switching tabs does not wait on a serverless round trip or a cold database. Pages here
    // are mostly shells; live data comes from the client query cache, and API calls still
    // check the session (a 401 sends the shell to login). Writes that change server-rendered
    // props call router.refresh(), which drops this cache.
    staleTimes: { dynamic: 300 },
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "i.ytimg.com" },
      { protocol: "https", hostname: "img.youtube.com" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=()",
          },
        ],
      },
      {
        source: "/signup",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
