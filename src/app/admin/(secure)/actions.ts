"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adminReasonSchema, fieldErrors } from "@/lib/validation/auth";

/** YYYY-MM-DD가 실제 달력에 있는 날짜인지 */
function isRealDate(v: string): boolean {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const FORBIDDEN: FormState = { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };

const roleChangeSchema = z.object({
  userId: z.uuid(),
  op: z.enum(["host:grant", "host:revoke", "admin:grant", "admin:revoke"], "변경할 역할을 선택해 주세요."),
  reason: adminReasonSchema,
});

const statusChangeSchema = z.object({
  userId: z.uuid(),
  status: z.enum(["active", "suspended"]),
  reason: adminReasonSchema,
});

/** DB 함수가 돌려준 안내 문구만 보여 주고, 그 외 내부 오류는 일반 문구로 */
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "42501" || error.code === "22023" || error.code === "P0002") {
    return error.message.replace(/^forbidden: /, "").replace(/^reason_required: /, "");
  }
  return "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

/** 역할 부여·회수 — 서버에서 관리자(aal2) 확인 후 DB 관리자 함수 호출(DB도 다시 확인, 감사 기록 생성) */
export async function setRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = roleChangeSchema.safeParse({
    userId: formValue(formData, "userId"),
    op: formValue(formData, "op"),
    reason: formValue(formData, "reason"),
  });
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    return { status: "error", message: errors.op ?? errors.userId, fieldErrors: errors };
  }
  const [role, change] = parsed.data.op.split(":") as ["host" | "admin", "grant" | "revoke"];

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_user_role", {
    p_user_id: parsed.data.userId,
    p_role: role,
    p_grant: change === "grant",
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/members");
  return { status: "success", message: "역할을 변경했습니다." };
}

export async function setStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = statusChangeSchema.safeParse({
    userId: formValue(formData, "userId"),
    status: formValue(formData, "status"),
    reason: formValue(formData, "reason"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_member_status", {
    p_user_id: parsed.data.userId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/members");
  return { status: "success", message: "회원 상태를 변경했습니다." };
}

const revealSchema = z.object({ targetId: z.uuid(), reason: z.string().trim().min(5, "열람 사유를 5자 이상 입력해 주세요.").max(200) });


/** 회원 이메일 원문 열람 — 사유 필수, 감사 기록 */
export async function revealMemberEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = revealSchema.safeParse({ targetId: formValue(formData, "targetId"), reason: formValue(formData, "reason") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "입력을 확인해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_reveal_member_email", { p_user_id: parsed.data.targetId, p_reason: parsed.data.reason });
  if (error || typeof data !== "string") return { status: "error", message: error ? dbMessage(error) : "열람하지 못했습니다." };
  return { status: "success", message: data };
}


/* ---------- 비공개 베타: 서비스 설정 · 초대 코드 ---------- */

const settingsSchema = z.object({
  inviteOnly: z.enum(["true", "false"]),
  paidBookings: z.enum(["true", "false"]),
  reason: z.string().trim().min(5, "변경 사유를 5자 이상 입력해 주세요.").max(200),
});

/** 초대제·유료 신청 허용 변경 — 사유 필수, 감사 기록은 DB 함수가 남김 */
export async function updateAppSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const raw = { inviteOnly: formValue(formData, "inviteOnly"), paidBookings: formValue(formData, "paidBookings"), reason: formValue(formData, "reason") };
  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values: raw };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_app_settings", {
    p_invite_only: parsed.data.inviteOnly === "true",
    p_paid_bookings: parsed.data.paidBookings === "true",
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: dbMessage(error), values: raw };
  revalidatePath("/admin/launch");
  revalidatePath("/signup");
  return { status: "success", message: "서비스 설정을 바꿨습니다." };
}

const inviteSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{3,18}[A-Z0-9]$/, "영문 대문자·숫자·하이픈 5~20자로 입력해 주세요."),
  note: z.string().trim().max(100, "메모는 100자까지입니다.").optional().default(""),
  maxUses: z.coerce.number().int("숫자로 입력해 주세요.").min(1, "1회 이상이어야 합니다.").max(1000, "1000회까지 가능합니다."),
  expiresOn: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/).refine((v) => v === "" || isRealDate(v)).optional().default(""),
});

/** 초대 코드 발급 */
export async function createInviteCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const raw = { code: formValue(formData, "code"), note: formValue(formData, "note"), maxUses: formValue(formData, "maxUses"), expiresOn: formValue(formData, "expiresOn") };
  const parsed = inviteSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values: raw };
  const { code, note, maxUses, expiresOn } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_create_invite_code", {
    p_code: code,
    p_note: note,
    p_max_uses: maxUses,
    // 마지막 사용일의 다음 날 0시(한국 시간)에 만료
    p_expires_at: expiresOn ? new Date(new Date(`${expiresOn}T00:00:00+09:00`).getTime() + 86400000).toISOString() : null,
  });
  if (error) return { status: "error", message: dbMessage(error), values: raw };
  revalidatePath("/admin/launch");
  return { status: "success", message: `초대 코드 ${code}를 만들었습니다.` };
}

const inviteActiveSchema = z.object({ inviteId: z.uuid(), active: z.enum(["true", "false"]) });

export async function setInviteActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = inviteActiveSchema.safeParse({ inviteId: formValue(formData, "inviteId"), active: formValue(formData, "active") });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_invite_active", { p_id: parsed.data.inviteId, p_active: parsed.data.active === "true" });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/launch");
  return { status: "success", message: parsed.data.active === "true" ? "코드를 다시 켰습니다." : "코드를 껐습니다." };
}

/* ---------- 고객센터: 문의 답변 · 상태 ---------- */

const replySchema = z.object({
  ticketId: z.uuid(),
  body: z.string().trim().min(5, "답변을 5자 이상 적어 주세요.").max(2000, "답변은 2000자까지입니다."),
  close: z.enum(["on", ""]).optional().default(""),
});

/** 문의 답변 — 회원 알림·감사 기록은 DB 함수가 남김 */
export async function replySupportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const raw = { ticketId: formValue(formData, "ticketId"), body: formValue(formData, "body"), close: formValue(formData, "close") };
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values: raw };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_reply_support", { p_ticket_id: parsed.data.ticketId, p_body: parsed.data.body, p_close: parsed.data.close === "on" });
  if (error) return { status: "error", message: dbMessage(error), values: raw };
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${parsed.data.ticketId}`);
  return { status: "success", message: "답변을 보냈습니다. 회원에게 알림이 갔습니다." };
}

const supportStatusSchema = z.object({ ticketId: z.uuid(), status: z.enum(["open", "answered", "closed"]) });

export async function setSupportStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = supportStatusSchema.safeParse({ ticketId: formValue(formData, "ticketId"), status: formValue(formData, "status") });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_support_status", { p_ticket_id: parsed.data.ticketId, p_status: parsed.data.status });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${parsed.data.ticketId}`);
  return { status: "success", message: "상태를 바꿨습니다." };
}

/** 빈 칸·공백을 0으로 바꿔 버리는 z.coerce.number 의 함정을 막음 (수수료가 조용히 0%가 되는 실수 방지) */

