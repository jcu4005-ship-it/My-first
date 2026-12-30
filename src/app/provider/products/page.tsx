import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { PRODUCT_STATUS_LABEL, VERSION_STATUS_LABEL, getMyProducts } from "@/lib/products/queries";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { getMyBusinessStatus, getMyProviderProfile } from "@/lib/providers/queries";

import { createProductAction } from "./actions";

export const metadata: Metadata = { title: "내 상품" };
export const instant = false;

/** 사업자 상품 목록: 공개 중인 내용과 수정·심사 중인 내용을 따로 보여 준다 */
export default async function ProviderProductsPage() {
  const member = await requireActiveMember("/provider/products");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [products, business, mine, tree] = await Promise.all([getMyProducts(), getMyBusinessStatus(), getMyProviderCategories(), getCategoryTree()]);
  const services = [...new Set([profile.category_slug, ...(mine?.services ?? [])])].map((s) => ({ value: s, label: nameOf(tree.services, s) }));
  const canSell = business?.can_sell === true && profile.status === "approved";

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-products-page">
        <h1>내 상품</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          상품을 만들어 심사를 요청하면 운영팀이 확인해요. 승인된 상품만 고객에게 보여요.
        </p>

        {!canSell && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-products-blocked">
            {business?.change_pending
              ? "사업자 정보 변경을 심사 중이라 새 상품 만들기와 심사 요청이 멈춰 있어요. 이미 공개된 상품은 그대로 보여요."
              : "사업자 확인이 끝난 메이트만 상품을 만들 수 있어요."}
          </p>
        )}

        {canSell && (
          <ActionForm action={createProductAction} hidden={services.length > 1 ? {} : { category: profile.category_slug }} choice={services.length > 1 ? { name: "category", label: "대표 직군", options: services } : undefined} label="새 상품 만들기" variant="default" size="default" testId="product-create-form" className="mt-6" />
        )}

        {products.length === 0 ? (
          <p className="mt-10 text-sm text-muted-foreground" data-testid="provider-products-empty">아직 만든 상품이 없어요.</p>
        ) : (
          <ul className="mt-8 flex flex-col gap-4" data-testid="provider-products-list">
            {products.map((p) => (
              <li key={p.product_id} className="border-t pt-5" data-testid="provider-product-item" data-product-status={p.status}>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/provider/products/${p.product_id}`} className="flex min-h-11 w-full items-center text-[17px] leading-snug tracking-[-0.035em] break-keep underline-offset-4 hover:underline">
                    {p.published_title || p.open_title || "(제목 없음)"}
                  </Link>
                  <StatusPill tone={p.is_public ? "ok" : "muted"}>{p.is_public ? "공개 중" : PRODUCT_STATUS_LABEL[p.status]}</StatusPill>
                  {p.open_status && <StatusPill tone={p.open_status === "revision_requested" ? "warn" : "accent"}>{p.published_version_id ? "수정본 " : ""}{VERSION_STATUS_LABEL[p.open_status]}</StatusPill>}
                </div>
                {p.published_price != null && <p className="mt-2 text-sm text-muted-foreground">공개 중인 기본 가격 {formatPrice(p.published_price)}</p>}
                {p.open_status === "revision_requested" && p.open_review_note && (
                  <p className="mt-2 bg-notice px-3 py-2 text-sm text-notice-foreground">운영팀 요청: {p.open_review_note}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        <Button asChild variant="outline" className="mt-8"><Link href="/provider">메이트 공간으로</Link></Button>
      </main>
      <SiteFooter />
    </>
  );
}
