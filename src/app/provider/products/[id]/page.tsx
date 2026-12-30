import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { MateHeader } from "@/components/mate/mate-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { groupCategories, nameOf } from "@/lib/categories/tree";
import { formatDateTime, formatPrice } from "@/lib/format";
import {
  PRODUCT_STATUS_LABEL,
  VERSION_STATUS_LABEL,
  getMyProductVersion,
  getMyProductVersions,
  getMyProducts,
} from "@/lib/products/queries";
import { TEAM_STATUS_LABEL, getProductTeam } from "@/lib/products/teams";
import { publicImageUrl } from "@/lib/storage/images";

import { removeTeamMemberAction } from "@/app/provider/team/actions";
import { TeamInviteForm } from "@/app/provider/team/invite-form";

import { setProductArchivedAction, startProductRevisionAction, withdrawProductVersionAction } from "../actions";
import { ProductForm } from "./product-form";

export const metadata: Metadata = { title: "상품 관리" };
export const instant = false;

export default async function ProviderProductPage({ params }: PageProps<"/provider/products/[id]">) {
  const { id } = await params;
  const member = await requireActiveMember(`/provider/products/${id}`);
  const products = await getMyProducts();
  const product = products.find((p) => p.product_id === id);
  if (!product) notFound();

  const [versions, tree, mine, team] = await Promise.all([getMyProductVersions(id), getCategoryTree(), getMyProviderCategories(), getProductTeam(id)]);
  const open = product.open_version_id ? await getMyProductVersion(product.open_version_id) : null;
  const editable = open !== null && (open.status === "draft" || open.status === "revision_requested") && product.status !== "suspended";
  const lastReviewed = versions.find((v) => v.review_note && v.status !== "approved" && v.status !== "superseded");
  const hasPublished = product.published_version_id !== null;
  // 고른 행사 가운데, 이 상품의 직군을 보여 주지 않는 행사 (어느 행사에도 연결하지 않은 직군은 막지 않는다)
  const linked = new Set(Object.values(tree.event_services).flat());
  const mismatched = editable && open ? open.events.filter((x) => tree.event_services[x.slug] && open.services.every((s) => linked.has(s.slug) && !tree.event_services[x.slug].includes(s.slug))).map((x) => x.name) : [];

  return (
    <>
      <MateHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-product-page" data-product-status={product.status}>
        <Link href="/provider/products" className="text-sm text-muted-foreground">← 내 상품</Link>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1>{product.published_title || product.open_title || "새 상품"}</h1>
          <StatusPill tone={product.is_public ? "ok" : "muted"}>{product.is_public ? "공개 중" : PRODUCT_STATUS_LABEL[product.status]}</StatusPill>
        </div>

        {product.status === "suspended" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-suspended">
            운영팀이 판매를 중지한 상품이에요. 알림이나 1:1 문의로 사유를 확인해 주세요.
          </p>
        )}
        {product.status === "archived" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-archived">
            보관한 상품이에요. 고객에게 보이지 않아요. 아래에서 보관을 풀 수 있어요.
          </p>
        )}

        {hasPublished && (
          <section className="mt-8 border p-5" data-testid="product-published-summary">
            <p className="font-semibold">고객에게 공개 중인 내용</p>
            <p className="mt-2 text-sm">{product.published_title}</p>
            {product.published_price != null && <p className="mt-1 text-sm text-muted-foreground">기본 가격 {formatPrice(product.published_price)}</p>}
            <p className="mt-2 text-xs text-muted-foreground">수정본을 승인받기 전까지는 이 내용이 그대로 보여요.</p>
          </section>
        )}

        {open && open.status === "revision_requested" && open.review_note && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-revision-note">
            <strong>운영팀 수정 요청:</strong> {open.review_note}
          </p>
        )}
        {!open && lastReviewed?.status === "rejected" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-rejected-note">
            <strong>반려 사유:</strong> {lastReviewed.review_note}
          </p>
        )}

        {open && open.status === "submitted" && (
          <section className="mt-8 border p-5" data-testid="product-submitted" data-version-status="submitted">
            <p className="font-semibold">{hasPublished ? "수정본" : "상품"} 심사 대기 중</p>
            <p className="mt-2 text-sm text-muted-foreground">운영팀이 확인하고 있어요. 확인하는 동안 내용을 바꿀 수 없어요.{hasPublished ? " 승인되기 전까지 기존 상품이 그대로 공개돼요." : ""}</p>
            <dl className="mt-4 grid gap-1 text-sm">
              <div>상품명: {open.title}</div>
              <div>기본 가격: {open.starting_price != null ? formatPrice(open.starting_price) : "-"}</div>
              <div>사진 {open.photos.length}장 · 옵션 {open.options.length}개</div>
            </dl>
            <ActionForm action={withdrawProductVersionAction} hidden={{ id: open.version_id, productId: id }} label="심사 요청 취소" testId="product-withdraw-form" className="mt-4" />
          </section>
        )}

        {mismatched.length > 0 && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="product-event-mismatch">
            고른 직군은 {mismatched.join(", ")}에서 보여 주지 않는 직군이라, 그 행사를 고른 고객에게는 이 상품이 보이지 않아요. 행사나 직군을 확인해 주세요.
          </p>
        )}
        {editable && open && (
          <section className="mt-8" data-testid="product-edit-section" data-version-status={open.status}>
            <h2 className="text-lg font-semibold">{hasPublished ? "수정본 편집" : "상품 내용"}</h2>
            <div className="mt-5">
              <ProductForm
                productId={id}
                versionId={open.version_id}
                userId={member.id}
                events={groupCategories(tree.events, ["open", "coming_soon"], open.events.map((x) => x.slug))}
                services={[...new Set([open.category_slug, ...(mine?.services ?? [])])].map((s) => ({ slug: s, name: nameOf(tree.services, s) }))}
                defaults={{
                  title: open.title,
                  summary: open.summary,
                  description: open.description,
                  events: open.events.map((x) => x.slug),
                  services: open.services.map((x) => x.slug),
                  regions: open.regions.join(", "),
                  startingPrice: open.starting_price != null ? String(open.starting_price) : "",
                  priceNote: open.price_note,
                  serviceDuration: open.service_duration,
                  priceType: open.price_type,
                  inclusions: open.inclusions.join("\n"),
                  cancellationPolicy: open.cancellation_policy,
                  options: open.options.map((o) => ({ name: o.name, price: String(o.extra_price), description: o.description })),
                  photos: open.photos,
                }}
              />
            </div>
          </section>
        )}

        {!open && product.status === "active" && (
          <section className="mt-8 border p-5" data-testid="product-start-revision">
            <p className="font-semibold">내용을 바꾸고 싶나요?</p>
            <p className="mt-2 text-sm text-muted-foreground">수정본을 만들어 심사를 받아요. 승인되기 전까지는 지금 공개된 내용이 그대로 보여요. 반려돼도 기존 상품은 유지돼요.</p>
            <ActionForm action={startProductRevisionAction} hidden={{ id, productId: id }} label="수정본 만들기" variant="default" testId="product-start-revision-form" className="mt-4" />
          </section>
        )}

        {open?.photos?.[0] && !editable && (
          // eslint-disable-next-line @next/next/no-img-element -- 대표 사진 미리보기
          <img src={publicImageUrl("product-photos", open.photos[0].path) ?? ""} alt="대표 사진" className="mt-6 aspect-[4/3] w-48 object-cover" />
        )}

        {product.status !== "suspended" && (
          <section className="mt-8 border p-5" data-testid="product-schedule-link">
            <p className="font-semibold">예약 가능 날짜</p>
            <p className="mt-2 text-sm text-muted-foreground">예약을 받을 수 있는 날을 달력에서 표시해요. 공개 중인 상품에만 고객에게 보여요.</p>
            <Button asChild variant="outline" className="mt-4"><Link href={`/provider/products/${id}/schedule`}>날짜 관리</Link></Button>
          </section>
        )}

        {product.status !== "suspended" && (
          <section className="mt-8 border p-5" data-testid="product-team-manage">
            <p className="font-semibold">함께하는 메이트 (팀 상품)</p>
            <p className="mt-2 text-sm text-muted-foreground">다른 메이트를 초대해 한 상품으로 함께 판매해요. 상대가 수락해야 고객에게 보여요. 예약과 일정은 내가 대표로 관리해요.</p>
            {team.length > 0 && (
              <ul className="mt-4 divide-y divide-border">
                {team.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="product-team-member" data-status={t.status}>
                    <span className="text-sm"><Link href={`/providers/${t.slug}`} className="font-semibold underline-offset-4 hover:underline">{t.name}</Link> · {t.category_name}{t.role_note ? ` · ${t.role_note}` : ""} <span className="text-muted-foreground">({TEAM_STATUS_LABEL[t.status]})</span></span>
                    <ActionForm action={removeTeamMemberAction} hidden={{ id: t.id, productId: id }} label="빼기" confirmText="이 메이트를 팀에서 뺄까요?" testId="team-remove-form" />
                  </li>
                ))}
              </ul>
            )}
            <TeamInviteForm productId={id} />
          </section>
        )}

        <section className="mt-10" data-testid="product-versions">
          <h2 className="text-lg font-semibold">심사 이력</h2>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {versions.map((v) => (
              <li key={v.version_id} className="border px-4 py-3" data-testid="product-version-item" data-version-status={v.status}>
                <span className="font-medium">버전 {v.version_no}</span> · {VERSION_STATUS_LABEL[v.status]}{v.is_published ? " (현재 공개)" : ""}
                {v.title && <span className="text-muted-foreground"> · {v.title}</span>}
                {v.reviewed_at && <span className="text-muted-foreground"> · {formatDateTime(v.reviewed_at)}</span>}
                {v.review_note && v.status !== "approved" && <p className="mt-1 text-muted-foreground">사유: {v.review_note}</p>}
              </li>
            ))}
          </ul>
        </section>

        {product.status !== "suspended" && (
          <div className="mt-10">
            <ActionForm
              action={setProductArchivedAction}
              hidden={{ id, productId: id, archive: product.status === "archived" ? "0" : "1" }}
              label={product.status === "archived" ? "보관 해제" : "상품 보관 (고객에게 숨김)"}
              confirmText={product.status === "archived" ? undefined : "보관하면 고객에게 보이지 않아요. 계속할까요?"}
              testId="product-archive-form"
            />
          </div>
        )}
        <Button asChild variant="outline" className="mt-8"><Link href="/provider/products">목록으로</Link></Button>
      </main>
      <SiteFooter />
    </>
  );
}
