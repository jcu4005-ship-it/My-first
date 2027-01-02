import type { Metadata } from "next";

import { ActionForm } from "@/components/forms/action-form";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Facts } from "@/components/shell/facts";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { listReviewsForAdmin } from "@/lib/products/reservations";

import { hideProductReviewAction } from "./actions";

export const metadata: Metadata = { title: "상품 후기" };
export const instant = false;

export default async function AdminProductReviewsPage({ searchParams }: PageProps<"/admin/product-reviews">) {
  await requireAdmin("/admin/product-reviews");
  const sp = (await searchParams) as { tab?: string };
  const hidden = sp.tab === "hidden";
  const rows = await listReviewsForAdmin(hidden);
  return (
    <div data-testid="admin-product-reviews">
      <h1 className="mb-6">상품 후기</h1>
      <AdminTabs label="후기 상태" items={[{ href: "/admin/product-reviews", name: "공개 중", on: !hidden }, { href: "/admin/product-reviews?tab=hidden", name: "숨김", on: hidden }]} />
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-product-reviews-empty">{hidden ? "숨긴 후기가 없습니다." : "공개 중인 후기가 없습니다."}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.review_id} className="border p-4" data-testid="admin-product-review" data-body={r.body}>
              <p className="item-name">{r.product_title}</p>
              <Facts items={[["메이트", r.provider_name], ["쓴 사람", r.author], ["별점", `${r.rating}점`], ["쓴 때", formatDateTime(r.created_at)]]} />
              <p className="mt-3 whitespace-pre-line text-sm">{r.body}</p>
              {r.is_hidden && r.hidden_reason && <p className="mt-2 text-xs text-muted-foreground">숨김 사유: {r.hidden_reason}</p>}
              <ActionForm action={hideProductReviewAction} hidden={{ id: r.review_id, hide: r.is_hidden ? "0" : "1" }}
                label={r.is_hidden ? "숨김 풀기" : "숨기기"} note={{ name: "note", placeholder: "사유 (2자 이상)" }} testId="admin-review-hide-form" className="mt-3" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
