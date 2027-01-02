import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppBar } from "@/components/layout/app-bar";
import { StatusPill } from "@/components/forms/controls";
import { SiteHeader } from "@/components/site-header";
import { SupportThread } from "@/components/support/thread";
import { requireMember } from "@/lib/auth/guards";
import { formatShortDateTime } from "@/lib/format";
import { getTicket } from "@/lib/support/queries";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE } from "@/lib/support/types";

import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "문의 내용" };
export const instant = false;

export default async function MySupportTicketPage({ params, searchParams }: PageProps<"/me/support/[id]">) {
  const { id } = await params;
  const member = await requireMember(`/me/support/${id}`);
  const { sent } = (await searchParams) as { sent?: string };
  const data = await getTicket(id);
  if (!data || data.ticket.user_id !== member.id) notFound();
  const { ticket, messages } = data;
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-16" data-testid="support-ticket">
        <AppBar back="/me/support" title="문의 내용" />
        {sent && (
          <p className="mt-4 rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="ticket-sent">
            문의를 보냈습니다. 운영팀이 확인한 뒤 답변하고, 답변이 오면 알림으로 알려 드립니다.
          </p>
        )}
        <div className="pane mt-2 p-4"><div className="flex items-center gap-2">
          <StatusPill tone={SUPPORT_STATUS_TONE[ticket.status]}>{SUPPORT_STATUS_LABEL[ticket.status]}</StatusPill>
          <span className="text-xs text-muted-foreground">{SUPPORT_CATEGORY_LABEL[ticket.category]} · {formatShortDateTime(ticket.created_at)}</span>
        </div>
        <h2 className="mt-2 break-keep" data-testid="ticket-subject">{ticket.subject}</h2></div>
        <div className="mt-6">
          <SupportThread messages={messages} viewer="member" />
        </div>
        <div className="mt-8">
          <ReplyForm ticketId={ticket.id} />
        </div>
      </main>
    </>
  );
}
