import type { Metadata } from "next";

import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime } from "@/lib/format";
import { PLAN_STATUS_LABEL, listEventPlansForAdmin } from "@/lib/plans/queries";

export const metadata: Metadata = { title: "행사 구성 현황" };
export const instant = false;

export default async function AdminPlansPage() {
  await requireAdmin("/admin/plans");
  const plans = await listEventPlansForAdmin();
  return (
    <div data-testid="admin-plans">
      <h1 className="mb-3 font-display text-3xl font-bold">행사 구성 현황</h1>
      <p className="mb-6 text-sm text-muted-foreground">고객이 저장한 행사 구성과 메이트의 참여 답변이에요. 고객이 적은 요청사항과 상세 장소는 여기에 보이지 않아요.</p>
      {plans.length === 0 ? <p className="border border-dashed p-8 text-center text-sm text-muted-foreground">저장된 구성이 없어요.</p> : (
        <ul className="flex flex-col gap-2">
          {plans.map((p) => (
            <li key={p.id} className="border p-4 text-sm" data-testid="admin-plan" data-status={p.status}>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{p.event_type_name} · {formatDate(p.event_day)} · {p.region}</span><StatusPill tone={p.status === "booked" ? "ok" : p.status === "open" ? "accent" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></div>
              <p className="mt-1 text-muted-foreground">고객 {p.customer_nickname} · {p.categories.join(", ")}{p.budget ? ` · 예산 ${p.budget.toLocaleString("ko-KR")}원` : ""} · {formatDateTime(p.created_at)}</p>
              <p className="mt-1">담은 상품 {p.item_count}개 · 물어본 메이트 {p.invited}명 (참여 가능 {p.available}, 추가 상담 {p.consult}, 참여 불가 {p.unavailable})</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
