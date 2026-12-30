import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime } from "@/lib/format";
import { DISPUTE_CATEGORY_LABEL, DISPUTE_STATUS_LABEL, listDisputesForAdmin } from "@/lib/products/disputes";
import { cn } from "@/lib/utils";

import { HandleForm } from "./handle-form";

export const metadata: Metadata = { title: "예약 분쟁" };
export const instant = false;

const TONE = { open: "accent", in_review: "warn", resolved: "ok", dismissed: "muted" } as const;

export default async function AdminDisputesPage({ searchParams }: PageProps<"/admin/disputes">) {
  await requireAdmin("/admin/disputes");
  const sp = (await searchParams) as { tab?: string };
  const done = sp.tab === "done";
  const all = await listDisputesForAdmin();
  const active = all.filter((d) => d.status === "open" || d.status === "in_review");
  const closed = all.filter((d) => d.status === "resolved" || d.status === "dismissed");
  const rows = done ? closed : active;
  return (
    <div data-testid="admin-disputes">
      <h1 className="mb-6 font-display text-3xl font-bold">예약 분쟁</h1>
      <p className="mb-6 text-sm text-muted-foreground">양쪽 내용을 확인하고 처리 기록을 남겨요. 환불·정산은 이 화면에서 처리하지 않아요(정책 확정 전).</p>
      <nav className="mb-6 flex gap-2" aria-label="신고 상태">
        <Link href="/admin/disputes" aria-current={!done ? "page" : undefined} className={cn("inline-flex min-h-11 items-center border px-3 text-sm", !done ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>진행 중 {active.length}</Link>
        <Link href="/admin/disputes?tab=done" aria-current={done ? "page" : undefined} className={cn("inline-flex min-h-11 items-center border px-3 text-sm", done ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>처리 완료 {closed.length}</Link>
      </nav>
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-disputes-empty">{done ? "처리 완료된 신고가 없어요." : "진행 중인 신고가 없어요."}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((d) => (
            <li key={d.dispute_id} className="border p-4" data-testid="admin-dispute" data-status={d.status} data-body={d.body}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{d.product_title}</span>
                <StatusPill tone={TONE[d.status]}>{DISPUTE_STATUS_LABEL[d.status]}</StatusPill>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">행사일 {formatDate(d.event_day)} · 고객 {d.customer_nickname} · 메이트 {d.provider_name} · {d.opener_role === "customer" ? "고객" : "메이트"}가 접수 · {formatDateTime(d.created_at)}</p>
              <p className="mt-3 text-sm font-medium">{DISPUTE_CATEGORY_LABEL[d.category]}</p>
              <p className="mt-1 whitespace-pre-line text-sm">{d.body}</p>
              {d.counter_statement ? <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground">상대방 의견: {d.counter_statement}</p> : <p className="mt-3 text-xs text-muted-foreground">상대방 의견 없음</p>}
              {d.admin_note && <p className="mt-3 text-sm">처리 메모: {d.admin_note}</p>}
              {(d.status === "open" || d.status === "in_review") && <HandleForm id={d.dispute_id} current={d.status} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
