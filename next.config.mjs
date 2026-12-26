/** @type {import("next").NextConfig} */
const nextConfig = {
  async headers() {
    // Apply before preload requests. Legacy links can contain holdings in p.
    return [{
      source: "/:path*",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }];
  },
};

export default nextConfig;
