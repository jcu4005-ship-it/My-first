import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type Base = { id: string; product_title: string; question: string; answer: string | null; status: "waiting" | "answered" | "closed"; closed_reason: "customer" | "no_answer" | "account" | "stopped" | null; has_reservation: boolean; asked_at: string; answered_at: string | null };
export type MyInquiry = Base & { product_slug: string; product_public: boolean; provider_name: string };
export type ProviderInquiry = Base & { customer_nickname: string; reported: boolean };
export type ReportedInquiry = { id: string; product_title: string; customer_nickname: string; provider_name: string; question: string; answer: string | null; reported_by_role: "provider" | "customer"; report_reason: string; reported_at: string; report_note: string | null; report_handled_at: string | null };

/** 상태 이름과 색. 예약으로 이어진 문의는 그것부터 알린다 */
export function inquiryState(q: Base): { label: string; tone: "accent" | "ok" | "muted" } {
  if (q.has_reservation && q.status !== "waiting") return { label: "예약으로 이어짐", tone: "ok" };
  if (q.status === "answered") return { label: "답변 완료", tone: "ok" };
  if (q.status === "waiting") return { label: "답변 대기", tone: "accent" };
  return { label: q.closed_reason === "no_answer" ? "답변 없이 닫힘" : q.closed_reason === "stopped" ? "판매가 멈춰 닫힘" : "닫힘", tone: "muted" };
}

async function rows<T>(fn: string): Promise<T[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(fn);
  if (error) throw new Error(`문의 조회 실패: ${error.message}`);
  return (data ?? []) as T[];
}
export type InquiryBlock = { reason: "phone" | "email" | "messenger" | "link"; customer: number; provider: number };
export const getInquiryBlocks = () => rows<InquiryBlock>("admin_inquiry_blocks");
export const getMyInquiries = () => rows<MyInquiry>("my_inquiries");
export const getProviderInquiries = () => rows<ProviderInquiry>("provider_inquiries");
export const listReportedInquiries = () => rows<ReportedInquiry>("admin_reported_inquiries");
