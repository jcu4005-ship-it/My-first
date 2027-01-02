import type { Metadata } from "next";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { Facts } from "@/components/shell/facts";
import { Help } from "@/components/shell/help";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { getInquiryBlocks, listReportedInquiries } from "@/lib/products/inquiries";

import { handleInquiryReportAction } from "./actions";

export const metadata: Metadata = { title: "상품 문의 신고" };
const WHY = { phone: "전화번호", email: "이메일 주소", messenger: "메신저", link: "인터넷 주소" } as const;
export const instant = false;

export default async function AdminInquiriesPage() {
  await requireAdmin("/admin/inquiries");
  const [rows, blocks] = await Promise.all([listReportedInquiries(), getInquiryBlocks()]);
  return (
    <div data-testid="admin-inquiries">
      <h1 className="mb-3">상품 문의 신고</h1>
      <Help lead="신고된 문의만 보입니다."><p>신고되지 않은 문의의 내용은 운영팀도 볼 수 없습니다. 이용을 막아야 하면 회원 화면에서 처리합니다.</p></Help>
      {rows.length === 0 ? <p className="mt-6 border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="empty-state">신고된 문의가 없습니다.</p> : (
        <ul className="mt-6 border-t border-foreground">
          {rows.map((q) => (
            <li key={q.id} className="border-b border-[var(--rule)] py-5 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-10" data-testid="admin-inquiry">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="item-name">{q.product_title}</span><StatusPill tone={q.report_handled_at ? "muted" : "warn"}>{q.report_handled_at ? "확인함" : "확인 필요"}</StatusPill></div>
                <Facts items={[["고객", q.customer_nickname], ["메이트", q.provider_name], ["신고한 사람", q.reported_by_role === "provider" ? "메이트" : "고객"], ["신고한 때", formatDateTime(q.reported_at)]]} />
                <p className="mt-3 text-sm font-medium">신고 사유: {q.report_reason}</p>
                <p className="mt-2 text-sm whitespace-pre-line [overflow-wrap:anywhere]">질문: {q.question}</p>
                {q.answer && <p className="mt-2 border-l-2 pl-3 text-sm whitespace-pre-line [overflow-wrap:anywhere]">답변: {q.answer}</p>}
              </div>
              <div className="mt-3 lg:mt-0">{q.report_handled_at ? <p className="text-sm">확인 메모: {q.report_note}</p> : <ActionForm action={handleInquiryReportAction} hidden={{ id: q.id }} label="확인 완료" note={{ name: "note", placeholder: "확인 메모 (2자 이상, 기록됩니다)" }} testId="inquiry-handle-form" />}</div>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-10" data-testid="inquiry-blocks">
        <h2 className="mb-3 font-semibold">막은 연락처 (최근 30일)</h2>
        {blocks.length === 0 ? <p className="text-sm text-muted-foreground">막은 글이 없습니다.</p> : <Facts items={blocks.map((b) => [WHY[b.reason], `고객 ${b.customer}번, 메이트 ${b.provider}번`])} />}
        <p className="mt-2 text-sm text-muted-foreground">횟수만 셉니다. 글과 회원은 기록하지 않습니다.</p>
      </section>
    </div>
  );
}
