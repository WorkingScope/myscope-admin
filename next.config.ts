import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Drops the "X-Powered-By: Next.js" response header — free framework
  // fingerprinting for an attacker, no upside for anyone else.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Vercel already sends a baseline HSTS header; this is the same
          // directive made explicit in code (not dependent on platform
          // defaults) plus includeSubDomains/preload, which Vercel's own
          // default doesn't add.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Admin dashboard — doubly no reason to allow framing.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

// Sentry build-time wrapper — same as myscope-web. Source-map upload only
// runs when SENTRY_AUTH_TOKEN is set in the Vercel build env. Local builds
// are no-ops for that step.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  // tunnelRoute disabled — see myscope-web/next.config.ts for the reasoning.
  // Same fix applies here; admin's /monitoring also 404'd in production.
  // tunnelRoute: "/monitoring",
  sourcemaps: { disable: false, deleteSourcemapsAfterUpload: true },
  webpack: { automaticVercelMonitors: false },
});
