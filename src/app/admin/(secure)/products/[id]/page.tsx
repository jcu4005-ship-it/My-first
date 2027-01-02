import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { BackLink } from "@/components/layout/back-link";
import { StatusPill } from "@/components/forms/controls";
import { Go } from "@/components/ui/go";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime, formatPrice } from "@/lib/format";
import { isHall } from "@/lib/products/hall-quote";
import { hallInfoRows } from "@/lib/products/hall-info";
import { HALL_ITEMS, hallTermText } from "@/lib/products/hall-terms";
import { PRODUCT_STATUS_LABEL, VERSION_STATUS_LABEL, getProductVersionForAdmin, listProductReviewsForAdmin, type ProductVersionDetail } from "@/lib/products/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TEAM_STATUS_LABEL, getProductTeam } from "@/lib/products/teams";
import { publicImageUrl } from "@/lib/storage/images";
import { cn } from "@/lib/utils";

import { reviewProductVersionAction, setProductSuspensionAction } from "../actions";

export const metadata: Metadata = { title: "상품 심사 상세" };
export const instant = false;

/** 비교용으로 항목을 글로 풀어 낸다 (같은 글이면 "바뀌지 않음") */
function rowsOf(d: ProductVersionDetail): [string, string][] {
  return [
    ["상품명", d.title],
    ["직군", d.services.map((s) => s.name).join(", ")],
    ["한 줄 소개", d.summary],
    ["행사", d.events.map((e) => e.name).join(", ")],
    ["활동 지역", d.regions.join(", ")],
    ["상품 유형", d.price_type === "consult" ? "유료 상담 상품" : "정해진 가격 상품"],
    ["진행 시간", d.service_duration],
    [isHall(d) ? "예약할 때 결제하는 계약금" : "기본 가격", d.starting_price != null ? formatPrice(d.starting_price) : ""],
    ["가격 안내", d.price_note],
    ["상세 설명", d.description],
    ["포함 내용", d.inclusions.join("\n")],
    ["웨딩홀 정보", d.hall_info ? hallInfoRows(d.hall_info).filter((r) => r.known).map((r) => `${r.label}: ${r.text}`).join("\n") : ""],
    ["웨딩홀 항목별 조건", HALL_ITEMS.flatMap(([item, name]) => { const t = d.hall_terms?.find((x) => x.item === item); return t ? [`${name}: ${hallTermText(t)}`] : []; }).join("\n")],
    ["옵션", d.options.map((o) => `${o.name} (+${formatPrice(o.extra_price)})${o.description ? ` · ${o.description}` : ""}`).join("\n")],
    ["취소·변경 정책", d.cancellation_policy],
    ["사진", `${d.photos.length}장`],
  ];
}

function Photos({ d }: { d: ProductVersionDetail }) {
  if (d.photos.length === 0) return null;
  return (
    <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="product-admin-photos">
      {d.photos.map((p, i) => (
        <li key={p.path}>
          <a href={publicImageUrl("product-photos", p.path) ?? undefined} target="_blank" rel="noopener" aria-label={`${p.alt || `상품 사진 ${i + 1}`} 크게 보기 (새 창)`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- 심사용 사진 확인 */}
          <img src={publicImageUrl("product-photos", p.path) ?? ""} alt={p.alt || `상품 사진 ${i + 1}`} className="aspect-[4/3] w-full object-cover object-top" /></a>
        </li>
      ))}
    </ul>
  );
}

