import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { TextForm } from "@/components/forms/text-form";
import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { MatePage } from "@/components/mate/mate-page";
import { answerInquiryAction, reportInquiryAction } from "@/app/me/inquiries/actions";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { getProviderInquiries, inquiryState } from "@/lib/products/inquiries";
import { getMyProviderProfile } from "@/lib/providers/queries";

export const metadata: Metadata = { title: "상품 문의" };
export const instant = false;

/** 메이트가 받은 상품 문의. 답변 전인 것을 오래된 순서로 먼저 보여 준다 */
export default async function ProviderInquiriesPage() {
  const member = await requireActiveMember("/provider/inquiries");
  if (!(await getMyProviderProfile(member.id))) redirect("/provider/apply");
  const items = await getProviderInquiries();
  return (
    <MatePage testId="provider-inquiries-page" className="px-5">
      <AppBar back="/provider/reservations" title="상품 문의" />
      <p className="m-body mt-2 break-keep text-muted-foreground">예약 전에 고객이 보낸 질문입니다. 답변은 한 번만 보낼 수 있고, 14일 안에 답하지 않으면 닫힙니다.</p>
      {items.length === 0 ? <div className="mt-6"><EmptyPhoto testId="provider-inquiries-empty" photo="bouquet" title="받은 문의가 없습니다" /></div> : (
        <ul className="mt-6 border-t border-foreground">
          {items.map((q) => {
            const s = inquiryState(q);
            return (
              <li key={q.id} className="border-b border-border py-6" data-testid="provider-inquiry" data-status={q.status}>
                <span className="m-badge" data-tone={s.tone === "accent" ? "wait" : s.tone === "ok" ? "ok" : undefined}>{s.label}</span>
                <p className="m-strong mt-3 break-keep">{q.product_title}</p>
                <p className="m-note text-muted-foreground">{q.customer_nickname}님, {formatDateTime(q.asked_at)}</p>
                <p className="m-body mt-3 whitespace-pre-line [overflow-wrap:anywhere]">{q.question}</p>
                {q.answer && <div className="mt-4 rounded-2xl bg-muted px-4 py-3"><p className="m-note text-muted-foreground">내 답변</p><p className="m-body mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{q.answer}</p></div>}
                {q.status === "waiting" && <div className="mt-5"><TextForm action={answerInquiryAction} hidden={{ id: q.id }} name="answer" label="답변" min={2} max={1000} rows={4} submit="답변 보내기" testId="inquiry-answer-form" hint="보낸 뒤에는 고칠 수 없습니다. 연락처나 링크는 적을 수 없습니다." /></div>}
                {q.reported ? <p className="m-note mt-3 text-muted-foreground" data-testid="inquiry-reported">신고한 문의입니다. 운영팀이 확인합니다.</p> : <details className="mt-3"><summary className="m-note min-h-11 content-center text-muted-foreground underline underline-offset-4">광고나 욕설 신고하기</summary><ActionForm action={reportInquiryAction} hidden={{ id: q.id }} label="신고하기" variant="danger" note={{ name: "reason", placeholder: "신고 사유 (5자 이상)" }} testId="inquiry-report-form" className="mt-2" /></details>}
              </li>
            );
          })}
        </ul>
      )}
    </MatePage>
  );
}
