import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ReservationStatus = "requested" | "awaiting_payment" | "accepted" | "declined" | "cancelled";
export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  requested: "응답 대기",
  awaiting_payment: "결제 대기",
  accepted: "예약 확정",
  declined: "거절됨",
  cancelled: "취소됨",
};
/** 메이트가 거절한 것과 답이 없어 자동으로 마감된 것을 다르게 부른다 */
export const EXPIRED_LABEL = "답변 없이 마감";
/** 메이트가 등록 가격과 다른 금액으로 수락해, 고객이 동의하기를 기다리는 예약 */
export const PRICE_LABEL = "금액 확인";
export const isPriceStep = (r: { status: string; price_agreed?: boolean }) => r.status === "awaiting_payment" && r.price_agreed === false;
export const reservationLabel = (r: { status: ReservationStatus; expired_at?: string | null; price_agreed?: boolean }) => (r.expired_at ? EXPIRED_LABEL : isPriceStep(r) ? PRICE_LABEL : RESERVATION_STATUS_LABEL[r.status]);
/** 거절·취소한 쪽. 기록하기 전에 끝난 예약은 비어 있다 */
export type EndedBy = "customer" | "provider" | "admin" | "system";
export const DECLINE_REASON_LABEL = { date: "그날 일정이 있습니다", region: "갈 수 없는 지역입니다", condition: "요청한 조건을 맞추기 어렵습니다", price: "금액이 맞지 않습니다", other: "그 밖의 이유" } as const;
export type ReservationOption = { name: string; extra_price: number };

export type MyReservation = {
  id: string;
  product_slug: string;
  product_title: string;
  provider_name: string;
  event_day: string;
  status: ReservationStatus;
  selected_options: ReservationOption[];
  starting_price: number | null;
  customer_note: string;
  provider_note: string;
  requested_at: string;
  responded_at: string | null;
  /** 메이트의 답변 기한. 응답 대기일 때만 있다 */
  answer_due_at?: string | null;
  /** 답변 없이 기한이 지나 자동으로 마감된 때 */
  expired_at?: string | null;
  provider_slug?: string;
  category_slug?: string;
  event_type_slug?: string | null;
  regions?: string[] | null;
  price_agreed?: boolean;
  ended_by?: EndedBy | null;
  end_code?: keyof typeof DECLINE_REASON_LABEL | null;
  /** 메이트가 탈퇴를 신청했을 때, 늦어도 활동을 마치는 때 */
  leaving_at?: string | null;
};

export type ProviderReservation = {
  id: string;
  product_id: string;
  product_title: string;
  customer_nickname: string;
  event_day: string;
  status: ReservationStatus;
  selected_options: ReservationOption[];
  starting_price: number | null;
  customer_note: string;
  provider_note: string;
  requested_at: string;
  responded_at: string | null;
  is_past: boolean;
  answer_due_at?: string | null;
  expired_at?: string | null;
  price_agreed?: boolean;
  ended_by?: EndedBy | null;
  /** 고객이 취소하며 적은 사유 */
  end_note?: string | null;
  /** 상담 후 가격을 정하는 상품: 수락할 때 금액을 적는다 */
  consult?: boolean;
};

export async function getMyReservations(): Promise<MyReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_reservations");
  if (error) throw new Error(`예약 내역 조회 실패: ${error.message}`);
  return (data ?? []) as MyReservation[];
}

export async function getProviderReservations(status?: ReservationStatus): Promise<ProviderReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_reservations", { p_status: status ?? null });
  if (error) throw new Error(`받은 예약 요청 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderReservation[];
}

export type OrderStatus = "pending" | "confirmed" | "partial" | "closed";
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "진행 중",
  confirmed: "모두 확정",
  partial: "일부 확정",
  closed: "모두 거절·취소",
};
export type MyOrder = {
  order_id: string;
  event_day: string;
  note: string;
  created_at: string;
  status: OrderStatus;
  items: {
    reservation_id: string;
    product_slug: string;
    product_title: string;
    provider_name: string;
    status: ReservationStatus;
    provider_note: string;
    starting_price: number | null;
    options: ReservationOption[];
  }[];
};

export async function getMyOrders(): Promise<MyOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_orders");
  if (error) throw new Error(`주문 내역 조회 실패: ${error.message}`);
  return (data ?? []) as MyOrder[];
}

export type Reviewable = { reservation_id: string; product_slug: string; product_title: string; provider_name: string; event_day: string };
export async function getMyReviewable(): Promise<Reviewable[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_reviewable_reservations");
  return (data ?? []) as Reviewable[];
}

export type ProviderReview = {
  review_id: string;
  product_title: string;
  rating: number;
  body: string;
  author: string;
  created_at: string;
  provider_reply: string | null;
  provider_replied_at: string | null;
  is_hidden: boolean;
};
export async function getProviderReviews(): Promise<ProviderReview[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_product_reviews");
  if (error) throw new Error(`받은 후기 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderReview[];
}

export type AdminReviewRow = ProviderReview & { provider_name: string; hidden_reason: string | null };
export async function listReviewsForAdmin(hidden: boolean | null): Promise<AdminReviewRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_reservation_reviews", { p_hidden: hidden });
  return (data ?? []) as AdminReviewRow[];
}

