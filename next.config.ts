import type { NextConfig } from 'next';
import { withFimo } from 'fimo-next/config';

const nextConfig: NextConfig = {
  agentRules: false,
};

export default withFimo(nextConfig);
