import "server-only";

import { getCategoryTree } from "@/lib/categories/queries";
import { eventNamer } from "@/lib/categories/tree";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { PlanCandidate } from "./compose";
import { PLAN_MAX_CATEGORIES, type PlanInput } from "./input";

/** 조건(날짜·지역·행사 종류·분야)에 맞는 공개 상품. 실제 등록된 상품만 돌아온다 */
export async function listPlanCandidates(i: PlanInput): Promise<PlanCandidate[]> {
  // 한 번에 5개 직군까지 조회할 수 있어 나눠 부르고, 여러 직군을 맡는 상품은 합친다
  if (i.categories.length > PLAN_MAX_CATEGORIES) {
    const parts = Array.from({ length: Math.ceil(i.categories.length / PLAN_MAX_CATEGORIES) }, (_, n) => i.categories.slice(n * PLAN_MAX_CATEGORIES, (n + 1) * PLAN_MAX_CATEGORIES));
    const merged = new Map<string, PlanCandidate>();
    for (const c of (await Promise.all(parts.map((categories) => listPlanCandidates({ ...i, categories })))).flat()) {
      const had = merged.get(c.slug);
      merged.set(c.slug, had ? { ...had, covers: [...new Set([...had.covers, ...c.covers])] } : c);
    }
    return [...merged.values()];
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("public_plan_candidates", { p_event_type: i.eventType, p_day: i.day, p_region: i.region, p_categories: i.categories, p_styles: i.styles });
  if (error) throw new Error(`구성 후보 조회 실패: ${error.message}`);
  return (data ?? []) as PlanCandidate[];
}

export type PlanResponse = "pending" | "available" | "unavailable" | "consult";
export const RESPONSE_LABEL: Record<PlanResponse, string> = { pending: "답변 대기", available: "참여 가능", unavailable: "참여 불가", consult: "추가 상담 필요" };
export const RESPONSE_TONE = { pending: "warn", available: "ok", unavailable: "muted", consult: "warn" } as const;
export type PlanStatus = "open" | "booked" | "closed";
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = { open: "구성 중", booked: "예약 신청함", closed: "닫음" };

export type EventPlan = {
  id: string;
  event_type_name: string;
  event_type_slug: string;
  event_day: string;
  region: string;
  venue: string;
  budget: number | null;
  styles: string[];
  note: string;
  status: PlanStatus;
  created_at: string;
  categories: string[];
  category_slugs: string[];
  items: { slug: string; title: string; provider_name: string; provider_slug: string; category_name: string; options: string[]; price: number; cover_path: string | null; open: boolean; response: PlanResponse | null; response_note: string | null }[];
  responses: { product_slug: string; product_title: string; provider_name: string; response: PlanResponse; note: string }[];
};

export async function getMyEventPlans(id?: string): Promise<EventPlan[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_event_plans", { p_id: id ?? null });
  if (error) throw new Error(`행사 구성 조회 실패: ${error.message}`);
  const tree = await getCategoryTree();
  return ((data ?? []) as EventPlan[]).map((p) => {
    const name = eventNamer(tree, p.event_type_slug);
    return { ...p, categories: p.categories.map(name), items: p.items.map((i) => ({ ...i, category_name: name(i.category_name) })) };
  });
}

export type ProviderEventInvite = {
  id: string; product_title: string | null; event_type_name: string; event_day: string; region: string; categories: string[]; styles: string[]; note: string;
  response: PlanResponse; response_note: string; plan_status: PlanStatus; selected: boolean; created_at: string;
};
export async function getProviderEventInvites(): Promise<ProviderEventInvite[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_event_invites");
  if (error) throw new Error(`참여 요청 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderEventInvite[];
}

export type AdminEventPlan = {
  id: string; customer_nickname: string; event_type_name: string; event_day: string; region: string; budget: number | null; categories: string[]; status: PlanStatus;
  item_count: number; invited: number; available: number; unavailable: number; consult: number; created_at: string;
};
export async function listEventPlansForAdmin(): Promise<AdminEventPlan[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_event_plans");
  if (error) throw new Error(`구성 현황 조회 실패: ${error.message}`);
  return (data ?? []) as AdminEventPlan[];
}
