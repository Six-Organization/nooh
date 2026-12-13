import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build mandiri (.next/standalone) untuk deploy ke VPS via GitHub Actions.
  // Tidak mengganggu deploy Vercel.
  output: "standalone",
};

export default nextConfig;
