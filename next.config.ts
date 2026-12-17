import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: { '/api/**/*': ['./data/seed.json'] },
};
export default nextConfig;
