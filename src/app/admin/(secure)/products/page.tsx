import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { formatYmd } from "@/lib/format";
import { VERSION_STATUS_LABEL, listProductReviewsForAdmin, type VersionStatus } from "@/lib/products/queries";

export const metadata: Metadata = { title: "상품 심사" };
export const instant = false;

const TABS: { key: VersionStatus; label: string }[] = [
  { key: "submitted", label: "심사 대기" },
  { key: "revision_requested", label: "수정 요청" },
  { key: "approved", label: "공개 중" },
  { key: "rejected", label: "반려" },
];

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireAdmin("/admin/products");
  const sp = (await searchParams) as { tab?: string };
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "submitted";
  const [rows, tree] = await Promise.all([listProductReviewsForAdmin(), getCategoryTree()]);
  const catName = (slug: string) => nameOf(tree.services, slug);
  const shown = rows.filter((r) => r.status === tab);

  return (
    <div>
      <h1 className="mb-6">상품 심사</h1>
      <AdminTabs label="상품 상태" items={TABS.map((t) => ({ href: `/admin/products?tab=${t.key}`, name: t.label, count: rows.filter((r) => r.status === t.key).length, on: tab === t.key }))} />

      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="empty-state">해당 상태의 상품이 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="product-review-list">
          {shown.map((r) => (
            <li key={r.version_id}>
              <Link href={`/admin/products/${r.version_id}`} className="item" data-testid="product-review" data-title={r.title}>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="item-name">{r.title || "(상품명 없음)"}</span><StatusPill tone={r.status === "approved" ? "ok" : r.status === "rejected" ? "muted" : "warn"}>{VERSION_STATUS_LABEL[r.status]}</StatusPill></span>
                  <Facts items={[["메이트", r.provider_name], ["직군", catName(r.category_slug)], ["요청일", r.submitted_at && formatYmd(r.submitted_at)], ["구분", r.is_revision ? `공개 중인 상품의 수정본 (${r.version_no}번째)` : "새 상품"]]} />
                </span>
                <Go />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
