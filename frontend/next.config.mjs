/** @type {import('next').NextConfig} */
const backendInternalUrl = (
  process.env.BACKEND_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_BACKEND_ORIGIN ||
  'http://127.0.0.1:5001'
).replace(/\/$/, '');
const chatbotInternalUrl = (process.env.CHATBOT_INTERNAL_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/',
          destination: `${backendInternalUrl}/`,
        },
      ],
      afterFiles: [
        {
          source: '/chat',
          destination: `${chatbotInternalUrl}/`,
        },
        {
          source: '/chat/:path*',
          destination: `${chatbotInternalUrl}/:path*`,
        },
        {
          source: '/api/:path*',
          destination: `${backendInternalUrl}/api/:path*`,
        },
        {
          source: '/static/:path*',
          destination: `${backendInternalUrl}/static/:path*`,
        },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
