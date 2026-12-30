import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatDateTime } from "@/lib/format";
import { RESERVATION_STATUS_LABEL, getReservationChat } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

import { MessageForm } from "./message-form";

export const metadata: Metadata = { title: "예약 대화" };
export const instant = false;

export default async function ChatPage({ params }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  await requireActiveMember(`/chat/${id}`);
  const chat = await getReservationChat(id);
  if (!chat) notFound();
  const back = chat.i_am === "customer" ? "/me/reservations" : "/provider/reservations";
  return (
    <>
      <SiteHeader tabBar={false} />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-6 pb-10 sm:px-8" data-testid="chat-page">
        <Link href={back} className="text-sm text-muted-foreground">← 예약 목록</Link>
        <h1 className="mt-4 flex items-center gap-3 font-sans! text-[20px]! font-semibold!"><span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1b2636] font-display text-lg text-white">{chat.other_name.slice(0, 1)}</span>{chat.other_name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{chat.product_title} · {formatDate(chat.event_day)} · {RESERVATION_STATUS_LABEL[chat.status]}</p>
        <p className="mt-4 rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground">라운디 밖에서 따로 입금을 요구받으면 응하지 말고 알려 주세요. 밖에서 거래하면 예약 기록과 분쟁 처리를 도와드리기 어려워요.{" "}
          <Link href={chat.status === "accepted" ? `/me/disputes/new?reservation=${id}` : "/help/contact"} className="font-semibold underline underline-offset-4" data-testid="chat-report">신고하기</Link></p>
        <ol className="mt-6 flex flex-1 flex-col gap-3" aria-label="대화 내용" data-testid="chat-messages">
          {chat.messages.length === 0 && <li className="py-10 text-center text-sm text-muted-foreground">아직 주고받은 메시지가 없어요.</li>}
          {chat.messages.map((m) => (
            <li key={m.id} className={cn("flex max-w-[82%] flex-col", m.mine ? "items-end self-end" : "self-start")}>
              <span className="sr-only">{m.mine ? "나" : chat.other_name}</span>
              <span className={cn("rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]", m.mine ? "bg-[#1b2636] text-white" : "bg-[#ebe5e1]")}>{m.body}</span>
              <span className="mt-1 text-xs text-muted-foreground">{formatDateTime(m.at)}</span>
            </li>
          ))}
        </ol>
        {chat.can_send ? <MessageForm id={id} /> : <p className="mt-6 text-sm text-muted-foreground">끝난 예약이라 메시지를 보낼 수 없어요.</p>}
      </main>
    </>
  );
}
