/**
 * 네이버 간편 로그인 (서버가 직접 처리)
 * Supabase 기본 제공 로그인에 네이버가 없어서, 네이버 인증 → 서버가 프로필 확인 → 같은 서버가 로그인 세션 발급 순서로 처리합니다.
 * 켜는 조건: NEXT_PUBLIC_NAVER_LOGIN=on + NAVER_CLIENT_ID + NAVER_CLIENT_SECRET (비밀값은 Vercel 환경변수에만 보관)
 */
export const NAVER_COOKIE = "naver_oauth";
export const NAVER_AUTHORIZE_URL = "https://nid.naver.com/oauth2.0/authorize";
export const NAVER_TOKEN_URL = "https://nid.naver.com/oauth2.0/token";
export const NAVER_PROFILE_URL = "https://openapi.naver.com/v1/nid/me";

export const naverLoginEnabled = () =>
  process.env.NEXT_PUBLIC_NAVER_LOGIN === "on" && Boolean(process.env.NAVER_CLIENT_ID) && Boolean(process.env.NAVER_CLIENT_SECRET);

/** 위조 방지용 일회용 값 (로그인 시작 때 쿠키에 넣고, 돌아올 때 같은 값인지 확인) */
export function newOAuthState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function buildNaverAuthorizeUrl(p: { clientId: string; redirectUri: string; state: string }): string {
  const q = new URLSearchParams({ response_type: "code", client_id: p.clientId, redirect_uri: p.redirectUri, state: p.state });
  return `${NAVER_AUTHORIZE_URL}?${q.toString()}`;
}

export type NaverProfile = { id: string; email: string };

/** 네이버 프로필 응답에서 필요한 값만 꺼냄. 이메일이 없으면(동의 안 함) null */
export function parseNaverProfile(json: unknown): NaverProfile | null {
  if (typeof json !== "object" || json === null) return null;
  const root = json as { resultcode?: unknown; response?: unknown };
  if (root.resultcode !== "00" || typeof root.response !== "object" || root.response === null) return null;
  const r = root.response as { id?: unknown; email?: unknown };
  if (typeof r.id !== "string" || r.id === "") return null;
  if (typeof r.email !== "string") return null;
  const email = r.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return null;
  return { id: r.id, email };
}

export type NaverCookie = { state: string; next: string; invite: string };

export function parseNaverCookie(raw: string | undefined): NaverCookie | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<NaverCookie>;
    if (typeof v.state !== "string" || !/^[0-9a-f]{48}$/.test(v.state)) return null;
    return { state: v.state, next: typeof v.next === "string" ? v.next : "", invite: typeof v.invite === "string" ? v.invite : "" };
  } catch {
    return null;
  }
}
