import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { BackLink } from "@/components/layout/back-link";
import { StatusPill } from "@/components/forms/controls";
import { Photo } from "@/components/media/photo";
import { WorkVideo } from "@/components/media/work-video";
import { Help } from "@/components/shell/help";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTree, getProviderCategoriesForAdmin } from "@/lib/categories/queries";
import { HALL } from "@/config/wedding";
import { groupCategories, nameOf } from "@/lib/categories/tree";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { formatDateTime, formatPrice } from "@/lib/format";
import { workFile } from "@/lib/storage/images";
import {
  PROVIDER_STATUS_LABEL,
  VERIFICATION_EVENT_LABEL,
  VERIFICATION_LABEL,
  getAdminApplicationBusiness,
  getAdminProviderBusiness,
  listVerificationEvents,
  getProviderApplicationForAdmin,
  listProviderApplicationHistory,
  listProvidersForAdmin,
} from "@/lib/providers/queries";

import { revealBusinessNumberAction, reviewProviderApplicationAction, setProviderActiveAction, setProviderVerificationAction } from "../actions";
import { ProviderCategoriesForm } from "./categories-form";
import { BusinessCheckForm } from "./business-check-form";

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
  const [history, tree, providers, business, events, verified] = await Promise.all([
    listProviderApplicationHistory(app.id), getCategoryTree(), listProvidersForAdmin(), getAdminApplicationBusiness(app.id),
    listVerificationEvents(app.applicant_id), getAdminProviderBusiness(app.applicant_id),
  ]);
  const open = app.status === "submitted" || app.status === "reviewing";
  const check = business?.check_result as Record<string, boolean> | null | undefined; // 저장한 확인 결과. DB도 승인할 때 다시 확인한다 (J7)
  const checked = Boolean(check && ["number_matches", "name_matches", "document_ok", "business_status_ok"].every((k) => check[k]));
  const provider = app.status === "approved" ? providers.find((p) => p.user_id === app.applicant_id) : undefined;

  const linked = provider ? await getProviderCategoriesForAdmin(provider.user_id) : null;

  const works = app.work_urls.flatMap((u) => workFile(u) ?? []);
  const opens = app.kind === "new" && app.category_slug !== HALL && app.product_title !== "" && Boolean(app.product_price) && works.some((w) => !w.video); // 첫 상품까지 공개되는지 (D-084, DB가 다시 확인)
  const rows: [string, string | null][] = [
    ["지원 분야 (대표)", nameOf(tree.services, app.category_slug) || null],
    ["함께 하는 직군", app.service_slugs.filter((s) => s !== app.category_slug).map((s) => nameOf(tree.services, s)).join(", ")],
    ["추가로 확인할 서류", [...new Set(tree.services.filter((c) => (c.slug === app.category_slug || app.service_slugs.includes(c.slug)) && c.extra_docs).map((c) => c.extra_docs))].join("\n")],
    ["활동 행사", app.event_slugs.map((s) => nameOf(tree.events, s)).join(", ")],
    ["활동 이름", app.display_name],
    ["한 줄 소개", app.headline],
    ["소개", app.bio],
    ["경력", app.career],
    ["활동 지역", app.regions.join(", ")],
    ["스타일 키워드", app.style_tags.join(", ")],
    ["포트폴리오", app.portfolio_url],
    ["영상", app.video_url],
    ["인스타그램", app.instagram_handle ? `@${app.instagram_handle}` : null],
    ["제공 서비스", app.service_intro],
    ["첫 상품", app.product_title],
    ["시작 가격", app.product_price === null ? null : formatPrice(app.product_price)],
    ["취소·변경 정책", app.product_policy],
    ["자료 이용 동의", app.consented_at ? formatDateTime(app.consented_at) : "미동의"],
  ];

  return (
    <div className="max-w-3xl" data-testid="provider-application-detail" data-status={app.status}>
      <BackLink href="/admin/providers" label="메이트 입점 심사" />
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1>{app.display_name || "(이름 없음)"}</h1>
        <StatusPill tone={app.status === "approved" ? "ok" : app.status === "rejected" ? "muted" : "warn"}>{PROVIDER_STATUS_LABEL[app.status]}</StatusPill>
      </div>
      {app.review_note && <p className="mt-3 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground">최근 메모: {app.review_note}</p>}

      <dl className="pane mt-6 flex flex-col px-5 py-2 text-sm">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="grid gap-1 border-b py-3 sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-keep [overflow-wrap:anywhere] whitespace-pre-line">
              {(k === "포트폴리오" || k === "영상") && v ? <a href={v} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{v}</a> : v}
            </dd>
          </div>
        ))}
      </dl>

      {works.length > 0 && (
        <section className="mt-8" data-testid="provider-application-works">
          <p className="item-name mb-3">작업 사진·영상 {works.length}개</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {works.map((w, i) => (
              <li key={w.path} className={w.video ? "col-span-full" : undefined}>
                {w.video ? <WorkVideo src={w.src} label="지원자가 올린 영상" /> : <a href={w.src} target="_blank" rel="noopener" className="relative block aspect-square overflow-hidden rounded-xl bg-muted"><Photo src={w.src} alt={`지원자가 올린 사진 ${i + 1}`} sizes="240px" fallback={null} /></a>}
                {w.video && <a href={w.src} target="_blank" rel="noopener" className="btn mt-2">영상이 안 나오면 새 창에서 열기</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 flex flex-col gap-4 border p-5" data-testid="provider-business">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="item-name">사업자 정보 {app.kind === "business_change" && <span className="text-sm font-normal text-muted-foreground">(변경 신청)</span>}</p>
          {verified && <StatusPill tone="ok">사업자 확인 완료, {formatDateTime(verified.verified_at)}</StatusPill>}
        </div>
        {business ? (
          <>
            <dl className="facts" data-testid="provider-business-info">
              <div><dt>사업자등록번호</dt><dd><span data-testid="provider-business-masked">{business.masked_number ?? "-"}</span></dd></div>
              {([["유형", business.business_type && BUSINESS_TYPE_LABEL[business.business_type]], ["상호", business.legal_name], ["대표자", business.representative_name], ["주소", business.business_address], ["업태·종목", business.business_item]] as const).map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              <div>
                <dt>사업자등록증</dt><dd>
                {business.has_document ? (
                  <a href={`/admin/providers/${app.id}/document`} target="_blank" rel="noopener noreferrer" className="btn" data-testid="provider-business-document">
                    파일 보기
                  </a>
                ) : "없음"}
                {business.has_document && <span className="block text-xs text-muted-foreground">열람 기록이 남습니다</span>}</dd>
              </div>
            </dl>
            <ActionForm action={revealBusinessNumberAction} hidden={{ applicationId: app.id }} label="번호 원문 보기"
              note={{ name: "note", placeholder: "열람 사유 (5자 이상, 기록됩니다)" }} testId="provider-reveal-business-number" />
            {open && <BusinessCheckForm applicationId={app.id} saved={business.check_result as Record<string, boolean> | null} info={{ type: business.business_type ?? "", legalName: business.legal_name, representative: business.representative_name, address: business.business_address }} />}
            {!open && business.check_result && (
              <p className="text-xs text-muted-foreground">확인 항목 기록: {business.checked_at ? formatDateTime(business.checked_at) : ""}</p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">사업자 정보가 없습니다.</p>
        )}
      </section>

      {open && (
        <section className="mt-8 flex flex-col gap-5 border p-5" data-testid="provider-review-actions">
          <p className="item-name">심사</p>
          {!checked && <p id="approve-why" className="text-sm text-destructive" data-testid="approve-why">아직 승인할 수 없습니다. 위 &lsquo;사업자 확인&rsquo; 4항목을 모두 확인하고 저장해 주세요.</p>}
          {app.kind === "new" && <p className="text-sm" data-testid="approve-product">{opens ? `승인하면 메이트와 첫 상품 "${app.product_title}"(${formatPrice(app.product_price!)}부터)이 바로 공개됩니다. 상품을 따로 심사하지 않습니다.` : "승인하면 메이트만 공개됩니다. 첫 상품은 칸이나 작업 사진이 없어 승인 뒤에 메이트가 따로 올립니다."}</p>}
          <div className="flex flex-wrap items-start gap-4">
            {app.status === "submitted" && (
              <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "start_review", note: "" }} label="심사 시작" testId="provider-start-review" />
            )}
            {checked ? <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "approve", note: "" }} label="승인" variant="default" testId="provider-approve" />
              : <button type="button" disabled className="btn btn-1" aria-describedby="approve-why" data-testid="provider-approve-off">승인</button>}
          </div>
          <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "request_revision" }} label="보류 (수정 요청)"
            note={{ name: "note", placeholder: "수정 요청 내용 (5자 이상, 지원자에게 보입니다)" }} testId="provider-request-revision" />
          <ActionForm action={reviewProviderApplicationAction} hidden={{ applicationId: app.id, action: "reject" }} label="반려" variant="danger"
            note={{ name: "note", placeholder: "반려 사유 (5자 이상, 지원자에게 보입니다)" }} testId="provider-reject" />
        </section>
      )}

      {provider && (
        <section className="mt-8 flex flex-col gap-5 border p-5" data-testid="provider-manage">
          <p className="item-name">승인된 메이트 관리</p>
          <p className="text-sm text-muted-foreground" data-testid="provider-verification-current">
            현재 검증 수준: <strong>{VERIFICATION_LABEL[provider.verification_level]}</strong>, 상태: {provider.status === "approved" ? "활동 중" : "활동 중지"}
          </p>
          <Help lead="검증 수준은 실제로 확인한 만큼만 올려 주세요."><p>확인한 내용을 사유에 적어 주세요.</p><p>서로 다른 인증으로 표현하지 않습니다.</p></Help>
          {provider.status === "approved" && <p className="text-sm">메이트 찾기 목록에 나옵니다. 승인된 상품이 없으면 &lsquo;상품 준비 중&rsquo;으로 보이고, 상품을 승인하면 예약을 받을 수 있습니다.</p>}
          {linked && (
            <ProviderCategoriesForm userId={provider.user_id} primaryName={nameOf(tree.services, linked.primary)} linked={linked}
              services={groupCategories(tree.services, ["open", "coming_soon"], linked.services)} events={groupCategories(tree.events, ["open", "coming_soon"], linked.events)} />
          )}
          <div className="flex flex-col gap-3">
            {(["listed", "documents", "portfolio"] as const).map((level) => (
              <ActionForm key={level} action={setProviderVerificationAction} hidden={{ userId: provider.user_id, level }} label={`${VERIFICATION_LABEL[level]}로 설정`}
                note={{ name: "note", placeholder: "확인한 내용 (5자 이상)" }} testId={`provider-verify-${level}`} />
            ))}
          </div>
          {provider.status === "approved" ? (
            <ActionForm action={setProviderActiveAction} hidden={{ userId: provider.user_id, active: "false" }} label="활동 중지" variant="danger"
              note={{ name: "note", placeholder: "중지 사유 (5자 이상, 메이트에게 알림이 갑니다)" }} testId="provider-deactivate" />
          ) : (
            <ActionForm action={setProviderActiveAction} hidden={{ userId: provider.user_id, active: "true" }} label="활동 재개"
              note={{ name: "note", placeholder: "재개 사유 (5자 이상)" }} testId="provider-reactivate" />
          )}
        </section>
      )}

      <section className="mt-8">
        <p className="item-name mb-3">사업자 심사 이력</p>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록이 없습니다.</p>
        ) : (
          <ol className="flex flex-col gap-2 text-sm" data-testid="provider-verification-events">
            {events.map((ev) => (
              <li key={ev.id} className="flex flex-wrap gap-x-3 border-b pb-2">
                <span className="text-muted-foreground">{formatDateTime(ev.created_at)}</span>
                <span className="font-medium">{VERIFICATION_EVENT_LABEL[ev.event] ?? ev.event}</span>
                {ev.note && <span className="text-muted-foreground">— {ev.note}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-8">
        <p className="item-name mb-3">처리 이력</p>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록이 없습니다.</p>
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
