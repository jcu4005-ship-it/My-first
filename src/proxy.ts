import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { comingSoonRoute, isComingSoon } from "@/lib/site-mode";

/**
 * 요청 전처리 (Next.js 16의 proxy = 이전 middleware)
 * 1) Supabase 로그인 세션 갱신(쿠키)
 * 2) 화면을 그리기 전에 접근 권한·대상 존재 여부를 확인해 정확한 HTTP 상태를 돌려줍니다.
 *    - 비로그인 보호 경로 → 로그인 화면(307)
 *    - 권한 없음 → 403 (/denied 화면)
 *    - 없거나 비공개인 프로그램·메이트, 내 것이 아닌 관리 화면 → 404
 *    화면(guards.ts)과 DB(RLS·함수)의 권한 검사는 그대로 유지됩니다(다중 방어).
 */
const PROTECTED_PREFIXES = ["/me", "/host", "/admin", "/reset-password", "/checkout", "/become-a-host/apply", "/provider", "/help/contact"]; // /hosts(공개 프로필)는 제외
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function under(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  // 임시 공개 모드(SITE_MODE=coming_soon): 열어 둔 화면만 보여 주고 나머지는 소개 페이지로
  if (isComingSoon()) {
    const decision = comingSoonRoute(request.nextUrl.pathname, { databaseConfigured: Boolean(url && key) });
    if (decision.kind === "rewrite") return NextResponse.rewrite(new URL(decision.to, request.url));
    if (decision.kind === "redirect") return NextResponse.redirect(new URL(decision.to, request.url));
  }
  let response = NextResponse.next({ request });
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const { pathname, search } = request.nextUrl;

  /** 갱신된 세션 쿠키를 유지한 채 다른 응답으로 바꿈 */
  const carry = (res: NextResponse) => {
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return res;
  };
  const deny = () => carry(NextResponse.rewrite(new URL("/denied", request.url)));
  const missing = () => carry(NextResponse.rewrite(new URL("/__not-found", request.url)));
  // DB가 잠깐 응답하지 않을 때 "없는 페이지(404)"나 "권한 없음(403)"으로 오해시키지 않고, 잠시 뒤 다시 시도하도록 안내
  const unavailable = () =>
    carry(
      new NextResponse("잠시 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "30", "Cache-Control": "no-store" },
      }),
    );

  // ---- 공개 상세: 없거나 비공개면 404 ----
  const seg = pathname.split("/").filter(Boolean);
  if (seg[0] === "meetups" && seg.length === 2) {
    if (!UUID.test(seg[1])) return missing();
    const { data: m, error } = await supabase.from("meetups").select("id").eq("id", seg[1]).eq("status", "published").maybeSingle();
    if (error) return response; // 조회 실패는 "없음"이 아님 → 화면의 오류 안내에 맡김
    return m ? response : missing();
  }
  if (seg[0] === "hosts" && seg.length === 2) {
    // /hosts/[slug] (예전 주소 /hosts/[사용자 id]도 허용 → 화면에서 slug 주소로 연결)
    const isId = UUID.test(seg[1]);
    if (!isId && !/^[a-z0-9][a-z0-9-]{1,40}[a-z0-9]$/.test(seg[1])) return missing();
    const { data: h, error: hostError } = await supabase
      .from("host_profiles")
      .select("user_id")
      .eq(isId ? "user_id" : "slug", seg[1])
      .eq("status", "approved")
      .maybeSingle();
    if (hostError) return response;
    return h ? response : missing();
  }

  // /products/[주소]: 승인·활성·사업자 확인된 상품만 열린다 (심사 대기·보관·판매 중지·없는 주소는 404)
  if (seg[0] === "products" && seg.length === 2) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(seg[1])) return missing();
    const { data: product, error } = await supabase.rpc("public_get_product", { p_slug: seg[1] });
    if (error) return response; // 조회 실패는 "없음"이 아님 → 화면의 오류 안내에 맡김
    return product ? response : missing();
  }

  // /providers/[주소]: 입점 확인된 사업자만 열린다 (없거나 확인 전이면 404)
  if (seg[0] === "providers" && seg.length === 2) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(seg[1])) return missing();
    const { data: prov, error } = await supabase.rpc("public_get_provider", { p_slug: seg[1] });
    if (error) return response;
    return prov ? response : missing();
  }

  if (seg[0] === "journal" && seg.length === 2) {
    if (!/^[a-z0-9][a-z0-9-]{1,40}[a-z0-9]$/.test(seg[1])) return missing();
    const { data: c, error } = await supabase.from("contents").select("id").eq("slug", seg[1]).eq("status", "published").maybeSingle();
    if (error) return response;
    return c ? response : missing();
  }

  if (!PROTECTED_PREFIXES.some((p) => under(pathname, p))) return response;

  // ---- 로그인 필요 ----
  if (!claims) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(pathname + search)}`;
    return carry(NextResponse.redirect(loginUrl));
  }

  // ---- 내 문의: 본인 문의만 (없거나 남의 문의면 404) ----
  if (seg[0] === "me" && seg[1] === "support" && seg.length === 3) {
    if (!UUID.test(seg[2])) return missing();
    const { data: t, error } = await supabase.from("support_tickets").select("id").eq("id", seg[2]).eq("user_id", claims.sub).maybeSingle();
    if (error) return unavailable();
    return t ? response : missing();
  }

  const needsRole = under(pathname, "/admin") || under(pathname, "/host/meetups") || under(pathname, "/host/contents");
  if (!needsRole && !(seg[0] === "checkout" && seg.length === 2)) return response;

  const [{ data: profile, error: profileError }, { data: roleRows, error: rolesError }] = await Promise.all([
    supabase.from("profiles").select("status").eq("id", claims.sub).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", claims.sub),
  ]);
  if (profileError || rolesError) return unavailable();
  const active = profile?.status === "active";
  const roles = new Set((roleRows ?? []).map((r) => r.role as string));

  // ---- 관리자: 역할 + 2단계 인증 ----
  if (under(pathname, "/admin")) {
    if (!active || !roles.has("admin")) return deny();
    if (pathname !== "/admin/mfa" && claims.aal !== "aal2") {
      const mfa = request.nextUrl.clone();
      mfa.pathname = "/admin/mfa";
      mfa.search = `?next=${encodeURIComponent(pathname + search)}`;
      return carry(NextResponse.redirect(mfa));
    }
    // 문의 답변 화면: 없는 문의면 404 (RLS: 관리자 2단계 인증만 조회)
    if (seg[1] === "support" && seg.length === 3) {
      if (!UUID.test(seg[2])) return missing();
      const { data: t, error } = await supabase.from("support_tickets").select("id").eq("id", seg[2]).maybeSingle();
      if (error) return unavailable();
      if (!t) return missing();
    }
    return response;
  }

  // ---- 메이트 프로그램 관리: 메이트 역할 + 본인 프로그램 ----
  if (under(pathname, "/host/meetups")) {
    if (!active || !roles.has("host")) return deny();
    if (seg.length >= 3 && seg[2] !== "new") {
      if (!UUID.test(seg[2])) return missing();
      const { data: m, error } = await supabase.from("meetups").select("id").eq("id", seg[2]).eq("host_id", claims.sub).maybeSingle();
      if (error) return unavailable();
      if (!m) return missing();
    }
    return response;
  }

  // ---- 메이트 콘텐츠 관리: 메이트 역할 + 본인 글 ----
  if (under(pathname, "/host/contents")) {
    if (!active || !roles.has("host")) return deny();
    if (seg.length >= 3 && seg[2] !== "new") {
      if (!UUID.test(seg[2])) return missing();
      const { data: c, error } = await supabase.from("contents").select("id").eq("id", seg[2]).eq("author_id", claims.sub).maybeSingle();
      if (error) return unavailable();
      if (!c) return missing();
    }
    return response;
  }

  // ---- 결제 화면: 본인 신청 ----
  if (seg[0] === "checkout") {
    if (!UUID.test(seg[1])) return missing();
    const { data: b, error } = await supabase.from("bookings").select("id").eq("id", seg[1]).eq("user_id", claims.sub).maybeSingle();
    if (error) return unavailable();
    return b ? response : missing();
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|api/health|icon.svg|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)",
  ],
};
