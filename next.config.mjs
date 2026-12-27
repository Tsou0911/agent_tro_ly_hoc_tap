/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ["pdf-parse", "mammoth"],
  poweredByHeader: false,
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
    ],
  }],
  // Otherwise `next dev` writes its own instructions into AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default config;