export type ChangeKind = "cancel" | "reschedule";
export const CHANGE_KIND_LABEL: Record<ChangeKind, string> = { cancel: "취소 요청", reschedule: "날짜 변경 요청" };
export const CHANGE_STATUS_LABEL = { pending: "메이트 확인 중", approved: "승인됨", rejected: "거절됨", withdrawn: "철회함" } as const;

export type MyChange = {
  request_id: string;
  reservation_id: string;
  kind: ChangeKind;
  new_day: string | null;
  reason: string | null;
  status: keyof typeof CHANGE_STATUS_LABEL;
  response_note: string | null;
  created_at: string;
};
export async function getMyChanges(): Promise<MyChange[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_reservation_changes");
  return (data ?? []) as MyChange[];
}

export type ProviderChange = {
  request_id: string;
  reservation_id: string;
  product_title: string;
  event_day: string;
  customer_nickname: string;
  kind: ChangeKind;
  new_day: string | null;
  reason: string | null;
  status: string;
  created_at: string;
};
export async function getProviderChanges(): Promise<ProviderChange[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("provider_reservation_changes");
  return (data ?? []) as ProviderChange[];
}

export type Quote = { quote_id: string; reservation_id: string; amount: number; note: string | null; status: "proposed" | "accepted" | "rejected" | "withdrawn"; created_at: string };
/** 같은 상태라도 고객과 메이트가 할 일이 달라 말을 나눈다 */
export const QUOTE_STATUS_LABEL = {
  customer: { proposed: "확인해 주세요", accepted: "동의함", rejected: "동의하지 않음", withdrawn: "메이트가 거둠" },
  mate: { proposed: "고객 확인 중", accepted: "고객이 동의함", rejected: "고객이 동의하지 않음", withdrawn: "거둠" },
} as const;
export async function getMyQuotes(): Promise<Quote[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_reservation_quotes");
  return (data ?? []) as Quote[];
}
export async function getProviderQuotes(): Promise<Quote[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("provider_reservation_quotes");
  return (data ?? []) as Quote[];
}

/** 사업자용: 예약별 패키지 구성 개수 (패키지에 속한 예약만 포함) */
export async function getProviderPackageSizes(): Promise<Map<string, number>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("provider_reservation_package_sizes");
  return new Map(((data ?? []) as { reservation_id: string; package_size: number }[]).map((r) => [r.reservation_id, r.package_size]));
}

export type PaymentPlan = { reservation_id: string; product_title: string; event_day: string; gross_amount: number; fee_bps: number | null; fee_amount: number | null; provider_payout: number | null; status: "draft" | "cancelled" };
export async function getProviderPaymentPlans(): Promise<Map<string, PaymentPlan>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("provider_my_payment_plans");
  return new Map(((data ?? []) as PaymentPlan[]).filter((p) => p.status === "draft").map((p) => [p.reservation_id, p]));
}

/** 행사 시작 시간·지역·상세 장소. 비어 있으면 아직 미정이다 */
export type EventInfo = { reservation_id: string; start_time: string | null; region: string | null; venue: string | null; /** 메이트에게만: 적혀 있지만 확정된 뒤에 보인다 */ venue_waiting: boolean };
export async function getEventInfo(): Promise<Map<string, EventInfo>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_reservation_info");
  return new Map(((data ?? []) as EventInfo[]).map((i) => [i.reservation_id, i]));
}

export type ReservationContact = { reservation_id: string; mine: string | null; theirs: string | null; /** 행사 30일이 지나 가려졌다 */ hidden?: boolean };
export async function getMyContacts(): Promise<Map<string, ReservationContact>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_reservation_contacts");
  return new Map(((data ?? []) as ReservationContact[]).map((c) => [c.reservation_id, c]));
}

export type PaymentStatus = "unpaid" | "approved" | "refund_required" | "refunded";
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = { unpaid: "결제 전", approved: "테스트 결제 완료", refund_required: "환불 검토 중", refunded: "테스트 환불 완료" };
export type ReservationPayment = { reservation_id: string; amount: number | null; payment_status: PaymentStatus; mode: string | null; paid_amount: number | null; refunded_amount: number | null; paid_at: string | null; /** 결제 대기일 때만 */ payment_due_at?: string | null };

/** 내가 고객이거나 메이트인 예약의 금액·결제 상태 (금액은 DB가 계산) */
export async function getMyPayments(): Promise<Map<string, ReservationPayment>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_reservation_payments");
  if (error) throw new Error(`결제 상태 조회 실패: ${error.message}`);
  return new Map(((data ?? []) as ReservationPayment[]).map((p) => [p.reservation_id, p]));
}

/** 테스트 결제가 켜진 환경인가 (운영 기본값은 꺼짐) */
export async function testPaymentsEnabled(): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("test_payments_enabled");
  return data === true;
}

/** 48시간 답변 기한이 켜져 있는지. DB에 아직 없으면 꺼진 것으로 본다 */
export async function answerDeadlineOn(): Promise<boolean> {
  const { data } = await (await createSupabaseServerClient()).rpc("answer_deadline_on");
  return data === true;
}

export type ReservationChat = {
  reservation_id: string; product_title: string; event_day: string; status: ReservationStatus; price_agreed?: boolean; i_am: "customer" | "provider"; other_name: string; can_send: boolean;
  messages: { id: number; mine: boolean; body: string; at: string }[];
};
export async function getReservationChat(id: string): Promise<ReservationChat | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("reservation_chat", { p_reservation_id: id });
  return (data as ReservationChat | null) ?? null;
}
