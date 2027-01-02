import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, PackageCheck, Receipt, Scale, UserCheck } from "lucide-react";

import { StatusPill } from "@/components/forms/controls";
import { LineHead } from "@/components/shell/line-head";
import { LineRow } from "@/components/shell/line-row";
import { requireAdmin } from "@/lib/auth/guards";
import { formatYmd } from "@/lib/format";
import { listDisputesForAdmin } from "@/lib/products/disputes";
import { listProductReviewsForAdmin } from "@/lib/products/queries";
import { kstToday } from "@/lib/products/schedule";
import { listProviderApplicationsForAdmin } from "@/lib/providers/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "관리자" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

/** 접수한 날부터 오늘까지 (한국 날짜 기준) */
const waitingDays = (at: string) => Math.max(0, Math.round((Date.parse(kstToday()) - Date.parse(new Date(Date.parse(at) + 9 * 3_600_000).toISOString().slice(0, 10))) / 86_400_000));

export default async function Page() {
  const admin = await requireAdmin("/admin");
  const supabase = await createSupabaseServerClient();
  const [apps, products, disputes, support, wp, overview] = await Promise.all([
    listProviderApplicationsForAdmin(), listProductReviewsForAdmin(), listDisputesForAdmin(),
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
    { href: "/admin/products", label: "상품 심사", icon: PackageCheck, value: Number(weddingPending?.products_pending ?? 0) },
    { href: "/admin/disputes", label: "예약 분쟁", icon: Scale, value: Number(weddingPending?.disputes_pending ?? 0) },
    { href: "/admin/payments", label: "환불 검토", icon: Receipt, value: Number(o?.refund_required ?? 0) },
    { href: "/admin/support", label: "고객 문의", icon: MessageCircle, value: support.count ?? 0 },
  ];
  // 들어온 지 오래된 심사와 분쟁부터 (문의와 환불은 각 화면에서)
  const queue = [
    ...apps.filter((a) => a.status === "submitted" || a.status === "reviewing").map((a) => ({ kind: "입점 심사", name: a.display_name || "(이름 없음)", who: a.headline, at: a.submitted_at, href: `/admin/providers/${a.id}` })),
    ...products.filter((p) => p.status === "submitted").map((p) => ({ kind: "상품 심사", name: p.title || "(상품명 없음)", who: p.provider_name, at: p.submitted_at, href: `/admin/products/${p.version_id}` })),
    ...disputes.filter((d) => d.status === "open" || d.status === "in_review").map((d) => ({ kind: "예약 분쟁", name: d.product_title, who: d.provider_name, at: d.created_at, href: "/admin/disputes" })),
  ].flatMap((w) => (w.at ? [{ ...w, at: w.at, days: waitingDays(w.at) }] : [])).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 8);
  const todo = cards.reduce((n, c) => n + c.value, 0);
  const top = Math.max(1, ...(o?.categories ?? []).map((c) => c.count));
  return (
    <div data-testid="admin-dashboard">
      <section>
        <div className="pb-5">
          <h1>운영 대시보드</h1>
          <p className="mt-1 text-sm">{admin.nickname}님, 2단계 인증을 마쳤습니다.</p>
          <p className="mt-5 text-sm">지금 처리할 일</p>
          <p className="text-[34px] leading-tight font-semibold tabular-nums" data-testid="admin-todo-total">{todo}건</p>
        </div>
        <ul className="worktabs" aria-label="업무별 남은 일">
          {cards.map((c) => <li key={c.href}><Link href={c.href} data-zero={c.value === 0 || undefined}><c.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.8} /><span>{c.label}</span><strong className="tabular-nums">{c.value}</strong></Link></li>)}
        </ul>
        <h2 className="mt-8">오래 기다린 순서</h2>
        {queue.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">심사와 분쟁 가운데 기다리는 건이 없습니다.</p> : (
          <><div className="mt-3"><LineHead face={false} name="이름" status="기다린 날" cols={["업무", "메이트", "접수한 날"]} /></div><ul className="line-list" data-testid="admin-queue">
            {queue.map((w) => <LineRow key={w.href} href={w.href} name={w.name} status={<StatusPill tone={w.days >= 3 ? "warn" : "muted"}>{w.days === 0 ? "오늘" : `${w.days}일째`}</StatusPill>} sub={[w.kind, w.who, `${formatYmd(w.at)} 접수`]} />)}
          </ul></>
        )}
      </section>
      {o ? (
        <>
          <h2 className="mt-10">전체 현황</h2>
          <dl className="ledger mt-3 max-w-2xl" data-testid="admin-overview">
            {([["확정 거래 금액", won(o.agreed_total)], ["회원", `${o.members}명`], ["활동 중인 메이트", `${o.providers}명`], ["응답 대기 예약", `${o.reservations_open}건`], ["확정 예약", `${o.reservations_confirmed}건`], ["취소된 예약", `${o.reservations_cancelled}건`], ["테스트 결제 금액", won(o.test_paid_total)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <p className="mt-2 text-sm text-muted-foreground">확정 거래 금액은 실제로 받은 돈이 아니라 합의한 금액의 합계입니다.</p>
          <h2 className="mt-10">분야별 확정 예약</h2>
          {o.categories.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">아직 확정된 예약이 없습니다.</p> : (
            <div className="mt-3 max-w-2xl border-y border-[var(--rule)] py-4">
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
      ) : <p className="mt-10 text-sm text-destructive">전체 현황을 불러오지 못했습니다.</p>}
    </div>
  );
}
