import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "관리자" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

export default async function Page() {
  const admin = await requireAdmin("/admin");
  const supabase = await createSupabaseServerClient();
  const [support, wp] = await Promise.all([
    supabase.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.rpc("admin_wedding_pending_counts"),
  ]);
  // 웨딩·행사 커머스: 심사 대기 상품 / 입점 심사 대기 / 진행 중 분쟁
  const weddingPending = (wp.data as { products_pending: number; provider_applications_pending: number; disputes_pending: number }[] | null)?.[0];
  const cards = [
    { href: "/admin/providers", label: "입점 심사 대기 전문가", value: Number(weddingPending?.provider_applications_pending ?? 0) },
    { href: "/admin/products", label: "심사 대기 상품", value: Number(weddingPending?.products_pending ?? 0) },
    { href: "/admin/disputes", label: "처리할 예약 분쟁", value: Number(weddingPending?.disputes_pending ?? 0) },
    { href: "/admin/support", label: "답변 대기 문의", value: support.count ?? 0 },
  ];
  return (
    <div data-testid="admin-dashboard">
      <h1 className="mt-1 font-display text-3xl font-bold">운영 대시보드</h1>
      <p className="mt-2 text-sm text-muted-foreground">{admin.nickname}님 · 2단계 인증 완료</p>
      <h2 className="mt-8 text-sm font-semibold text-muted-foreground">오늘 처리할 일</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="block rounded-xl border p-5 hover:border-foreground">
              <p className="text-sm text-muted-foreground">{c.label}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{c.value}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
