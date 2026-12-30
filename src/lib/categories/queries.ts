import "server-only";

import { cache } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { CategoryNode, CategoryTree } from "./tree";

/** 화면이 함께 쓰는 행사·직군 분류표 (한 요청에서 한 번만 읽는다) */
export const getCategoryTree = cache(async (): Promise<CategoryTree> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("public_category_tree");
  if (error) throw new Error(`분류표 조회 실패: ${error.message}`);
  return data as CategoryTree;
});

export type ProviderCategories = { primary: string; services: string[]; events: string[] };

/** 내 대표 직군·직군·활동 행사 */
export async function getMyProviderCategories(): Promise<ProviderCategories | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_provider_categories");
  return (data ?? null) as ProviderCategories | null;
}

export async function getProviderCategoriesForAdmin(userId: string): Promise<ProviderCategories | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_provider_categories", { p_user: userId });
  if (error) throw new Error(`메이트 분류 조회 실패: ${error.message}`);
  return (data ?? null) as ProviderCategories | null;
}

export type AdminCategory = Omit<CategoryNode, "extra_docs"> & { sort_order: number; extra_docs?: string; mate_count: number; product_count: number };
export type AdminCategoryTree = { events: AdminCategory[]; services: AdminCategory[]; event_services: Record<string, string[]> };
export async function getCategoryTreeForAdmin(): Promise<AdminCategoryTree> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_category_tree");
  if (error) throw new Error(`분류표 조회 실패: ${error.message}`);
  return data as AdminCategoryTree;
}
