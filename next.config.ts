import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["nodemailer", "googleapis", "nunjucks"],
};

export default nextConfig;
