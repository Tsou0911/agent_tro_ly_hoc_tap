/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ["pdf-parse", "mammoth"],
  poweredByHeader: false,
  // Otherwise `next dev` writes its own instructions into AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default config;
