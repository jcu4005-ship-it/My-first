import "server-only";

import type { HallInfo } from "@/lib/products/hall-info";
import type { HallTerm } from "@/lib/products/hall-terms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { ViewDay } from "./views";

export type VersionStatus = "draft" | "submitted" | "revision_requested" | "approved" | "rejected" | "superseded";
export type ProductStatus = "active" | "archived" | "suspended";

export const VERSION_STATUS_LABEL: Record<VersionStatus, string> = {
  draft: "작성 중",
  submitted: "심사 대기",
  revision_requested: "수정 요청",
  approved: "공개 중",
  rejected: "반려",
  superseded: "이전 공개본",
};

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  active: "운영 중",
  archived: "보관",
  suspended: "판매 중지",
};

export type MyProduct = {
  product_id: string;
  slug: string;
  status: ProductStatus;
  category_slug: string;
  is_public: boolean;
  published_version_id: string | null;
  published_title: string | null;
  published_price: number | null;
  open_version_id: string | null;
  open_version_no: number | null;
  open_status: VersionStatus | null;
  open_title: string | null;
  open_review_note: string | null;
  updated_at: string;
};

export type MyProductVersionRow = {
  version_id: string;
  version_no: number;
  status: VersionStatus;
  title: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  is_published: boolean;
};

export type ProductVersionDetail = {
  version_id: string;
  product_id: string;
  slug: string;
  version_no: number;
  status: VersionStatus;
  product_status: ProductStatus;
  published_version_id: string | null;
  title: string;
  summary: string;
  description: string;
  category_slug: string;
  event_type_slug: string | null;
  services: { slug: string; name: string }[];
  events: { slug: string; name: string }[];
  regions: string[];
  starting_price: number | null;
  price_note: string;
  price_type: "fixed" | "consult";
  service_duration: string;
  inclusions: string[];
  cancellation_policy: string;
  options: { name: string; extra_price: number; description: string }[];
  hall_terms?: HallTerm[];
  hall_info?: HallInfo | null;
  photos: { path: string; alt: string }[];
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export async function getMyProducts(): Promise<MyProduct[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_products");
  if (error) throw new Error(`내 상품 조회 실패: ${error.message}`);
  return (data ?? []) as MyProduct[];
}

export async function getMyProductVersions(productId: string): Promise<MyProductVersionRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_product_versions", { p_product_id: productId });
  return (data ?? []) as MyProductVersionRow[];
}

export async function getMyProductVersion(versionId: string): Promise<ProductVersionDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_product_version", { p_version_id: versionId });
  return (data as ProductVersionDetail | null) ?? null;
}

/** 내 상품의 최근 30일 조회 수, 날짜별 (누가 봤는지는 저장하지 않는다) */
export async function getMyProductViews(): Promise<ViewDay[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_product_views");
  return (data ?? []) as ViewDay[];
}

// ---- 관리자 ----

/** 상품별 조회 수 합계 (관리자 2단계 인증 필요) */
export async function getProductViewsForAdmin(): Promise<Map<string, { last_7: number; last_30: number; total: number }>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_product_views");
  return new Map(((data ?? []) as { product_id: string; last_7: number; last_30: number; total: number }[]).map((v) => [v.product_id, v]));
}

export type AdminProductReviewRow = {
  version_id: string;
  product_id: string;
  product_slug: string;
  version_no: number;
  status: VersionStatus;
  title: string;
  category_slug: string;
  provider_id: string;
  provider_name: string;
  is_revision: boolean;
  submitted_at: string | null;
  reviewed_at: string | null;
};

export type AdminProductVersionDetail = ProductVersionDetail & {
  provider: { id: string; name: string; slug: string; can_sell: boolean } | null;
  current_published: ProductVersionDetail | null;
};

/** 심사 목록 전체 (관리자 2단계 인증 필요). 화면에서 상태별로 나눈다 */
export async function listProductReviewsForAdmin(): Promise<AdminProductReviewRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_product_reviews", { p_status: null });
  if (error) throw new Error(`상품 심사 목록 조회 실패: ${error.message}`);
  return (data ?? []) as AdminProductReviewRow[];
}

export async function getProductVersionForAdmin(versionId: string): Promise<AdminProductVersionDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_get_product_version", { p_version_id: versionId });
  return (data as AdminProductVersionDetail | null) ?? null;
}

export type ProductDay = { day: string; state: "open" | "closed" };

/** 내 상품의 가용일 (오늘~1년, 기간 지정 가능) */
/** 내 하루 예약 가능 수 */
export async function getMyBookingCapacity(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_booking_capacity");
  return typeof data === "number" ? data : 1;
}

/** 날짜별 확정 예약 수 (내 모든 상품과 참여 중인 팀 상품 합계) */
export async function getMyBookedDays(from: string, to: string): Promise<Record<string, number>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_booked_days", { p_from: from, p_to: to });
  return Object.fromEntries(((data ?? []) as { day: string; booked: number }[]).map((d) => [d.day, d.booked]));
}

export async function getMyProductDays(productId: string, from?: string, to?: string): Promise<ProductDay[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_product_days", { p_product_id: productId, p_from: from ?? null, p_to: to ?? null });
  return (data ?? []) as ProductDay[];
}
