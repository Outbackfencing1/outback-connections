/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Six shrunk photos from the staff "confirmed by phone" form. Vercel's own
  // limit on a request is 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
