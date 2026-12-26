/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Six shrunk photos from the staff "confirmed by phone" form. Vercel's own
  // limit on a request is 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The short addresses for the QR codes on order inserts. Temporary (307), so a
  // printed code can be pointed somewhere else later. The tags tell the Monday
  // digest which visits came from an insert.
  async redirects() {
    const insert = "utm_source=order_insert&utm_medium=qr";
    return [
      { source: "/job", destination: `/post/fencing-job?${insert}&utm_campaign=insert_job`, permanent: false },
      { source: "/fencer", destination: `/post/fencer?${insert}&utm_campaign=insert_fencer`, permanent: false },
    ];
  },
  async headers() {
    return [
      // No other site may show our pages inside its own (clickjacking). The second
      // header says the same thing to old browsers.
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      // Concept previews for outreach: never indexed, never leak the private URL as a referrer.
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
