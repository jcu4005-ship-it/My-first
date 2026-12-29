import type { Metadata } from "next";

import { requireAdmin } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { FeeForm } from "./fee-form";

export const metadata: Metadata = { title: "결제 준비" };
export const instant = false;

type Overview = { fee_bps: number; plans_draft: number; gross_draft: number; fee_draft: number; payout_draft: number };

export default async function AdminPaymentsPage() {
  await requireAdmin("/admin/payments");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_payment_overview");
  const o = (data as Overview[] | null)?.[0];
  const bps = o?.fee_bps ?? 1000;
  return (
    <div data-testid="admin-payments">
      <h1 className="mb-6 font-display text-3xl font-bold">결제 준비</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        실제 결제·환불·정산은 아직 없어요(법무·세무·PG 검토 후). 금액이 합의된 예약마다 <strong>예상</strong> 수수료와 사업자 지급액만 기록해 둬요.
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="payments-overview">
        <div className="border p-4"><dt className="text-xs text-muted-foreground">초안 건수</dt><dd className="mt-1 text-xl font-bold">{Number(o?.plans_draft ?? 0)}</dd></div>
        <div className="border p-4"><dt className="text-xs text-muted-foreground">합의 총액</dt><dd className="mt-1 text-xl font-bold">{formatPrice(Number(o?.gross_draft ?? 0))}</dd></div>
        <div className="border p-4"><dt className="text-xs text-muted-foreground">예상 수수료</dt><dd className="mt-1 text-xl font-bold">{formatPrice(Number(o?.fee_draft ?? 0))}</dd></div>
        <div className="border p-4"><dt className="text-xs text-muted-foreground">예상 사업자 지급액</dt><dd className="mt-1 text-xl font-bold">{formatPrice(Number(o?.payout_draft ?? 0))}</dd></div>
      </dl>
      <section className="mt-8">
        <h2 className="font-semibold">수수료율 (현재 {bps / 100}%)</h2>
        <p className="mt-1 text-xs text-muted-foreground">기본값 10%는 임시 기본 정책이에요. 대표가 확정하면 여기서 바꿔요. 이미 만들어진 계획은 바뀌지 않아요.</p>
        <FeeForm percent={bps / 100} />
      </section>
    </div>
  );
}
