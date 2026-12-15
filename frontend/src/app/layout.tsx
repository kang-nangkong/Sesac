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
      <body className="min-h-screen bg-[#ECECEC] text-[#1A1A1A] flex items-center justify-center p-4 sm:p-8 select-none">
        {/* iPhone Style Device Mockup Frame */}
        <div className="relative w-[402px] max-w-[calc(100vw-32px)] h-[844px] max-h-[calc(100vh-64px)] rounded-[50px] border-[12px] border-[#1C1D21] bg-white shadow-[0_32px_64px_-12px_rgba(0,0,0,0.14),0_16px_32px_-8px_rgba(0,0,0,0.08),0_0_0_1px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col">
          {/* Mockup Status Bar */}
          <div className="w-full h-11 px-6 pt-3 flex items-center justify-between text-[#1A1A1A] text-[13px] font-semibold select-none z-40 bg-transparent flex-shrink-0">
            <span>9:41</span>
            <div className="flex items-center gap-1.5">
              <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
                <rect x="0" y="8" width="3" height="3" rx="0.5" />
                <rect x="4.5" y="5.5" width="3" height="5.5" rx="0.5" />
                <rect x="9" y="3" width="3" height="8" rx="0.5" />
                <rect x="13.5" y="0" width="3" height="11" rx="0.5" />
              </svg>
              <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
                <path d="M8 2.8C5.2 2.8 2.7 3.9 0.8 5.7L0 4.8C2.1 2.8 4.9 1.6 8 1.6C11.1 1.6 13.9 2.8 16 4.8L15.2 5.7C13.3 3.9 10.8 2.8 8 2.8ZM8 6.4C6.2 6.4 4.5 7.1 3.2 8.3L2.4 7.4C3.9 6 5.8 5.2 8 5.2C10.2 5.2 12.1 6 13.6 7.4L12.8 8.3C11.5 7.1 9.8 6.4 8 6.4ZM8 10C7.2 10 6.5 10.3 5.9 10.9L8 13L10.1 10.9C9.5 10.3 8.8 10 8 10Z" />
              </svg>
              <svg width="24" height="12" viewBox="0 0 24 12" fill="currentColor">
                <rect x="0.5" y="0.5" width="20" height="11" rx="3.5" fill="none" stroke="currentColor" />
                <rect x="2.5" y="2.5" width="15" height="7" rx="2" />
                <path d="M22 4.5V7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </div>

          {/* Scrollable Viewport with Transform Container to isolate fixed header */}
          <main id="mockup-scroll-container" className="w-full flex-1 overflow-y-auto overflow-x-hidden flex flex-col relative [transform:translateZ(0)]">
            {children}
          </main>

          {/* Mockup Home Indicator */}
          <div className="w-full h-5 flex items-center justify-center bg-white flex-shrink-0 z-40">
            <div className="w-32 h-1 bg-[#1A1A1A] rounded-full opacity-30"></div>
          </div>
        </div>
      </body>
    </html>
  );
}
