import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * Party Rooms run in their own server (apps/realtime). The site passes /socket.io through to it,
 * so the browser only ever talks to the site's own address: no second domain, DNS record or
 * certificate to set up. In Docker Compose the party server is the `realtime` service.
 */
const PARTY_SERVER = (process.env.PARTY_SERVER_URL ?? 'http://realtime:4000').replace(/\/$/, '');

const config: NextConfig = {
  transpilePackages: ['@pinpoint/ui', '@pinpoint/game'],
  reactStrictMode: true,
  poweredByHeader: false,
  // a self-contained server for the Docker image (deploy/web.Dockerfile); the monorepo root is traced
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // Socket.IO asks for /socket.io/?EIO=...: keep that trailing slash instead of redirecting it away
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // the bare path first: the catch-all below would drop its trailing slash, which Socket.IO needs
      { source: '/socket.io/', destination: `${PARTY_SERVER}/socket.io/` },
      { source: '/socket.io/:path+', destination: `${PARTY_SERVER}/socket.io/:path+` },
    ];
  },
};

export default config;
