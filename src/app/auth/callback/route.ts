import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { cleanInvite } from "@/lib/auth/social";
import { roleHome } from "@/lib/auth/role-home";
import { safeNextPath } from "@/lib/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase 기본 메일 링크(인증·비밀번호 재설정)에서 돌아오는 곳.
 * Supabase가 이메일을 확인한 뒤 일회용 code를 붙여 보내면, 서버가 로그인 세션으로 바꿉니다.
 * - 같은 브라우저: 바로 로그인 → next 로 이동
 * - 다른 브라우저(코드 교환 불가): 가입 인증은 이미 완료 → 로그인 화면 안내 / 재설정은 다시 요청 안내
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const flowParam = params.get("flow");
  const flow = flowParam === "recovery" ? "recovery" : flowParam === "social" ? "social" : "signup";
  const code = params.get("code");

  // 카카오 등 간편 로그인: 이미 회원이면 내 화면으로, 처음이면 가입 확인 화면(닉네임·약관·초대 코드)으로
  if (flow === "social") {
    if (code) {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.user) {
        const { data: profile } = await supabase.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
        const next = safeNextPath(params.get("next"), "");
        if (!profile) {
          const q = new URLSearchParams();
          const invite = cleanInvite(params.get("invite"));
          if (invite) q.set("invite", invite);
          if (next) q.set("next", next);
          redirect(`/signup/complete${q.size ? `?${q.toString()}` : ""}`);
        }
        const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
        const landing = roleHome((roleRows ?? []).map((r) => r.role as string));
        // 관리자는 2단계 인증이 필요하므로 인증 화면부터
        redirect(landing === "/admin" ? "/admin/mfa?next=%2Fadmin" : next || landing);
      }
    }
    redirect("/auth-error");
  }

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      redirect(flow === "recovery" ? "/reset-password" : safeNextPath(params.get("next")));
    }
  }
  if (flow === "signup" && !params.get("error")) redirect("/login?notice=verified");
  redirect("/auth-error");
}
