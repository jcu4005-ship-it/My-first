import type { Metadata } from "next";

import { requireAdmin } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { CategoryForm } from "./category-form";

export const metadata: Metadata = { title: "분야 관리" };
export const instant = false;

export type CategoryRow = { slug: string; name: string; description: string; sort_order: number; is_active: boolean; provider_count: number; product_count: number };

export default async function AdminCategoriesPage() {
  await requireAdmin("/admin/categories");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_categories");
  if (error) throw new Error(`분야 조회 실패: ${error.message}`);
  const rows = (data ?? []) as CategoryRow[];
  return (
    <div data-testid="admin-categories">
      <h1 className="mb-3 font-display text-3xl font-bold">분야 관리</h1>
      <p className="mb-6 text-sm text-muted-foreground">고객 화면과 입점 신청에 보이는 분야예요. 숨기면 새로 고를 수 없고, 이미 등록된 메이트와 상품은 지워지지 않아요.</p>
      <ul className="flex flex-col gap-2">
        {rows.map((c) => (
          <li key={c.slug} data-testid="admin-category" data-slug={c.slug}>
            <details className="border p-4">
              <summary className="cursor-pointer text-sm"><span className="font-semibold">{c.name}</span> <span className="text-muted-foreground">· 메이트 {c.provider_count}명 · 상품 {c.product_count}개{c.is_active ? "" : " · 숨김"}</span></summary>
              <CategoryForm row={c} />
            </details>
          </li>
        ))}
      </ul>
      <section className="mt-10"><h2 className="font-semibold">새 분야 추가</h2><CategoryForm /></section>
    </div>
  );
}
