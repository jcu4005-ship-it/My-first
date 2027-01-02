import type { Metadata } from "next";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { Help } from "@/components/shell/help";
import { displayName } from "@/config/brand";
import { assertValidEnv } from "@/config/env";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { DAILY_CAP, emailConfig } from "@/lib/notify/email";
import { emailText } from "@/lib/notify/email-text";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { setAnswerDeadlineAction, setEmailAction } from "./actions";

export const metadata: Metadata = { title: "메일 발송" };
export const instant = false;

type Row = { email_id: number; kind: string; status: keyof typeof STATUS; attempts: number; error: string | null; created_at: string; next_at: string; sent_at: string | null; delivery: keyof typeof DELIVERY | null };
type Today = { tries: number; stopped: boolean; blocked: number };
const STATUS = { pending: "보내기 전", sending: "보내는 중", sent: "보냄, 도착 확인 전", failed: "실패", skipped: "보내지 않음" } as const;
// 보냄은 발송 서비스가 받았다는 뜻. 실제로 닿았는지는 따로 알려 온다
const DELIVERY = { delivered: "도착함", bounced: "반송됨", complained: "스팸 신고됨", suppressed: "받지 않는 주소" } as const;
const TONE = { pending: "warn", sending: "warn", sent: "ok", failed: "accent", skipped: "muted" } as const;
const WHY: Record<string, string> = {
  expired: "하루가 지나 멈춤", already_read: "사이트에서 먼저 읽음", no_recipient: "받을 주소 없음", turned_off: "이메일 알림을 끔", opted_out: "회원이 안내 메일을 끔",
  merged: "안내 메일 하나로 합침", test_only: "시험 주소가 아님", timeout: "발송 서비스 응답 없음", network: "발송 서비스에 연결되지 않음", gave_up: "5번 시도해 멈춤", blocked: "반송된 주소라 보내지 않음",
  daily_quota_exceeded: "발송 서비스의 하루 한도를 넘음", monthly_quota_exceeded: "발송 서비스의 한 달 한도를 넘음",
};
const why = (e: string) => WHY[e] ?? (e.startsWith("http_") ? `발송 서비스 오류 (${e.slice(5)})` : e);

