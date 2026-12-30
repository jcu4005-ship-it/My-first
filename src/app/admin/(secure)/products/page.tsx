import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { formatYmd } from "@/lib/format";
import { VERSION_STATUS_LABEL, listProductReviewsForAdmin, type VersionStatus } from "@/lib/products/queries";
import { cn } from "@/lib/utils";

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
      <h1 className="mb-6 font-display text-3xl font-bold">상품 심사</h1>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="상품 상태">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/products?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center border px-3 text-sm", tab === t.key ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>
            {t.label} {rows.filter((r) => r.status === t.key).length}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="empty-state">해당 상태의 상품이 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="product-review-list">
          {shown.map((r) => (
            <li key={r.version_id}>
              <Link href={`/admin/products/${r.version_id}`} className="flex flex-col gap-2 border p-4 hover:border-foreground sm:flex-row sm:items-center sm:justify-between"
                data-testid="product-review" data-title={r.title}>
                <span>
                  <span className="font-semibold">{r.title || "(상품명 없음)"}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{catName(r.category_slug)} · {r.provider_name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">버전 {r.version_no}{r.is_revision ? " · 수정본 (현재 공개 중인 상품 있음)" : ""}</span>
                </span>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  {r.submitted_at && formatYmd(r.submitted_at)}
                  <StatusPill tone={r.status === "approved" ? "ok" : r.status === "rejected" ? "muted" : "warn"}>{VERSION_STATUS_LABEL[r.status]}</StatusPill>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
