/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    // Only images served by our own Notion route may be resized.
    localPatterns: [{ pathname: '/api/notion-image/**', search: '' }],
    remotePatterns: []
  }
};

export default nextConfig;
