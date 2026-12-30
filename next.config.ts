import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  // Minimal, self-contained server bundle — this app is self-hosted on a
  // VPS behind Nginx (not Vercel), so `next start`'s full node_modules tree
  // isn't needed; PM2 runs the standalone server.js instead.
  output: "standalone",
  reactCompiler: true,
  // Drops the "X-Powered-By: Next.js" response header — free framework
  // fingerprinting for an attacker, no upside for anyone else.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      // Cloudflare R2 (event banners, logos, etc.) — replaces Supabase Storage.
      { protocol: "https", hostname: "cdn.myscope.lk" },
    ],
  },
  async headers() {
    // Content-Security-Policy — REPORT-ONLY, not enforced yet. Same rationale
    // as myscope-web/next.config.ts: Google Identity Services + Sentry are in
    // use here too, and Next.js's own unnonced inline hydration scripts need
    // 'unsafe-inline'. No Koko/Dialog checkout or YouTube embeds in this app,
    // so the policy is tighter. Review DevTools console violation reports
    // across the admin login flow before ever enforcing.
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://api.myscope.lk https://o4511461186732032.ingest.us.sentry.io https://accounts.google.com",
      "frame-src https://accounts.google.com",
      "form-action 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      // Routes violations to the backend so they land in the Security Center
      // event log instead of only ever showing up in a visitor's own
      // devtools console. See myscope-api/routes/cspReport.js. NEXT_PUBLIC_API_URL
      // is inconsistent across apps about whether it already includes a
      // trailing /api (this app's does, myscope-web's doesn't) — strip it
      // first so this never double-appends.
      `report-uri ${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000').replace(/\/api\/?$/, '')}/api/csp-report`,
    ].join('; ');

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
          { key: "Content-Security-Policy-Report-Only", value: csp },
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
