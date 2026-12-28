import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { DISPUTE_CATEGORY_LABEL, DISPUTE_STATUS_LABEL, getMyDisputes } from "@/lib/products/disputes";
import { formatDate, formatDateTime } from "@/lib/format";

import { respondDisputeAction } from "./actions";

export const metadata: Metadata = { title: "신고 내역" };
export const instant = false;

const TONE = { open: "accent", in_review: "warn", resolved: "ok", dismissed: "muted" } as const;

export default async function MyDisputesPage({ searchParams }: PageProps<"/me/disputes">) {
  await requireActiveMember("/me/disputes");
  const sp = await searchParams;
  const items = await getMyDisputes();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="my-disputes-page">
        <Link href="/me/reservations" className="text-sm text-muted-foreground">← 내 예약 요청</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">신고 내역</h1>
        {sp.opened === "1" && <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="dispute-opened">신고를 접수했어요. 상대방에게 알림이 가고, 운영팀이 확인해요.</p>}
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="my-disputes-empty"><p className="font-semibold">접수된 신고가 없어요</p></div>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((d) => (
              <li key={d.dispute_id} className="border p-4" data-testid="my-dispute" data-status={d.status}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{d.product_title}</span>
                  <StatusPill tone={TONE[d.status]}>{DISPUTE_STATUS_LABEL[d.status]}</StatusPill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">행사일 {formatDate(d.event_day)} · {d.i_opened ? "내가 접수" : "상대방이 접수"} · {formatDateTime(d.created_at)}</p>
                <p className="mt-3 text-sm font-medium">{DISPUTE_CATEGORY_LABEL[d.category]}</p>
                <p className="mt-1 whitespace-pre-line text-sm">{d.body}</p>
                {d.counter_statement && <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground" data-testid="dispute-counter">{d.i_opened ? "상대방 의견" : "내 의견"}: {d.counter_statement}</p>}
                {d.admin_note && <p className="mt-3 bg-notice px-3 py-2 text-sm text-notice-foreground" data-testid="dispute-admin-note">운영팀 처리 메모: {d.admin_note}</p>}
                {!d.i_opened && !d.counter_statement && (d.status === "open" || d.status === "in_review") && (
                  <ActionForm action={respondDisputeAction} hidden={{ id: d.dispute_id }} label="의견 남기기" note={{ name: "statement", placeholder: "내 의견 (한 번만 남길 수 있어요)" }} testId="dispute-respond-form" className="mt-3" />
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
