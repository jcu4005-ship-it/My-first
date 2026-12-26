import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import {
  PROVIDER_STATUS_LABEL,
  VERIFICATION_LABEL,
  getProviderApplicationForAdmin,
  getProviderCategories,
  listProviderApplicationHistory,
  listProvidersForAdmin,
} from "@/lib/providers/queries";

import { reviewProviderApplicationAction, setProviderActiveAction, setProviderVerificationAction } from "../actions";

export const metadata: Metadata = { title: "입점 지원서 상세" };
export const instant = false;

const ACTION_LABEL: Record<string, string> = {
  "provider_application.submit": "제출",
  "provider_application.start_review": "심사 시작",
  "provider_application.request_revision": "수정 요청",
  "provider_application.approve": "승인",
  "provider_application.reject": "반려",
};

export default async function AdminProviderApplicationPage({ params }: PageProps<"/admin/providers/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/providers/${id}`);
  const app = await getProviderApplicationForAdmin(id);
  if (!app) notFound();
  const [history, categories, providers] = await Promise.all([listProviderApplicationHistory(app.id), getProviderCategories(), listProvidersForAdmin()]);
  const open = app.status === "submitted" || app.status === "reviewing";
  const provider = app.status === "approved" ? providers.find((p) => p.user_id === app.applicant_id) : undefined;

  const rows: [string, string | null][] = [
    ["지원 분야", categories.find((c) => c.slug === app.category_slug)?.name ?? null],
    ["활동 이름", app.display_name],
    ["한 줄 소개", app.headline],
    ["자기소개", app.bio],
    ["경력", app.career],
    ["활동 지역", app.regions.join(", ")],
    ["스타일 키워드", app.style_tags.join(", ")],
    ["포트폴리오", app.portfolio_url],
    ["영상", app.video_url],
    ["인스타그램", app.instagram_handle ? `@${app.instagram_handle}` : null],
    ["제공 서비스", app.service_intro],
    ["자료 이용 동의", app.consented_at ? formatDateTime(app.consented_at) : "미동의"],
  ];

  return (
    <div className="max-w-3xl" data-testid="provider-application-detail" data-status={app.status}>
      <Link href="/admin/providers" className="text-sm text-muted-foreground">← 전문가 입점 심사</Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold">{app.display_name || "(이름 없음)"}</h1>
        <StatusPill tone={app.status === "approved" ? "ok" : app.status === "rejected" ? "muted" : "warn"}>{PROVIDER_STATUS_LABEL[app.status]}</StatusPill>
      </div>
      {app.review_note && <p className="mt-3 bg-notice px-4 py-3 text-sm text-notice-foreground">최근 메모: {app.review_note}</p>}

      <dl className="mt-6 flex flex-col text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-1 border-b py-3 sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-all whitespace-pre-line">
              {(k === "포트폴리오" || k === "영상") && v ? <a href={v} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{v}</a> : v || "-"}
            </dd>
          </div>
        ))}
      </dl>

      {open && (
        <section className="mt-8 flex flex-col gap-5 border p-5" data-testid="provider-review-actions">
          <p className="font-semibold">심사</p>
          <div className="flex flex-wrap items-start gap-4">
            {app.status === "submitted" && (
              <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "start_review", note: "" }} label="심사 시작" testId="provider-start-review" />
            )}
            <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "approve", note: "" }} label="승인" variant="default" testId="provider-approve" />
          </div>
          <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "request_revision" }} label="보류 (수정 요청)"
            note={{ name: "note", placeholder: "수정 요청 내용 (5자 이상, 지원자에게 보여요)" }} testId="provider-request-revision" />
          <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "reject" }} label="반려"
            note={{ name: "note", placeholder: "반려 사유 (5자 이상, 지원자에게 보여요)" }} testId="provider-reject" />
        </section>
      )}

      {provider && (
        <section className="mt-8 flex flex-col gap-5 border p-5" data-testid="provider-manage">
          <p className="font-semibold">승인된 전문가 관리</p>
          <p className="text-sm text-muted-foreground" data-testid="provider-verification-current">
            현재 검증 수준: <strong>{VERIFICATION_LABEL[provider.verification_level]}</strong> · 상태: {provider.status === "approved" ? "활동 중" : "활동 중지"}
          </p>
          <p className="text-xs text-muted-foreground">검증 수준은 실제로 확인한 만큼만 올리고, 확인한 내용을 사유에 적어 주세요. 서로 다른 인증으로 표현하지 않아요.</p>
          <div className="flex flex-col gap-3">
            {(["listed", "documents", "portfolio"] as const).map((level) => (
              <ActionForm key={level} action={setProviderVerificationAction} hidden={{ userId: provider.user_id, level }} label={`${VERIFICATION_LABEL[level]}로 설정`}
                note={{ name: "note", placeholder: "확인한 내용 (5자 이상)" }} testId={`provider-verify-${level}`} />
            ))}
          </div>
          {provider.status === "approved" ? (
            <ActionForm action={setProviderActiveAction} hidden={{ userId: provider.user_id, active: "false" }} label="활동 중지"
              note={{ name: "note", placeholder: "중지 사유 (5자 이상, 전문가에게 알림이 가요)" }} testId="provider-deactivate" />
          ) : (
            <ActionForm action={setProviderActiveAction} hidden={{ userId: provider.user_id, active: "true" }} label="활동 재개"
              note={{ name: "note", placeholder: "재개 사유 (5자 이상)" }} testId="provider-reactivate" />
          )}
        </section>
      )}

      <section className="mt-8">
        <p className="mb-3 font-semibold">처리 이력</p>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록이 없어요.</p>
        ) : (
          <ol className="flex flex-col gap-2 text-sm" data-testid="provider-application-history">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-3 border-b pb-2">
                <span className="text-muted-foreground">{formatDateTime(h.created_at)}</span>
                <span className="font-medium">{ACTION_LABEL[h.action] ?? h.action}</span>
                {h.reason && <span className="text-muted-foreground">— {h.reason}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
