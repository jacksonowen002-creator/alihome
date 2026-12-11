import type { NextConfig } from "next";

/**
 * Where the Alihome API runs. The site forwards /v1/* and /realtime to it, so the browser only ever talks
 * to the site's own (HTTPS) address: no mixed content, no CORS, and the sign-in cookie stays first-party.
 * On Vercel it defaults to the staging API; locally set API_ORIGIN (and NEXT_PUBLIC_API_MODE=live) to use one.
 */
const STAGING_API = "http://200.234.46.77:4100";
const API_ORIGIN = process.env.API_ORIGIN || (process.env.VERCEL ? STAGING_API : "");
/** live = real accounts and data from the API; anything else = the built-in demo data. */
const API_MODE = process.env.NEXT_PUBLIC_API_MODE || (API_ORIGIN ? "live" : "demo");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_API_MODE: API_MODE },
  async rewrites() {
    if (!API_ORIGIN) return [];
    return [
      { source: "/v1/:path*", destination: `${API_ORIGIN}/v1/:path*` },
      { source: "/realtime", destination: `${API_ORIGIN}/realtime` },
      // API docs and progress report (served by the staging API only).
      { source: "/docs", destination: `${API_ORIGIN}/docs` },
      { source: "/docs/:path*", destination: `${API_ORIGIN}/docs/:path*` },
    ];
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 828, 1080, 1440, 1920, 2880],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/(design|brand|fonts)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
