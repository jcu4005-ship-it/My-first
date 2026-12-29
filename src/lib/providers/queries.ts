import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ApplicationStatus = "draft" | "submitted" | "reviewing" | "revision_requested" | "approved" | "rejected";

export const PROVIDER_STATUS_LABEL: Record<ApplicationStatus, string> = {
  draft: "작성 중",
  submitted: "제출 완료",
  reviewing: "심사 중",
  revision_requested: "수정 요청",
  approved: "승인",
  rejected: "반려",
};

export const VERIFICATION_LABEL: Record<string, string> = {
  listed: "사업자 확인",
  documents: "서류 확인",
  portfolio: "경력·포트폴리오 검증",
};

export type ProviderCategory = { slug: string; name: string; description: string };

export type ProviderApplicationRow = {
  id: string;
  applicant_id: string;
  status: ApplicationStatus;
  category_slug: string | null;
  display_name: string;
  headline: string;
  bio: string;
  career: string;
  regions: string[];
  style_tags: string[];
  portfolio_url: string | null;
  video_url: string | null;
  instagram_handle: string | null;
  service_intro: string;
  consented_at: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  created_at: string;
  kind: "new" | "business_change";
};

const APP_SELECT =
  "id, applicant_id, kind, status, category_slug, display_name, headline, bio, career, regions, style_tags, portfolio_url, video_url, instagram_handle, service_intro, consented_at, review_note, reviewed_at, submitted_at, created_at";

export async function getProviderCategories(): Promise<ProviderCategory[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("provider_categories")
    .select("slug, name, description")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`전문가 분야 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderCategory[];
}

/** 내 지원서: 진행 중인 것 우선, 없으면 가장 최근 것 (RLS: 본인 것만) */
export async function getMyProviderApplication(userId: string): Promise<ProviderApplicationRow | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("provider_applications")
    .select(APP_SELECT)
    .eq("applicant_id", userId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`입점 지원서 조회 실패: ${error.message}`);
  const rows = (data ?? []) as ProviderApplicationRow[];
  return rows.find((r) => ["draft", "submitted", "reviewing", "revision_requested"].includes(r.status)) ?? rows[0] ?? null;
}

export type MyProviderProfile = {
  user_id: string;
  category_slug: string;
  slug: string;
  display_name: string;
  headline: string;
  bio: string;
  regions: string[];
  career: string;
  style_tags: string[];
  instagram_handle: string | null;
  verification_level: string;
  status: "approved" | "suspended";
};

export async function getMyProviderProfile(userId: string): Promise<MyProviderProfile | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("provider_profiles")
    .select("user_id, category_slug, slug, display_name, headline, bio, regions, career, style_tags, instagram_handle, verification_level, status")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as MyProviderProfile | null) ?? null;
}

export type ProviderPortfolioItem = { id: string; kind: string; url: string; title: string; caption: string };

export async function listMyPortfolio(userId: string): Promise<ProviderPortfolioItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("provider_portfolio_items")
    .select("id, kind, url, title, caption")
    .eq("provider_id", userId)
    .order("sort_order", { ascending: true });
  return (data ?? []) as ProviderPortfolioItem[];
}

/** 관리자: 지원서 목록 (RLS: 관리자 2단계 인증) */
export async function listProviderApplicationsForAdmin(): Promise<ProviderApplicationRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("provider_applications")
    .select(APP_SELECT)
    .neq("status", "draft")
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) throw new Error(`입점 지원서 목록 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderApplicationRow[];
}

export async function getProviderApplicationForAdmin(id: string): Promise<ProviderApplicationRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("provider_applications").select(APP_SELECT).eq("id", id).maybeSingle();
  return (data as ProviderApplicationRow | null) ?? null;
}

export type ProviderEvent = { id: number; action: string; reason: string | null; created_at: string };

export async function listProviderApplicationHistory(id: string): Promise<ProviderEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("audit_logs")
    .select("id, action, reason, created_at")
    .eq("target_type", "provider_application")
    .eq("target_id", id)
    .order("created_at", { ascending: true });
  return (data ?? []) as ProviderEvent[];
}

export type ProviderListRow = { user_id: string; display_name: string; category_slug: string; verification_level: string; status: "approved" | "suspended" };

export async function listProvidersForAdmin(): Promise<ProviderListRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("provider_profiles")
    .select("user_id, display_name, category_slug, verification_level, status")
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []) as ProviderListRow[];
}

/* ---------- 사업자 정보 (사업자 정보 표는 직접 읽을 수 없고, DB 함수로만 본다) ---------- */

export type ApplicationBusiness = {
  application_id: string;
  kind: "new" | "business_change";
  business_type: "individual" | "corporate" | null;
  business_number: string | null;
  legal_name: string;
  representative_name: string;
  business_address: string;
  business_region: string | null;
  business_item: string;
  document_path: string | null;
};

/** 내 지원서에 붙은 사업자 정보 (본인 것만. 입력 화면 채우기용) */
export async function getMyApplicationBusiness(): Promise<ApplicationBusiness | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_provider_application_business");
  const rows = (data ?? []) as ApplicationBusiness[];
  return rows[0] ?? null;
}

export type MyBusinessStatus = {
  business_type: "individual" | "corporate";
  masked_number: string;
  legal_name: string;
  business_region: string;
  verified_at: string;
  can_sell: boolean;
  change_pending: boolean;
};

/** 내 확인된 사업자 정보 (번호는 가려서). 아직 확인 전이면 null */
export async function getMyBusinessStatus(): Promise<MyBusinessStatus | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_provider_business");
  const rows = (data ?? []) as MyBusinessStatus[];
  return rows[0] ?? null;
}

export type BusinessCheckResult = {
  number_matches: boolean;
  name_matches: boolean;
  document_ok: boolean;
  business_status_ok: boolean;
  note: string | null;
};

export type AdminApplicationBusiness = {
  business_type: "individual" | "corporate" | null;
  masked_number: string | null;
  legal_name: string;
  representative_name: string;
  business_address: string;
  business_region: string | null;
  business_item: string;
  has_document: boolean;
  check_result: BusinessCheckResult | null;
  checked_at: string | null;
};

/** 관리자: 지원서의 사업자 정보 (번호는 가려서) */
export async function getAdminApplicationBusiness(applicationId: string): Promise<AdminApplicationBusiness | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_provider_application_business", { p_id: applicationId });
  const rows = (data ?? []) as AdminApplicationBusiness[];
  return rows[0] ?? null;
}

export type AdminProviderBusiness = {
  business_type: "individual" | "corporate";
  masked_number: string;
  legal_name: string;
  business_region: string;
  verified_at: string;
  can_sell: boolean;
};

export async function getAdminProviderBusiness(userId: string): Promise<AdminProviderBusiness | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_provider_business", { p_user_id: userId });
  const rows = (data ?? []) as AdminProviderBusiness[];
  return rows[0] ?? null;
}

export type VerificationEvent = { id: number; application_id: string | null; event: string; note: string | null; created_at: string };

export const VERIFICATION_EVENT_LABEL: Record<string, string> = {
  submitted: "입점 지원 제출",
  review_started: "심사 시작",
  business_checked: "사업자 확인 항목 기록",
  revision_requested: "수정 요청",
  rejected: "반려",
  approved: "승인 (사업자 확인 완료)",
  change_submitted: "사업자 정보 변경 신청",
  change_approved: "사업자 정보 변경 승인",
};

export async function listVerificationEvents(userId: string): Promise<VerificationEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_provider_verification_events", { p_user_id: userId });
  return (data ?? []) as VerificationEvent[];
}
