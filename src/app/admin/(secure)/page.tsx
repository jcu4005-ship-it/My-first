import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MessageCircle, PackageCheck, Receipt, Scale, UserCheck } from "lucide-react";

import { requireAdmin } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "관리자" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

export default async function Page() {
  const admin = await requireAdmin("/admin");
  const supabase = await createSupabaseServerClient();
  const [support, wp, overview] = await Promise.all([
    supabase.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.rpc("admin_wedding_pending_counts"),
    supabase.rpc("admin_business_overview"),
  ]);
  // 웨딩·행사 커머스: 심사 대기 상품 / 입점 심사 대기 / 진행 중 분쟁
  const weddingPending = (wp.data as { products_pending: number; provider_applications_pending: number; disputes_pending: number }[] | null)?.[0];
  const o = overview.data as { members: number; providers: number; reservations_open: number; reservations_confirmed: number; reservations_cancelled: number; agreed_total: number; test_paid_total: number; refund_required: number; categories: { name: string; count: number; total: number }[] } | null;
  const won = (n: number) => `${Number(n).toLocaleString("ko-KR")}원`;
  const cards = [
    { href: "/admin/providers", label: "입점 심사", icon: UserCheck, value: Number(weddingPending?.provider_applications_pending ?? 0) },
    { href: "/admin/products", label: "상품 검수", icon: PackageCheck, value: Number(weddingPending?.products_pending ?? 0) },
    { href: "/admin/disputes", label: "예약 분쟁", icon: Scale, value: Number(weddingPending?.disputes_pending ?? 0) },
    { href: "/admin/payments", label: "환불 검토", icon: Receipt, value: Number(o?.refund_required ?? 0) },
    { href: "/admin/support", label: "고객 문의", icon: MessageCircle, value: support.count ?? 0 },
  ];
  return (
    <div data-testid="admin-dashboard">
      <section>
          <h1>운영 대시보드</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">{admin.nickname}님 · 2단계 인증 완료</p>
          {o && <div className="mt-8 border-y py-5"><p className="text-[14px]">확정 거래 금액</p><p className="serif mt-1 text-[34px] tabular-nums">{won(o.agreed_total)}</p></div>}
          <h2 className="sr-only">오늘 처리할 일</h2>
          <ul className="mt-3">
            {cards.map((c) => (
              <li key={c.href} className="border-b">
                <Link href={c.href} className="flex min-h-[72px] items-center gap-4"><span className="flex size-11 items-center justify-center "><c.icon aria-hidden className="size-5" strokeWidth={1.4} /></span><span className="flex-1"><span className="block text-[15px] font-medium">{c.label}</span><span className="block text-[13px] text-muted-foreground tabular-nums">{c.value}건 대기 중</span></span><ChevronRight aria-hidden className="size-4" /></Link>
              </li>
            ))}
          </ul>
      </section>
      {o ? (
        <>
          <h2 className="mt-10 text-sm font-semibold text-muted-foreground">전체 현황</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="admin-overview">
            {[["회원", `${o.members}명`], ["활동 중인 메이트", `${o.providers}명`], ["응답 대기 예약", `${o.reservations_open}건`], ["확정 예약", `${o.reservations_confirmed}건`], ["취소된 예약", `${o.reservations_cancelled}건`], ["확정 거래 금액", won(o.agreed_total)], ["테스트 결제 금액", won(o.test_paid_total)], ["플랫폼 수익", "추후 사업 결정 필요"]].map(([k, v]) => (
              <div key={k} className="rounded-xl border p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-bold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-muted-foreground">확정 거래 금액은 확정된 예약의 등록·합의 금액 합계예요. 실제로 받은 돈이 아니에요.</p>
          <h2 className="mt-10 text-sm font-semibold text-muted-foreground">분야별 확정 예약</h2>
          {o.categories.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">아직 확정된 예약이 없어요.</p> : (
            <table className="mt-3 w-full max-w-xl text-sm"><thead><tr className="border-b text-left"><th className="py-2 font-medium">분야</th><th className="text-right font-medium">건수</th><th className="text-right font-medium">금액</th></tr></thead>
              <tbody>{o.categories.map((c) => <tr key={c.name} className="border-b"><td className="py-2">{c.name}</td><td className="text-right tabular-nums">{c.count}</td><td className="text-right tabular-nums">{won(c.total)}</td></tr>)}</tbody></table>
          )}
        </>
      ) : <p className="mt-10 text-sm text-destructive">전체 현황을 불러오지 못했어요.</p>}
    </div>
  );
}