export default async function AdminProductReviewPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/products/${id}`);
  const d = await getProductVersionForAdmin(id);
  if (!d) notFound();
  const pending = d.status === "submitted";
  const [team, all] = await Promise.all([getProductTeam(d.product_id), listProductReviewsForAdmin()]);
  // 다시 심사를 요청하면 상품의 메모는 비워지므로, 지난 심사 의견은 감사 기록에서 읽는다
  const past = pending ? (await (await createSupabaseServerClient()).from("audit_logs").select("id, action, reason, created_at").eq("after->>product_id", d.product_id).in("action", ["product_version.request_revision", "product_version.reject"]).order("id", { ascending: false }).limit(3)).data ?? [] : [];
  const waiting = all.filter((r) => r.status === "submitted" && r.version_id !== d.version_id).sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? "")); // 오래 기다린 순서
  const cur = d.current_published;
  const rows = rowsOf(d);
  const curRows = cur ? new Map(rowsOf(cur)) : null;
  const blank = rows.filter(([k, v]) => !v && !curRows?.get(k)).map(([k]) => k);

  return (
    <div data-testid="product-review-detail" data-status={d.status} data-product-status={d.product_status}>
      <BackLink href="/admin/products" label="상품 심사" />
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1>{d.title || "(상품명 없음)"}</h1>
        <StatusPill tone={d.status === "approved" ? "ok" : d.status === "rejected" ? "muted" : "warn"}>{VERSION_STATUS_LABEL[d.status]}</StatusPill>
        <StatusPill>{PRODUCT_STATUS_LABEL[d.product_status]}</StatusPill>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        메이트: {d.provider?.name ?? "-"}, 버전 {d.version_no}{d.submitted_at ? `, 요청 ${formatDateTime(d.submitted_at)}` : ""}
      </p>
      {d.provider && !d.provider.can_sell && (
        <p className="mt-3 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-provider-cannot-sell">
          이 메이트는 지금 판매할 수 없는 상태예요(사업자 확인 전이거나 변경 심사 중). 이 상태에서는 승인할 수 없습니다.
        </p>
      )}
      {d.review_note && <p className="mt-3 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground">최근 메모: {d.review_note}</p>}
      {cur && (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="product-is-revision">
          수정본입니다. 승인하면 현재 공개 중인 내용이 이 수정본으로 바뀌고, 반려하면 현재 공개 내용이 그대로 유지됩니다. 아래에서 바뀐 항목에 표시해 뒀습니다.
        </p>
      )}

      {past.length > 0 && (
        <section className="mt-5 border-t border-foreground pt-3" data-testid="past-reviews">
          <h2>지난 심사 의견</h2>
          <ul className="mt-1 text-sm">{past.map((l) => <li key={l.id} className="border-b border-[var(--rule)] py-2.5"><span className="text-muted-foreground">{formatDateTime(l.created_at)}, {l.action.endsWith("reject") ? "반려" : "수정 요청"}</span><span className="block whitespace-pre-line">{l.reason || "적은 내용 없음"}</span></li>)}</ul>
        </section>
      )}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
      <div>
      <Photos d={d} />
      {d.photos.length < 3 && <p className="mt-3 text-sm" data-testid="photo-few">{d.photos.length === 0 ? "사진이 없습니다." : `사진이 ${d.photos.length}장입니다.`} 3장 이상을 권합니다. 1장이라도 실제 작업을 알아볼 수 있으면 승인할 수 있습니다.</p>}
      <dl className="pane mt-6 flex flex-col px-5 py-2 text-sm" data-testid="product-review-content">
        {rows.map(([k, v]) => {
          const before = curRows?.get(k);
          const changed = before !== undefined && before !== v;
          if (!v && !changed) return null; // 빈 칸은 아래 "적지 않은 칸"에 모은다. 지워진 칸은 바뀐 항목으로 남긴다
          return (
            <div key={k} className={cn("grid gap-1 border-b py-3 sm:grid-cols-[10rem_1fr]", changed && "bg-notice/40")} data-changed={changed ? "true" : undefined}>
              <dt className="text-muted-foreground">{k}{changed && <span className="ml-2 text-xs font-semibold text-foreground">바뀜</span>}</dt>
              <dd className="break-keep [overflow-wrap:anywhere] whitespace-pre-line">
                {v || "-"}
                {changed && <span className="mt-2 block text-xs text-muted-foreground">공개 중: {before || "-"}</span>}
              </dd>
            </div>
          );
        })}
        {blank.length > 0 && <div className="grid gap-1 border-b py-3 sm:grid-cols-[10rem_1fr]"><dt className="text-muted-foreground">적지 않은 칸</dt><dd className="break-keep">{blank.join(", ")}</dd></div>}
      </dl>
      {team.length > 0 && <p className="mt-4 text-sm" data-testid="product-admin-team">팀 구성: {team.map((t) => `${t.name} (${t.category_name}, ${TEAM_STATUS_LABEL[t.status]})`).join(" · ")}</p>}
      </div>

      <div className="lg:sticky lg:top-6">
      {pending && (
        <section className="mt-8 flex flex-col gap-5 border-t border-foreground pt-4 lg:mt-3" data-testid="product-review-actions">
          <h2>심사</h2>
          <ActionForm action={reviewProductVersionAction} hidden={{ versionId: d.version_id, action: "approve" }} label="승인" variant="default" testId="product-approve" />
          <ActionForm action={reviewProductVersionAction} hidden={{ versionId: d.version_id, action: "request_revision" }} label="수정 요청"
            note={{ name: "note", placeholder: "수정 요청 내용 (2자 이상, 메이트에게 보입니다)" }} testId="product-request-revision" />
          <ActionForm action={reviewProductVersionAction} hidden={{ versionId: d.version_id, action: "reject" }} label="반려" variant="danger"
            note={{ name: "note", placeholder: "반려 사유 (2자 이상, 메이트에게 보입니다)" }} testId="product-reject" />
        </section>
      )}

      {(d.product_status === "active" || d.product_status === "suspended") && (
        <section className="mt-8 flex flex-col gap-3 border-t border-foreground pt-4 first:lg:mt-3" data-testid="product-suspension">
          <h2>판매 중지</h2>
          <p className="text-xs text-muted-foreground">
            {d.product_status === "suspended" ? "지금 판매가 중지된 상품입니다. 풀면 다시 공개됩니다." : "중지하면 고객에게 바로 보이지 않습니다. 사유는 메이트에게 알림으로 가요."}
          </p>
          <ActionForm action={setProductSuspensionAction} hidden={{ productId: d.product_id, versionId: d.version_id, suspend: d.product_status === "suspended" ? "0" : "1" }}
            label={d.product_status === "suspended" ? "판매 중지 풀기" : "판매 중지"} variant={d.product_status === "suspended" ? "outline" : "danger"} note={{ name: "note", placeholder: "사유 (2자 이상, 기록됩니다)" }} testId="product-suspension-form" />
        </section>
      )}
      <p className="mt-8 border-t border-foreground pt-3">{waiting.length > 0 ? <Link href={`/admin/products/${waiting[0].version_id}`} className="row" data-testid="next-review"><span className="min-w-0"><span className="block text-sm text-muted-foreground">다음 심사, {waiting.length}건 남음</span><span className="block truncate font-semibold">{waiting[0].title || "(상품명 없음)"}</span></span><Go /></Link> : <span className="text-sm text-muted-foreground">기다리는 다른 심사가 없습니다.</span>}</p>
      </div>
      </div>
    </div>
  );
}
