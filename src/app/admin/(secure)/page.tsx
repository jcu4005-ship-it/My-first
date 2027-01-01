import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, CalendarX, HandCoins, Hourglass, MessageCircle, PackageCheck, Receipt, Scale, Store, UserCheck, Users } from "lucide-react";

import { Dot } from "@/components/layout/dot";
import { Go } from "@/components/ui/go";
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
    { href: "/admin/providers", hue: "rose" as const, label: "입점 심사", icon: UserCheck, value: Number(weddingPending?.provider_applications_pending ?? 0) },
    { href: "/admin/products", hue: "peach" as const, label: "상품 심사", icon: PackageCheck, value: Number(weddingPending?.products_pending ?? 0) },
    { href: "/admin/disputes", hue: "butter" as const, label: "예약 분쟁", icon: Scale, value: Number(weddingPending?.disputes_pending ?? 0) },
    { href: "/admin/payments", hue: "sage" as const, label: "환불 검토", icon: Receipt, value: Number(o?.refund_required ?? 0) },
    { href: "/admin/support", hue: "sky" as const, label: "고객 문의", icon: MessageCircle, value: support.count ?? 0 },
  ];
  const todo = cards.reduce((n, c) => n + c.value, 0);
  const top = Math.max(1, ...(o?.categories ?? []).map((c) => c.count));
  return (
    <div data-testid="admin-dashboard">
      <section>
        <div className="admin-head rounded-3xl p-5 sm:p-7">
          <h1>운영 대시보드</h1>
          <p className="mt-1 text-sm">{admin.nickname}님, 2단계 인증을 마쳤습니다.</p>
          <p className="mt-5 text-sm">지금 처리할 일</p>
          <p className="text-[44px] leading-tight font-semibold tabular-nums" data-testid="admin-todo-total">{todo}건</p>
        </div>
        <h2 className="mt-8">처리할 일</h2>
        <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {cards.map((c, i) => (
            <li key={c.href} className={i === 0 ? "max-lg:col-span-2" : undefined}>
              <Link href={c.href} className="todo h-full" data-hue={c.hue} data-zero={c.value === 0 || undefined}>
                <span className="flex items-center justify-between"><Dot icon={c.icon} hue={c.hue} /><Go /></span>
                <span className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="text-[17px] font-semibold">{c.label}</span><span className={c.value > 0 ? "text-[28px] leading-none font-semibold tabular-nums" : "text-muted-foreground"}>{c.value > 0 ? `${c.value}건` : "없음"}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {o ? (
        <>
          <h2 className="mt-10">전체 현황</h2>
          <div className="pane mt-3 flex items-center gap-4 p-5"><Dot icon={HandCoins} hue="sage" /><div><p>확정 거래 금액</p><p className="text-[30px] leading-tight font-semibold tabular-nums">{won(o.agreed_total)}</p></div></div>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="admin-overview">
            {([["회원", `${o.members}명`, Users, "sky"], ["활동 중인 메이트", `${o.providers}명`, Store, "sage"], ["응답 대기 예약", `${o.reservations_open}건`, Hourglass, "butter"], ["확정 예약", `${o.reservations_confirmed}건`, CalendarCheck, "rose"], ["취소된 예약", `${o.reservations_cancelled}건`, CalendarX, "peach"], ["테스트 결제 금액", won(o.test_paid_total), Receipt, "lilac"]] as const).map(([k, v, Icon, hue]) => (
              <div key={k} className="pane p-4"><dt className="text-sm text-muted-foreground"><span className="mb-3 block"><Dot icon={Icon} hue={hue} /></span>{k}</dt><dd className="text-[22px] font-semibold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-muted-foreground">확정 거래 금액은 실제로 받은 돈이 아니라 합의한 금액의 합계입니다.</p>
          <h2 className="mt-10">분야별 확정 예약</h2>
          {o.categories.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">아직 확정된 예약이 없어요.</p> : (
            <div className="pane mt-3 max-w-2xl p-5">
              <table className="w-full"><thead className="sr-only"><tr><th>분야</th><th>건수</th><th>금액</th></tr></thead>
                <tbody>{o.categories.map((c) => (
                  <tr key={c.name} className="grid grid-cols-[1fr_auto] gap-x-3 pb-3 last:pb-0" title={`${c.name} ${c.count}건, ${won(c.total)}`}>
                    <td className="py-0! font-semibold">{c.name}</td>
                    <td className="py-0! text-right tabular-nums"><span className="bar-value font-semibold">{c.count}건</span></td>
                    <td className="col-span-2 py-0!"><span aria-hidden className="bar-track mt-1"><span className="bar-fill" style={{ width: `${(c.count / top) * 100}%` }} /></span><span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">{won(c.total)}</span></td>
                  </tr>
                ))}</tbody></table>
            </div>
          )}
        </>
      ) : <p className="mt-10 text-sm text-destructive">전체 현황을 불러오지 못했어요.</p>}
    </div>
  );
}
