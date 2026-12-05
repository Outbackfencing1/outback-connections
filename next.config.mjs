/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      // The no-account job form sends up to 3 photos of 2 MB each (the browser
      // shrinks them first, so most posts are far smaller). Default is 1 MB.
      bodySizeLimit: "7mb",
    },
  },
  // Concept previews for outreach: never indexed, never leak the private URL as a referrer.
  async headers() {
    return [
      {
        source: "/preview/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};
export default nextConfig;
