import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { getMyInquiries, inquiryState } from "@/lib/products/inquiries";

import { closeInquiryAction, reportInquiryAction } from "./actions";

export const metadata: Metadata = { title: "상품 문의" };
export const instant = false;

export default async function MyInquiriesPage({ searchParams }: PageProps<"/me/inquiries">) {
  await requireActiveMember("/me/inquiries");
  const [sp, items] = await Promise.all([searchParams, getMyInquiries()]);
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="my-inquiries-page">
        <AppBar back="/me" title="상품 문의" />
        {sp.sent === "1" && <p className="mt-4 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" data-testid="inquiry-sent">문의를 보냈습니다. 답변이 오면 알림으로 알려 드립니다.</p>}
        {items.length === 0 ? (
          <EmptyPhoto testId="my-inquiries-empty" photo="bouquet" title="보낸 문의가 없습니다"><p className="mt-2 text-[16px] break-keep text-muted-foreground">상품 화면에서 예약하기 전에 궁금한 점을 물어볼 수 있습니다.</p><Link href="/providers" className="btn btn-1 mt-5">메이트 찾기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-4 border-t border-foreground">
            {items.map((q) => {
              const s = inquiryState(q);
              return (
                <li key={q.id} className="border-b border-border py-6" data-testid="my-inquiry" data-status={q.status}>
                  <StatusPill tone={s.tone}>{s.label}</StatusPill>
                  <h2 className="mt-2 text-[18px]! leading-snug break-keep">{q.product_title}</h2>
                  <p className="text-[14px] text-muted-foreground">{q.provider_name}, {formatDateTime(q.asked_at)}</p>
                  <p className="mt-3 text-[16px] leading-[1.6] whitespace-pre-line [overflow-wrap:anywhere]">{q.question}</p>
                  {q.answer && <div className="mt-4 rounded-2xl bg-muted px-4 py-3" data-testid="inquiry-answer"><p className="text-[14px] text-muted-foreground">메이트 답변{q.answered_at && `, ${formatDateTime(q.answered_at)}`}</p><p className="mt-1 text-[16px] leading-[1.6] whitespace-pre-line [overflow-wrap:anywhere]">{q.answer}</p></div>}
                  {q.status === "closed" && q.closed_reason !== "customer" && <p className="mt-3 text-[16px] break-keep text-muted-foreground" data-testid="inquiry-closed-why">{q.closed_reason === "no_answer" ? "14일 동안 답변이 없어 닫혔습니다." : "이 상품을 더 판매하지 않아 답변을 받을 수 없습니다."}</p>}
                  {q.status === "answered" && !q.product_public && !q.has_reservation && <p className="mt-3 text-[16px] break-keep text-muted-foreground" data-testid="inquiry-not-sold">지금은 판매하지 않는 상품입니다.</p>}
                  <div className="mt-4 flex flex-col gap-2 empty:hidden">
                    {!q.product_public && !q.has_reservation && q.status !== "waiting" && <Link href="/providers" className="btn w-full">다른 메이트 찾기</Link>}
                    {q.has_reservation ? <Link href="/me/reservations" className="btn w-full">내 예약 보기</Link> : q.product_public && q.status === "answered" && <Link href={`/products/${q.product_slug}#reservation`} className="btn btn-1 w-full" data-testid="inquiry-to-booking">날짜 골라 예약하기</Link>}
                    {q.product_public && q.status !== "waiting" && <Link href={`/me/inquiries/new?product=${q.product_slug}`} className="btn w-full">다시 물어보기</Link>}
                    {q.status === "waiting" && <ActionForm action={closeInquiryAction} hidden={{ id: q.id }} label="문의 취소하기" variant="danger" confirmText="문의를 취소할까요?" done="문의를 취소했습니다" testId="inquiry-close-form" buttonClassName="w-full" />}
                    {q.answer && <details><summary className="min-h-11 content-center text-[14px] text-muted-foreground underline underline-offset-4">답변 신고하기</summary><ActionForm action={reportInquiryAction} hidden={{ id: q.id }} label="신고하기" variant="danger" note={{ name: "reason", placeholder: "신고 사유 (5자 이상)" }} testId="inquiry-report-form" className="mt-2" /></details>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
