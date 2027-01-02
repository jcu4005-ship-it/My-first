"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { BUSINESS_INFO } from "@/config/business";
import { LEGAL_DOCUMENTS } from "@/config/legal";
import { formValue, type FormState } from "@/lib/forms";
import { roleHome } from "@/lib/auth/role-home";
import { cleanInvite, kakaoLoginEnabled } from "@/lib/auth/social";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/safe-redirect";
import { requestOrigin } from "@/lib/site-url";
import { getAppSettings } from "@/lib/settings/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  fieldErrors,
  newPasswordSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
  socialSignupSchema,
} from "@/lib/validation/auth";

const GENERIC_ERROR = "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** 회원가입 — 역할은 DB가 participant로만 부여합니다(가입 정보로 역할 지정 불가). */
export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(
    ["email", "password", "passwordConfirm", "nickname", "agreeTerms", "agreePrivacy", "confirmAge14", "agreeMarketing", "inviteCode"].map(
      (k) => [k, formValue(formData, k)],
    ),
  );
  const values = { email: raw.email, nickname: raw.nickname, inviteCode: raw.inviteCode };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error), values };
  }
  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  // 비공개 베타: 초대 코드 확인 (최종 검사·사용 처리는 DB 가입 트리거가 한 번 더)
  const settings = await getAppSettings();
  if (settings.invite_only) {
    const { data: inviteOk } = await supabase.rpc("invite_code_valid", { p_code: input.inviteCode });
    if (!inviteOk) {
      return { status: "error", fieldErrors: { inviteCode: "사용할 수 없는 초대 코드입니다. 받은 코드를 다시 확인해 주세요." }, values };
    }
  }

  const { data: available, error: availError } = await supabase.rpc("nickname_available", {
    p_nickname: input.nickname,
  });
  if (availError) return { status: "error", message: GENERIC_ERROR, values };
  if (!available) {
    return { status: "error", fieldErrors: { nickname: "이미 사용 중이거나 사용할 수 없는 닉네임입니다." }, values };
  }

  const origin = await requestOrigin();
  const next = safeNextPath(formValue(formData, "next"), "/me");
  const { data: signUpData, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      // Supabase 기본 메일 문구를 쓰는 경우 돌아올 주소
      emailRedirectTo: `${origin}/auth/callback?flow=signup&next=${encodeURIComponent(next)}`,
      data: {
        nickname: input.nickname,
        ...(settings.invite_only ? { invite_code: input.inviteCode } : {}),
        consents: {
          terms_version: LEGAL_DOCUMENTS.terms.version,
          privacy_version: LEGAL_DOCUMENTS.privacy.version,
          marketing_version: LEGAL_DOCUMENTS.marketing.version,
          age_14_plus: input.confirmAge14,
          marketing: input.agreeMarketing,
        },
      },
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return { status: "error", fieldErrors: { password: "비밀번호는 10자 이상, 영문과 숫자를 포함해야 합니다." }, values };
    }
    if (error.code === "email_address_invalid") {
      return { status: "error", fieldErrors: { email: "사용할 수 없는 이메일 주소입니다." }, values };
    }
    // 이메일 인증을 끈 설정에서는 이미 가입된 이메일이 이 오류로 돌아옴 (인증을 켠 설정에서는 이 오류가 없음)
    if (error.code === "user_already_exists") {
      return { status: "error", fieldErrors: { email: "이미 가입된 이메일입니다. 로그인하거나 비밀번호를 재설정해 주세요." }, values };
    }
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return { status: "error", message: "요청이 많습니다. 잠시 후 다시 시도해 주세요.", values };
    }
    // 메일을 보낼 수 없는 상태 (발송 서비스 미연결·장애). 다시 눌러도 낫지 않으므로 따로 알린다
    if (error.code === "email_address_not_authorized" || error.message?.includes("sending confirmation")) {
      console.error("signup mail failed", error.code ?? error.status); // 주소는 남기지 않는다
      return { status: "error", message: `지금 인증 메일을 보낼 수 없어 가입하지 못했습니다. 적은 정보는 저장되지 않았으니 나중에 다시 가입해 주세요.${BUSINESS_INFO.csEmail ? ` 문의: ${BUSINESS_INFO.csEmail}` : ""}`, values };
    }
    // 초대 코드를 확인한 사이 다른 사람이 마지막 사용 횟수를 쓴 경우 등
    if (settings.invite_only && error.message?.includes("Database error")) {
      return { status: "error", message: "가입하지 못했습니다. 초대 코드와 닉네임을 다시 확인해 주세요.", values };
    }
    // 동시에 같은 닉네임이 가입된 경우 등 DB 규칙 위반
    if (error.message?.includes("Database error")) {
      return { status: "error", fieldErrors: { nickname: "이미 사용 중이거나 사용할 수 없는 닉네임입니다." }, values };
    }
    return { status: "error", message: GENERIC_ERROR, values };
  }

  // 이메일 인증이 꺼진 설정(Supabase 'Confirm email' 끔)이면 가입 즉시 로그인 상태가 되어 바로 이동합니다.
  if (signUpData.session) redirect(next);
  // 인증이 켜진 설정: 이미 가입된 이메일이어도 같은 안내를 보여 줘 가입 여부가 드러나지 않게 합니다.
  redirect("/check-email?type=signup");
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: formValue(formData, "email") };
  const parsed = signInSchema.safeParse({ email: values.email, password: formValue(formData, "password") });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { status: "error", message: "이메일 인증을 완료한 뒤 로그인해 주세요.", values };
    }
    if (error.status === 429) return { status: "error", message: "로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.", values };
    return { status: "error", message: `이메일 또는 비밀번호가 올바르지 않습니다.${kakaoLoginEnabled() ? " 카카오로 가입했다면 카카오로 시작하기를 눌러 주세요." : ""}`, values };
  }
  // 가려던 화면(next)이 있으면 그곳으로, 없으면 내 역할의 첫 화면으로 (관리자·메이트·참가자는 서로 다른 서비스 입구)
  let landing = "/me";
  if (signedIn?.user) {
    const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", signedIn.user.id);
    landing = roleHome((roleRows ?? []).map((r) => r.role as string));
    // 방금 로그인한 세션은 2단계 인증 전(aal1)이라 관리자 화면은 항상 인증 화면을 먼저 거칩니다 → 처음부터 인증 화면으로 보내
    // (관리자 화면으로 갔다가 되돌려지는 중간 단계 없이) 주소와 화면이 어긋나지 않게 함
    if (landing === "/admin") landing = "/admin/mfa?next=%2Fadmin";
  }
  redirect(safeNextPath(formValue(formData, "next"), landing));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: formValue(formData, "email") };
  const parsed = resetRequestSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await requestOrigin()}/auth/callback?flow=recovery`,
  });
  if (error && error.status === 429) {
    return { status: "error", message: "요청이 많습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  // 가입 여부와 관계없이 같은 안내 (계정 존재 여부 노출 방지)
  redirect("/check-email?type=recovery");
}

const RESEND_WAIT = 60; // 초

/**
 * 메일 다시 받기 (가입 인증·비밀번호 재설정).
 * 가입된 주소인지 알 수 없게, 형식 오류 말고는 결과와 관계없이 늘 같은 문구를 돌려준다.
 * 이 기기에서는 1분에 한 번만 보낸다. 주소별·시간별 한도는 Supabase 설정이 한 번 더 막는다.
 */
export async function resendMailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: formValue(formData, "email") };
  const parsed = resetRequestSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };
  const jar = await cookies();
  if (jar.has("mail_wait")) return { status: "error", message: "방금 요청했습니다. 1분 뒤에 다시 눌러 주세요.", values };
  jar.set("mail_wait", "1", { maxAge: RESEND_WAIT, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  const supabase = await createSupabaseServerClient();
  const origin = await requestOrigin();
  const { error } = formValue(formData, "type") === "recovery"
    ? await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${origin}/auth/callback?flow=recovery` })
    : await supabase.auth.resend({ type: "signup", email: parsed.data.email, options: { emailRedirectTo: `${origin}/auth/callback?flow=signup&next=%2Fme` } });
  if (error) console.error("mail resend failed", error.code ?? error.status); // 주소는 남기지 않는다
  return { status: "success", message: "요청을 받았습니다. 메일이 필요한 주소라면 곧 도착합니다. 스팸함도 확인해 주세요.", values };
}

