import type { Metadata } from "next";

import { StatusPill } from "@/components/forms/controls";
import { Facts } from "@/components/shell/facts";
import { Help } from "@/components/shell/help";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { FeeForm } from "./fee-form";
import { RefundForm } from "./refund-form";

export const metadata: Metadata = { title: "결제·거래" };
export const instant = false;

type Overview = { fee_bps: number | null; plans_draft: number; gross_draft: number };
type Payment = { payment_id: string; product_title: string; customer_nickname: string; provider_name: string | null; event_day: string; reservation_status: string; amount: number; status: "approved" | "refund_required" | "refunded"; refunded_amount: number | null; created_at: string; history: { event: string; amount: number; note: string | null; at: string }[] | null };
const STATUS = { approved: "테스트 결제 완료", refund_required: "환불 검토 필요", refunded: "테스트 환불 완료" } as const;
const won = (n: number | null | undefined) => `${Number(n ?? 0).toLocaleString("ko-KR")}원`;

export default async function AdminPaymentsPage() {
  await requireAdmin("/admin/payments");
  const supabase = await createSupabaseServerClient();
  const [{ data }, { data: list, error }] = await Promise.all([supabase.rpc("admin_payment_overview"), supabase.rpc("admin_list_payments")]);
  const o = (data as Overview[] | null)?.[0];
  const payments = (list ?? []) as Payment[];
  const bps = o?.fee_bps ?? null;
  return (
    <div data-testid="admin-payments">
      <h1 className="mb-3">결제·거래</h1>
      <Help lead="실제 결제는 아직 연결되지 않았습니다."><p>아래 결제는 모두 테스트 기록이고, 실제 돈은 움직이지 않습니다.</p></Help>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="payments-overview">
        <div data-hue="rose" className="hue rounded-2xl p-4"><dt className="text-sm">금액을 합의한 예약</dt><dd className="mt-1 text-xl font-bold">{Number(o?.plans_draft ?? 0)}건</dd></div>
        <div data-hue="sage" className="hue rounded-2xl p-4"><dt className="text-sm">합의 총액</dt><dd className="mt-1 text-xl font-bold">{won(o?.gross_draft)}</dd></div>
        <div data-hue="butter" className="hue rounded-2xl p-4"><dt className="text-sm">플랫폼 수수료</dt><dd className="mt-1 font-bold" data-testid="fee-state">{bps === null ? "추후 사업 결정 필요" : `${bps / 100}% (적용 전)`}</dd></div>
        <div data-hue="lilac" className="hue rounded-2xl p-4"><dt className="text-sm">메이트 정산</dt><dd className="mt-1 font-bold">추후 사업 결정 필요</dd></div>
      </dl>

      <section className="mt-10">
        <h2 className="font-semibold">결제·환불 기록</h2>
        {error ? <p className="mt-3 text-sm text-destructive">기록을 불러오지 못했어요.</p> : payments.length === 0 ? <p className="mt-3 border border-dashed p-6 text-center text-sm text-muted-foreground">결제 기록이 없어요.</p> : (
          <ul className="mt-3 flex flex-col gap-2">
            {payments.map((p) => (
              <li key={p.payment_id} className="border p-4 text-sm" data-testid="admin-payment" data-status={p.status}>
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="item-name">{p.product_title}</span><StatusPill tone={p.status === "refund_required" ? "warn" : p.status === "approved" ? "ok" : "muted"}>{STATUS[p.status]}</StatusPill></div>
                <Facts items={[["행사일", formatDate(p.event_day)], ["고객", p.customer_nickname], ["메이트", p.provider_name ?? "-"]]} />
                <p className="mt-1 font-semibold">{won(p.amount)}{p.status === "refunded" ? `, 환불 ${won(p.refunded_amount)}` : ""}</p>
                {p.history && <ul className="mt-2 text-muted-foreground">{p.history.map((h, i) => <li key={i}>{formatDateTime(h.at)} {STATUS[h.event as keyof typeof STATUS] ?? h.event}, {won(h.amount)}{h.note ? ` (${h.note})` : ""}</li>)}</ul>}
                {p.status === "refund_required" && <RefundForm id={p.payment_id} max={p.amount} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">수수료율 ({bps === null ? "미정" : `현재 ${bps / 100}%`})</h2>
        <Help lead="정해지기 전에는 비워 두세요." className="mt-1"><p>바꿔도 이미 합의된 예약에는 적용되지 않습니다.</p></Help>
        <FeeForm percent={bps === null ? null : bps / 100} />
      </section>
    </div>
  );
}
