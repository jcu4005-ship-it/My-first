import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { BackLink } from "@/components/layout/back-link";
import { Blue } from "@/components/layout/blue";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireMember } from "@/lib/auth/guards";
import { formatShortDateTime } from "@/lib/format";
import { listMyTickets } from "@/lib/support/queries";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE } from "@/lib/support/types";

export const metadata: Metadata = { title: "내 문의" };
export const instant = false;

export default async function MySupportPage() {
  const member = await requireMember("/me/support");
  const tickets = await listMyTickets(member.id);
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6">
        <BackLink href="/me" label="마이페이지" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold sm:text-3xl">내 문의</h1>
          <Link href="/help/contact" className="btn btn-1 w-auto">1:1 문의하기</Link>
        </div>
        {tickets.length === 0 ? (
          <div className="mt-6 border-t border-border py-8 text-sm text-muted-foreground" data-testid="empty-state">
            <p>아직 남긴 문의가 없어요.</p>
            <Link href="/help" className="btn mt-3">자주 묻는 질문 보기</Link>
          </div>
        ) : (
          <ul className="mt-6 border-b border-border">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link href={`/me/support/${t.id}`} className="row border-t border-border py-4" data-testid="ticket-row" data-status={t.status}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <StatusPill tone={SUPPORT_STATUS_TONE[t.status]}>{SUPPORT_STATUS_LABEL[t.status]}</StatusPill>
                      <span className="text-xs text-muted-foreground">{SUPPORT_CATEGORY_LABEL[t.category]}</span>
                    </span>
                    <span className="mt-2 block truncate font-semibold!">{t.subject}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{formatShortDateTime(t.last_message_at)}</span>
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </Blue>
  );
}
