import type { NextConfig } from 'next';

/**
 * The site is exported as plain files. The match server hands them out from the same
 * origin as the API and the WebSocket, so there is one URL, no CORS and no second cold start.
 */
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
};

// In development the Next server proxies API calls to the match server.
if (process.env.NODE_ENV === 'development') {
  delete config.output;
  config.rewrites = async () => [{ source: '/api/:path*', destination: `${process.env.API_ORIGIN ?? 'http://localhost:4000'}/api/:path*` }];
}

export default config;
