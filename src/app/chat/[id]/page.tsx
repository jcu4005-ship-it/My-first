import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BookingHead } from "@/components/layout/booking-head";
import { AppBar } from "@/components/layout/app-bar";
import { StatusPill } from "@/components/forms/controls";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { getProductThumbs } from "@/lib/products/public-queries";
import { getMyReservations, getProviderReservations, reservationLabel, getReservationChat } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

import { MessageForm } from "./message-form";

export const metadata: Metadata = { title: "예약 대화" };
export const instant = false;

export default async function ChatPage({ params }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  await requireActiveMember(`/chat/${id}`);
  const chat = await getReservationChat(id);
  if (!chat) notFound();
  const mine = chat.i_am === "customer" ? (await getMyReservations().catch(() => [])).find((r) => r.id === id) : undefined, slug = mine?.product_slug;
  const expired = mine?.expired_at ?? (chat.i_am === "provider" && chat.status === "declined" ? (await getProviderReservations("declined").catch(() => [])).find((r) => r.id === id)?.expired_at : null);
  const thumb = slug ? (await getProductThumbs([slug])).get(slug) : undefined;
  const back = chat.i_am === "customer" ? "/me/reservations" : "/provider/reservations";
  return (
    <>
      <SiteHeader tabBar={false} pcOnly />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pb-16" data-testid="chat-page">
        <AppBar back={back} title={chat.other_name} />
        <BookingHead thumb={thumb} title={chat.product_title} day={chat.event_day}><StatusPill tone={chat.status === "accepted" ? "ok" : chat.status === "requested" || chat.status === "awaiting_payment" ? "accent" : "muted"}>{reservationLabel({ status: chat.status, expired_at: expired, price_agreed: chat.price_agreed })}</StatusPill></BookingHead>
        <p className="mt-4 rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground">라운디 밖에서 따로 입금을 요구받으면 응하지 말고 알려 주세요. 밖에서 거래하면 예약 기록과 분쟁 처리를 도와드리기 어렵습니다.</p>
        <Link href={chat.status === "accepted" ? `/me/disputes/new?reservation=${id}` : "/help/contact"} className="btn mt-3 self-start" data-testid="chat-report">문제 신고하기</Link>
        <ol className="mt-6 flex flex-1 flex-col gap-3" aria-label="대화 내용" data-testid="chat-messages">
          {chat.messages.length === 0 && <li className="py-10 text-center text-sm text-muted-foreground">아직 주고받은 메시지가 없습니다.</li>}
          {chat.messages.map((m) => (
            <li key={m.id} className={cn("flex max-w-[82%] flex-col", m.mine ? "items-end self-end" : "self-start")}>
              <span className="sr-only">{m.mine ? "나" : chat.other_name}</span>
              <span data-mine={m.mine || undefined} className="bubble px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</span>
              <span className="mt-1 text-xs text-muted-foreground">{formatDateTime(m.at)}</span>
            </li>
          ))}
        </ol>
        {chat.can_send ? <MessageForm id={id} /> : <p className="mt-6 text-sm text-muted-foreground">끝난 예약이라 메시지를 보낼 수 없습니다.</p>}
      </main>
    </>
  );
}
