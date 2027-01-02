import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { MatePage } from "@/components/mate/mate-page";
import { Cover } from "@/components/media/cover";
import { getProductThumbs } from "@/lib/products/public-queries";
import { requireActiveMember } from "@/lib/auth/guards";
import { isHall } from "@/lib/products/hall-quote";
import { formatPrice } from "@/lib/format";
import { PRODUCT_STATUS_LABEL, VERSION_STATUS_LABEL, getMyProducts } from "@/lib/products/queries";
import { getProviderReservations } from "@/lib/products/reservations";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { getMyBusinessStatus, getMyProviderProfile } from "@/lib/providers/queries";

import { createProductAction } from "./actions";

export const metadata: Metadata = { title: "상품" };
export const instant = false;

/** 사업자 상품 목록: 공개 중인 내용과 수정·심사 중인 내용을 따로 보여 준다 */
export default async function ProviderProductsPage() {
  const member = await requireActiveMember("/provider/products");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [products, business, mine, tree, reservations] = await Promise.all([getMyProducts(), getMyBusinessStatus(), getMyProviderCategories(), getCategoryTree(), getProviderReservations()]);
  const thumbs = await getProductThumbs(products.filter((p) => p.is_public).map((p) => p.slug));
  const services = [...new Set([profile.category_slug, ...(mine?.services ?? [])])].map((s) => ({ value: s, label: nameOf(tree.services, s) }));
  const canSell = business?.can_sell === true && profile.status === "approved";

  return (
    <MatePage testId="provider-products-page" className="px-5 pt-[11px]">
        <div className="flex items-center justify-between gap-3"><h1 className="m-h1">상품</h1>{products.length > 0 && <Link href="/provider/performance" className="btn w-auto!" data-testid="products-to-performance">성과 보기</Link>}</div>
        <p className="m-body mt-2 text-muted-foreground">
          운영팀이 승인한 상품만 고객에게 보입니다.
        </p>

        {!canSell && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-products-blocked">
            {business?.change_pending
              ? "사업자 정보 변경을 심사 중이라 새 상품 만들기와 심사 요청이 멈춰 있습니다. 이미 공개된 상품은 그대로 보입니다."
              : "사업자 확인이 끝난 메이트만 상품을 만들 수 있습니다."}
          </p>
        )}

        {canSell && (
          <ActionForm action={createProductAction} hidden={services.length > 1 ? {} : { category: profile.category_slug }} choice={services.length > 1 ? { name: "category", label: "대표 직군", options: services } : undefined} label="상품 만들기" variant="default" testId="product-create-form" className="mt-5" buttonClassName="m-btn" />
        )}

        {products.length === 0 ? (
          <div className="mt-6"><EmptyPhoto testId="provider-products-empty" photo="bouquet" title="아직 만든 상품이 없습니다" /></div>
        ) : (
          <ul className="mt-7 border-t border-foreground" data-testid="provider-products-list">
            {products.map((p) => {
              const mineRes = reservations.filter((r) => r.product_id === p.product_id), asked = mineRes.length, done = mineRes.filter((r) => r.status === "accepted").length;
              return (
              <li key={p.product_id} className="border-b border-border py-5" data-testid="provider-product-item" data-product-status={p.status}>
                <div className="flex gap-4">
                  <span className="relative block h-[132px] w-[106px] shrink-0 overflow-hidden bg-muted"><Cover src={thumbs.get(p.slug)?.src} alt="" service={p.category_slug} sizes="106px" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap gap-2">
                      {(p.is_public || p.status !== "active" || !p.open_status) && <StatusPill tone={p.is_public ? "ok" : "muted"}>{p.is_public ? "공개 중" : PRODUCT_STATUS_LABEL[p.status]}</StatusPill>}
                      {p.open_status && <StatusPill tone={p.open_status === "revision_requested" ? "warn" : "accent"}>{p.published_version_id ? "수정본 " : ""}{VERSION_STATUS_LABEL[p.open_status]}</StatusPill>}
                    </div>
                    <h2 className="mt-2 text-[20px]! leading-[1.35]! break-keep">{p.published_title || p.open_title || "(제목 없음)"}</h2>
                    {p.published_price != null && <p className="m-body mt-1">{isHall(p) ? "계약금" : "기본 가격"} <span className="m-strong">{formatPrice(p.published_price)}</span></p>}
                    {(p.is_public || asked > 0) && <p className="m-body text-muted-foreground" data-testid="product-score">요청 {asked}건, 확정 {done}건</p>}
                  </div>
                </div>
                {p.open_status === "revision_requested" && p.open_review_note && <p className="m-note mt-3 bg-notice px-4 py-3">운영팀 요청: {p.open_review_note}</p>}
                {p.is_public && !thumbs.get(p.slug)?.src && <p className="m-note mt-3 bg-notice px-4 py-3" data-testid="product-no-photo">사진이 없는 상품입니다. 지금처럼 계속 공개되지만, 작업 사진을 올리면 고객이 알아보기 쉽습니다.</p>}
                <div className="mt-4 flex gap-2">
                  <Link href={`/provider/products/${p.product_id}`} className="btn m-btn flex-1 basis-0">상품 관리</Link>
                  <Link href={`/provider/products/${p.product_id}/schedule`} className="btn m-btn flex-1 basis-0">날짜 관리</Link>
                </div>
              </li>
              );
            })}
          </ul>
        )}
    </MatePage>
  );
}
