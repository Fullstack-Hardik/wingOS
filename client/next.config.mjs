const apiOrigin = (
  process.env.API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:4000"
)
  .trim()
  .replace(/\/+$/, "");

const isProduction = process.env.NODE_ENV === "production";
const isHttpsHost =
  Boolean(process.env.VERCEL) ||
  Boolean(process.env.RENDER) ||
  (isProduction && (process.env.NEXT_PUBLIC_APP_URL || "").startsWith("https://"));

export default {
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      { source: "/index.html", destination: "/", permanent: false },
      { source: "/studio.html", destination: "/workspace", permanent: false },
      { source: "/demo", destination: "/workspace", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), usb=(), payment=(), fullscreen=(self)",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(isHttpsHost
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};
