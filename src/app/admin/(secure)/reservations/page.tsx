import type { Metadata } from "next";
import { CalendarCheck, CalendarX, Hourglass, TriangleAlert } from "lucide-react";

import { StatusPill } from "@/components/forms/controls";
import { AdminSearch, hit, readQ } from "@/components/shell/admin-search";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Help } from "@/components/shell/help";
import { Dot } from "@/components/layout/dot";
import { LineHead } from "@/components/shell/line-head";
import { LineRow } from "@/components/shell/line-row";
import { Go } from "@/components/ui/go";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate } from "@/lib/format";
import { CONSISTENCY_LABEL, RESERVATION_TONE, listConsistencyIssues, listReservationsForAdmin } from "@/lib/products/disputes";
import { RESERVATION_STATUS_LABEL } from "@/lib/products/reservations";

export const metadata: Metadata = { title: "예약 조회" };
export const instant = false;

const TABS = [
  { key: "", label: "전체" },
  { key: "requested", label: "응답 대기" },
  { key: "awaiting_payment", label: "결제 대기" },
  { key: "accepted", label: "확정" },
  { key: "declined", label: "거절" },
  { key: "cancelled", label: "취소" },
] as const;

export default async function AdminReservationsPage({ searchParams }: PageProps<"/admin/reservations">) {
  await requireAdmin("/admin/reservations");
  const sp = (await searchParams) as { status?: string; q?: string };
  const q = readQ(sp.q);
  const status = TABS.find((t) => t.key === sp.status)?.key ?? "";
  const [found, issues] = await Promise.all([listReservationsForAdmin(status || undefined), listConsistencyIssues()]);
  const rows = found.filter((r) => hit(q, r.product_title, r.customer_nickname, r.provider_name, r.event_day, formatDate(r.event_day)));
  const at = (key: string) => { const p = new URLSearchParams([...(key ? [["status", key]] : []), ...(q ? [["q", q]] : [])]).toString(); return p ? `/admin/reservations?${p}` : "/admin/reservations"; };
  return (
    <div data-testid="admin-reservations">
      <h1 className="mb-6">예약 조회</h1>
      <Help lead="고객과 메이트의 예약을 보는 화면입니다.">
        <p>예약을 받거나 거절하는 것은 메이트가 합니다.</p><p>신고 처리는 &lsquo;예약 분쟁&rsquo;에서 합니다.</p><p>확정된 예약은 상세 화면에서 사유를 적고 취소할 수 있습니다. 환불과 정산은 하지 않습니다.</p>
      </Help>
      {issues.length > 0 && (
        <details className="pane mb-6 px-4" data-testid="consistency-issues">
          <summary className="row">확인이 필요한 예약 {issues.length}건<Go /></summary>
          <ul className="line-list border-b-0!">
            {issues.map((i) => <LineRow key={`${i.kind}-${i.reservation_id}`} href={`/admin/reservations/${i.reservation_id}`} name={i.product_title} face={<Dot icon={TriangleAlert} hue="butter" />} sub={[CONSISTENCY_LABEL[i.kind], formatDate(i.event_day)]} />)}
          </ul>
        </details>
      )}
      <AdminSearch action="/admin/reservations" q={q} label="예약 검색" placeholder="상품, 고객, 메이트, 행사일" keep={{ status }} />
      <AdminTabs label="예약 상태" items={TABS.map((t) => ({ href: at(t.key), name: t.label, on: status === t.key }))} />
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-reservations-empty">{q ? `"${q}"에 맞는 예약이 없습니다.` : "예약이 없습니다."}</p>
      ) : (
        <><LineHead name="상품" cols={["행사일", "고객", "메이트"]} />
        <ul className="line-list">
          {rows.map((r) => (
            <LineRow key={r.reservation_id} href={`/admin/reservations/${r.reservation_id}`} name={r.product_title} face={<Dot icon={r.status === "accepted" ? CalendarCheck : r.status === "requested" || r.status === "awaiting_payment" ? Hourglass : CalendarX} hue={r.status === "accepted" ? "sage" : r.status === "requested" ? "butter" : "peach"} />} data-testid="admin-reservation" data-status={r.status} data-title={r.product_title}
              status={<><StatusPill tone={RESERVATION_TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>{r.open_disputes > 0 && <StatusPill tone="warn">신고 {r.open_disputes}건</StatusPill>}</>}
              sub={[formatDate(r.event_day), r.customer_nickname, r.provider_name]} />
          ))}
        </ul></>
      )}
    </div>
  );
}
