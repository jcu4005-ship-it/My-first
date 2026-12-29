import type { NextConfig } from "next";

import { assertValidEnv } from "./src/config/env";

// 빌드·개발 서버 시작 시 환경변수를 검증합니다. 잘못된 설정(실결제 모드, 운영 결제키,
// 브라우저로 노출되는 비밀키 등)이면 여기서 즉시 중단됩니다.
assertValidEnv(process.env);

/** 기본 보안 헤더 — 콘텐츠 보안 정책(CSP)은 결제 위젯 연동 단계에서 함께 정합니다. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // forbidden() — 권한 없는 화면 접근 시 403 응답
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // 사업 전환으로 없어진 예전 라운디(모임·메이트·저널·공간) 주소는 홈으로 안내한다
  async redirects() {
    const legacy = ["meetups", "hosts", "journal", "spaces", "drops", "about", "apply", "become-a-host", "for-hosts", "host", "experts", "checkout"];
    return [
      ...legacy.flatMap((name) => [
        { source: `/${name}`, destination: "/", permanent: false },
        { source: `/${name}/:path*`, destination: "/", permanent: false },
      ]),
      { source: "/packages", destination: "/plan", permanent: false },
      { source: "/saved", destination: "/me/favorites", permanent: false },
      { source: "/me/bookings", destination: "/me/reservations", permanent: false },
      { source: "/me/bookings/:path*", destination: "/me/reservations", permanent: false },
      { source: "/me/reviews", destination: "/me/reservations", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
