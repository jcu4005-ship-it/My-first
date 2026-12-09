import { NextResponse, type NextRequest } from "next/server";

import {
  NAVER_COOKIE,
  NAVER_PROFILE_URL,
  NAVER_TOKEN_URL,
  naverLoginEnabled,
  parseNaverCookie,
  parseNaverProfile,
  type NaverProfile,
} from "@/lib/auth/naver";
import { socialLandingPath } from "@/lib/auth/social-landing";
import { safeNextPath } from "@/lib/safe-redirect";
import { requestOrigin } from "@/lib/site-url";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NEEDS_EMAIL = "/login?notice=naver-email";
const EMAIL_ACCOUNT = "/login?notice=naver-existing";

async function fetchNaverProfile(code: string, state: string): Promise<NaverProfile | null> {
  const tokenRes = await fetch(NAVER_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.NAVER_CLIENT_ID!,
      client_secret: process.env.NAVER_CLIENT_SECRET!,
      code,
      state,
    }),
    cache: "no-store",
  });
  if (!tokenRes.ok) return null;
  const token = (await tokenRes.json()) as { access_token?: unknown };
  if (typeof token.access_token !== "string") return null;
  const profileRes = await fetch(NAVER_PROFILE_URL, { headers: { authorization: `Bearer ${token.access_token}` }, cache: "no-store" });
  if (!profileRes.ok) return null;
  return parseNaverProfile(await profileRes.json());
}

/**
 * 네이버에서 돌아오는 곳.
 * 1) 시작 때 저장한 state 와 같은지 확인  2) 코드를 토큰으로 바꿔 프로필(이메일) 확인
 * 3) 같은 이메일 계정이 없으면 간편 로그인 계정으로 만들고 로그인 세션 발급, 이미 있으면
 *    '네이버로 만든 계정'일 때만 로그인시킴 (이메일·비밀번호로 가입한 계정에 남이 미리 가입해 둔 경우를 막기 위함)
 */
export async function GET(request: NextRequest) {
  const origin = await requestOrigin();
  const to = (path: string) => {
    const res = NextResponse.redirect(`${origin}${path}`);
    res.cookies.set(NAVER_COOKIE, "", { path: "/auth/naver", maxAge: 0 });
    return res;
  };
  if (!naverLoginEnabled()) return to("/login");

  const params = request.nextUrl.searchParams;
  const saved = parseNaverCookie(request.cookies.get(NAVER_COOKIE)?.value);
  const code = params.get("code");
  const state = params.get("state");
  if (params.get("error") || !saved || !code || !state || state !== saved.state) return to("/auth-error");

  let profile: NaverProfile | null = null;
  try {
    profile = await fetchNaverProfile(code, state);
  } catch {
    return to("/auth-error");
  }
  if (!profile) return to(NEEDS_EMAIL);

  try {
    const admin = createSupabaseServiceClient();
    const created = await admin.auth.admin.createUser({
      email: profile.email,
      email_confirm: true,
      app_metadata: { social_provider: "naver", naver_id: profile.id },
    });
    if (created.error && created.error.code !== "email_exists") return to("/auth-error");

    const link = await admin.auth.admin.generateLink({ type: "magiclink", email: profile.email });
    const hashed = link.data?.properties?.hashed_token;
    if (link.error || !hashed) return to("/auth-error");
    if (link.data.user?.app_metadata?.social_provider !== "naver") return to(EMAIL_ACCOUNT);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: hashed });
    if (error || !data.user) return to("/auth-error");
    return to(await socialLandingPath(supabase, data.user.id, safeNextPath(saved.next, ""), saved.invite));
  } catch {
    return to("/auth-error");
  }
}
