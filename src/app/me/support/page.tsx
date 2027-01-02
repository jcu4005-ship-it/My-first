import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { Dot } from "@/components/layout/dot";
import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { StatusPill } from "@/components/forms/controls";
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
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-16">
        <AppBar back="/me" title="내 문의" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <Link href="/help/contact" className="btn btn-1 w-full">1:1 문의하기</Link>
        </div>
        {tickets.length === 0 ? (
          <EmptyPhoto testId="empty-state" photo="arch" at="100% 40%" title="아직 남긴 문의가 없습니다"><Link href="/help" className="btn mt-4">자주 묻는 질문 보기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-5 flex flex-col gap-2.5">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link href={`/me/support/${t.id}`} className="pane flex items-center gap-3.5 p-4" data-testid="ticket-row" data-status={t.status}>
                  <Dot icon={MessageCircle} hue={t.status === "answered" ? "sage" : t.status === "open" ? "butter" : "sky"} />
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
