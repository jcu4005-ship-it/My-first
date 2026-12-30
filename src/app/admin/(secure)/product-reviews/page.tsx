import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { listReviewsForAdmin } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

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
      <h1 className="mb-6 font-display text-3xl font-bold">상품 후기</h1>
      <nav className="mb-6 flex gap-2" aria-label="후기 상태">
        {[{ k: "shown", l: "공개 중", href: "/admin/product-reviews" }, { k: "hidden", l: "숨김", href: "/admin/product-reviews?tab=hidden" }].map((t) => (
          <Link key={t.k} href={t.href} aria-current={(t.k === "hidden") === hidden ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center border px-3 text-sm", (t.k === "hidden") === hidden ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>{t.l}</Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-product-reviews-empty">{hidden ? "숨긴 후기가 없어요." : "공개 중인 후기가 없어요."}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.review_id} className="border p-4" data-testid="admin-product-review" data-body={r.body}>
              <p className="font-semibold">{r.product_title} <span className="font-normal text-muted-foreground">· {r.provider_name}</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{r.author} · 별점 {r.rating}점 · {formatDateTime(r.created_at)}</p>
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
