import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "microphone=(), camera=(), payment=(), geolocation=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  distDir: process.env.BEDLINE_SMOKE === "true" ? ".next/smoke" : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/api/:path*",
        headers: [
          { key:"Content-Security-Policy", value:"default-src 'none'; frame-ancestors 'none'; base-uri 'none'" },
          { key:"X-Robots-Tag", value:"noindex, nofollow" },
        ],
      },
      { source: "/portal/:path*", headers: [{ key:"X-Robots-Tag", value:"noindex, nofollow" }] },
    ];
  },
};
export default config;