export async function updatePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: formValue(formData, "password"),
    passwordConfirm: formValue(formData, "passwordConfirm"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/reset-password");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "weak_password") {
      return { status: "error", fieldErrors: { password: "비밀번호는 10자 이상, 영문과 숫자를 포함해야 합니다." } };
    }
    if (error.code === "same_password") {
      return { status: "error", fieldErrors: { password: "이전과 다른 비밀번호를 입력해 주세요." } };
    }
    if (error.code === "reauthentication_needed") {
      return { status: "error", message: "보안을 위해 비밀번호 재설정 메일을 다시 요청해 주세요." };
    }
    return { status: "error", message: GENERIC_ERROR };
  }
  redirect("/me?notice=password-updated");
}


/** 카카오로 시작하기: 카카오 로그인 화면으로 보냄. 돌아오면 /auth/callback 이 이어받음 */
export async function kakaoSignInAction(formData: FormData): Promise<void> {
  const invite = cleanInvite(formValue(formData, "invite"));
  const next = safeNextPath(formValue(formData, "next"), "");
  const origin = await requestOrigin();
  const q = new URLSearchParams({ flow: "social" });
  if (invite) q.set("invite", invite);
  if (next) q.set("next", next);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "kakao",
    options: { redirectTo: `${origin}/auth/callback?${q.toString()}` },
  });
  if (error || !data?.url) redirect("/auth-error");
  redirect(data.url);
}

/** 간편 로그인 가입 확인: 닉네임·약관 동의(·초대 코드)를 받아 회원으로 등록 */
export async function completeSocialSignupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(
    ["nickname", "agreeTerms", "agreePrivacy", "confirmAge14", "agreeMarketing", "inviteCode"].map((k) => [k, formValue(formData, k)]),
  );
  const values = { nickname: raw.nickname, inviteCode: raw.inviteCode };
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = socialSignupSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };
  const input = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("complete_social_signup", {
    p_nickname: input.nickname,
    p_terms_version: LEGAL_DOCUMENTS.terms.version,
    p_privacy_version: LEGAL_DOCUMENTS.privacy.version,
    p_marketing_version: LEGAL_DOCUMENTS.marketing.version,
    p_age_14_plus: input.confirmAge14,
    p_marketing: input.agreeMarketing,
    p_invite_code: input.inviteCode,
  });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("invite_required")) {
      return { status: "error", fieldErrors: { inviteCode: "사용할 수 없는 초대 코드입니다. 받은 코드를 다시 확인해 주세요." }, values };
    }
    if (m.includes("nickname_unavailable") || m.includes("nickname_required")) {
      return { status: "error", fieldErrors: { nickname: "이미 사용 중이거나 사용할 수 없는 닉네임입니다." }, values };
    }
    if (m.includes("already_completed")) redirect("/me");
    return { status: "error", message: GENERIC_ERROR, values };
  }
  const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  redirect(safeNextPath(formValue(formData, "next"), roleHome((roleRows ?? []).map((r) => r.role as string))));
}
