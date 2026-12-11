import type { NextConfig } from 'next';

const apiInternalHost = process.env.API_INTERNAL_HOST;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (!apiInternalHost) return [];

    return [
      {
        source: '/api/:path*',
        destination: `http://${apiInternalHost}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
