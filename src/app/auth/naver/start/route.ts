import { NextResponse, type NextRequest } from "next/server";

import { buildNaverAuthorizeUrl, naverLoginEnabled, NAVER_COOKIE, newOAuthState } from "@/lib/auth/naver";
import { cleanInvite } from "@/lib/auth/social";
import { safeNextPath } from "@/lib/safe-redirect";
import { requestOrigin } from "@/lib/site-url";

/** 네이버 로그인 시작: 위조 방지 값(state)을 쿠키에 넣고 네이버 로그인 화면으로 보냄 */
export async function GET(request: NextRequest) {
  const origin = await requestOrigin();
  if (!naverLoginEnabled()) return NextResponse.redirect(`${origin}/login`);
  const params = request.nextUrl.searchParams;
  const state = newOAuthState();
  const res = NextResponse.redirect(
    buildNaverAuthorizeUrl({ clientId: process.env.NAVER_CLIENT_ID!, redirectUri: `${origin}/auth/naver/callback`, state }),
  );
  res.cookies.set(NAVER_COOKIE, JSON.stringify({ state, next: safeNextPath(params.get("next"), ""), invite: cleanInvite(params.get("invite")) }), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/auth/naver",
    maxAge: 600,
  });
  return res;
}
