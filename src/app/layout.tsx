import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { DM_Sans, IBM_Plex_Mono, Instrument_Serif, Noto_Serif_KR } from "next/font/google";

import { brand, displayName } from "@/config/brand";
import { assertValidEnv } from "@/config/env";
import { EnvironmentBanner } from "@/components/environment-banner";
import { Toaster } from "@/components/ui/toast";
import { isComingSoon } from "@/lib/site-mode";
import "./globals.css";

const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
  weight: "45 920",
});

const displaySerif = Noto_Serif_KR({
  variable: "--font-display-serif",
  weight: ["300", "400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

// 영문 작은 라벨·숫자 (고급 매거진 느낌)
const dmSans = DM_Sans({ variable: "--font-dm", weight: ["400", "500", "600"], subsets: ["latin"], display: "swap", preload: false });
// 영문 큰 문장 (시안의 가는 세리프)
const instrument = Instrument_Serif({ variable: "--font-instrument", weight: "400", style: ["normal", "italic"], subsets: ["latin"], display: "swap", preload: false });

// 카운트다운·시각 숫자 (자리수가 흔들리지 않는 고정폭)
const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["500", "600"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  // 공유 카드(og:image) 주소를 완전한 주소로 — 설정이 없으면 Vercel 배포 주소를 Next.js가 자동으로 씀
  ...(process.env.NEXT_PUBLIC_SITE_URL ? { metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL) } : {}),
  title: { default: displayName(), template: `%s · ${displayName()}` },
  description: brand.description,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // 아이폰 아래 막대 영역(safe-area) 값을 받으려면 필요
};

const env = assertValidEnv(process.env);

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${displaySerif.variable} ${dmSans.variable} ${instrument.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="theme-blue look flex min-h-full flex-col">
        {/* 임시 공개 모드(운영)에서는 결제 자체가 없으므로 "테스트 결제" 안내를 숨김 */}
        {!(isComingSoon() && env.NEXT_PUBLIC_APP_ENV === "production") && (
          <EnvironmentBanner
            appEnv={env.NEXT_PUBLIC_APP_ENV}
            paymentMode={env.NEXT_PUBLIC_PAYMENT_MODE}
          />
        )}
        {children}
        <Toaster />
      </body>
    </html>
  );
}
