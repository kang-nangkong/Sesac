import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '하루 (HARU) - 건강검진 결과 요약',
  description: '건강검진 결과의 주의 항목을 쉽게 이해하고 다음 행동을 판단하도록 돕는 건강 서비스',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"
        />
      </head>
      <body className="min-h-screen bg-[#F2F4F6] text-[#1A1A1A] flex flex-col items-center">
        <main className="w-full max-w-[480px] min-h-screen bg-white shadow-sm flex flex-col relative">
          {children}
        </main>
      </body>
    </html>
  );
}