export default async function AdminEmailsPage() {
  await requireAdmin("/admin/emails");
  const env = assertValidEnv(process.env), ready = Boolean(env.NOTIFY_SECRET && emailConfig(env, displayName()));
  const supabase = await createSupabaseServerClient();
  const [{ data: setting }, { data, error }, { data: days }, { data: dl }] = await Promise.all([supabase.from("app_settings").select("email_notifications_enabled").maybeSingle(), supabase.rpc("admin_email_log"), supabase.rpc("admin_email_today"), supabase.rpc("admin_answer_deadline_ready")]);
  const on = Boolean(setting?.email_notifications_enabled), rows = (data ?? []) as Row[], today = (days?.[0] ?? { tries: 0, stopped: false, blocked: 0 }) as Today;
  const deadline = (dl?.[0] ?? null) as { enabled: boolean; email_on: boolean; delivered_at: string | null } | null;
  return (
    <div data-testid="admin-emails">
      <h1 className="mb-3">메일 발송</h1>
      <Help lead="사이트 안 알림을 이메일로도 보냅니다."><p>메일에는 이름, 연락처, 금액, 사유를 넣지 않습니다. 끄더라도 사이트 안 알림은 그대로 갑니다. 가입 확인과 비밀번호 메일은 이 스위치와 상관없이 로그인 서비스가 보냅니다. 오늘은 한국 시각 오전 9시에 바뀝니다(발송 서비스 기준). 반송되거나 스팸으로 신고된 주소에는 회원이 주소를 바꿀 때까지 보내지 않습니다.</p></Help>
      <dl className="figures" data-testid="email-state">
        <div><dt>이메일 알림</dt><dd>{on ? "켜짐" : "꺼짐"}</dd></div>
        <div><dt>발송 서비스</dt><dd>{ready ? "연결됨" : "연결 안 됨"}</dd></div>
        <div><dt>받는 사람</dt><dd>{!ready ? "-" : env.EMAIL_TEST_TO ? "시험 주소만" : "모든 회원"}</dd></div>
        <div><dt>오늘 시도</dt><dd>{today.tries} / {env.EMAIL_DAILY_CAP ?? DAILY_CAP}{today.stopped && <small className="block">서비스 한도를 넘어 내일 다시 보냅니다</small>}</dd></div>
        <div><dt>보내지 않는 주소</dt><dd>{today.blocked}</dd></div>
        <div><dt>반송 소식</dt><dd>{env.EMAIL_WEBHOOK_SECRET ? "받는 중" : "연결 안 됨"}</dd></div>
      </dl>
      <section className="mt-8">
        <h2 className="mb-3 font-semibold">{on ? "끄기" : "켜기"}</h2>
        {on || ready
          ? <ActionForm action={setEmailAction} hidden={{ on: on ? "false" : "true" }} label={on ? "이메일 알림 끄기" : "이메일 알림 켜기"} variant={on ? "danger" : "default"} note={{ name: "reason", placeholder: "사유 (5자 이상, 기록됩니다)" }} confirmText={on ? "기다리던 메일도 보내지 않습니다. 끌까요?" : "실제 메일이 나갑니다. 켤까요?"} testId="email-switch" />
          : <p className="text-sm text-muted-foreground" data-testid="email-not-ready">발송 서비스를 연결하면 켤 수 있습니다.</p>}
      </section>
      {deadline && (
        <section className="mt-10" data-testid="answer-deadline">
          <h2 className="mb-3 font-semibold">48시간 답변 기한 <StatusPill tone={deadline.enabled ? "ok" : "muted"}>{deadline.enabled ? "켜짐" : "꺼짐"}</StatusPill></h2>
          <p className="mb-3 text-sm break-keep text-muted-foreground">켜면 메이트가 48시간 안에 답하지 않은 요청을 닫습니다. 이미 기다리던 요청은 켠 때부터 48시간을 셉니다. 꺼져 있으면 7일이 지난 요청만 닫습니다.</p>
          {deadline.enabled || (deadline.email_on && deadline.delivered_at)
            ? <ActionForm action={setAnswerDeadlineAction} hidden={{ on: deadline.enabled ? "false" : "true" }} label={deadline.enabled ? "답변 기한 끄기" : "답변 기한 켜기"} variant={deadline.enabled ? "danger" : "default"} note={{ name: "reason", placeholder: "사유 (5자 이상, 기록됩니다)" }} testId="answer-deadline-form" />
            : <p className="text-sm" data-testid="answer-deadline-not-ready">{deadline.email_on ? "새 예약 요청 메일이 메이트에게 도착한 기록이 생기면 켤 수 있습니다." : "이메일 알림을 켜고, 새 예약 요청 메일이 도착한 것을 확인하면 켤 수 있습니다."}</p>}
        </section>
      )}
      <section className="mt-10">
        <h2 className="mb-3 font-semibold">발송 기록</h2>
        {error ? <p className="text-sm text-destructive">기록을 불러오지 못했습니다.</p> : rows.length === 0 ? <p className="border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="empty-state">아직 보낸 메일이 없습니다.</p> : (
          <ul className="border-t border-foreground">
            {rows.map((r) => (
              <li key={r.email_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--rule)] py-3 text-sm" data-testid="email-row" data-status={r.delivery ?? r.status}>
                <span className="min-w-0 flex-1 basis-64 font-medium">{emailText(r.kind).subject}</span>
                <StatusPill tone={r.delivery ? (r.delivery === "delivered" ? "ok" : "accent") : TONE[r.status]}>{r.delivery ? DELIVERY[r.delivery] : STATUS[r.status]}</StatusPill>
                <span className="text-muted-foreground">{r.error ? why(r.error) : r.status === "pending" ? `${formatDateTime(r.next_at)} 예정` : ""}{r.attempts > 1 && r.error !== "gave_up" ? `, ${r.attempts}번 시도` : ""}</span>
                <time className="text-muted-foreground">{formatDateTime(r.sent_at ?? r.created_at)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
