import type { NextConfig } from 'next';

const apiPublicHost = process.env.API_PUBLIC_HOST;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (!apiPublicHost) return [];

    return [
      {
        source: '/api/:path*',
        destination: `https://${apiPublicHost}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
