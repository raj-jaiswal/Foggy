import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Keep development .env.local overrides out of the static deployment.
  env: process.env.NODE_ENV === 'production' ? {
    NEXT_PUBLIC_API_BASE: parseEnv(readFileSync('.env.production', 'utf8')).NEXT_PUBLIC_API_BASE,
  } : {},
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
