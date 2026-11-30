/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    domains: ['images.unsplash.com', 'retrofitcanada.com'],
    // Guide photos shown with the Retrofit AI questions. next/image resizes them
    // (the originals are 3-5 MB phone photos).
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'portal.retrofitcanada.com',
        pathname: '/storage/caseStudy/**',
      },
      // Openly licensed photos (credits in public/images/retrofit-ai/CREDITS.md)
      { protocol: 'https', hostname: 'upload.wikimedia.org', pathname: '/wikipedia/commons/**' },
      { protocol: 'https', hostname: 'live.staticflickr.com', pathname: '/**' },
    ],
  },
};

export default nextConfig;
