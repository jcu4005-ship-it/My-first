import type { Metadata } from "next";

import { StatusPill } from "@/components/forms/controls";
import { Facts } from "@/components/shell/facts";
import { Help } from "@/components/shell/help";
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
      <h1 className="mb-3">행사 구성 현황</h1>
      <Help lead="고객이 저장한 행사 구성과 메이트의 답변입니다."><p>고객이 적은 요청사항과 상세 장소는 여기에 보이지 않습니다.</p></Help>
      {plans.length === 0 ? <p className="border border-dashed p-8 text-center text-sm text-muted-foreground">저장된 구성이 없습니다.</p> : (
        <ul className="flex flex-col gap-2">
          {plans.map((p) => (
            <li key={p.id} className="border p-4 text-sm" data-testid="admin-plan" data-status={p.status}>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="item-name">{p.event_type_name}, {formatDate(p.event_day)}</span><StatusPill tone={p.status === "booked" ? "ok" : p.status === "open" ? "accent" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></div>
              <Facts items={[["지역", p.region], ["고객", p.customer_nickname], ["직군", p.categories.join(", ")], ["예산", p.budget ? `${p.budget.toLocaleString("ko-KR")}원` : ""], ["담은 상품", `${p.item_count}개`], ["메이트 답변", `${p.invited}명에게 물음 (가능 ${p.available}, 상담 ${p.consult}, 불가 ${p.unavailable})`], ["저장한 때", formatDateTime(p.created_at)]]} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
