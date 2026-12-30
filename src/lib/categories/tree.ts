/** 분류표(행사·직군) 공통 규칙. 상태는 상위까지 반영한 값: open 열림 / coming_soon 준비 중 / hidden 숨김 */
export type CategoryStatus = "open" | "coming_soon" | "hidden";
export type CategoryNode = { slug: string; parent_slug: string | null; name: string; name_en: string; description: string; icon: string; image_path: string | null; status: CategoryStatus; extra_docs?: string };
export type CategoryTree = { events: CategoryNode[]; services: CategoryNode[] };
export type CategoryGroup = CategoryNode & { children: CategoryNode[] };

export const CATEGORY_STATUS_LABEL: Record<CategoryStatus, string> = { open: "열림", coming_soon: "준비 중", hidden: "숨김" };
export const EMPTY_TREE: CategoryTree = { events: [], services: [] };

/** 상위-하위로 묶기. keep 은 숨겨졌어도 이미 골라 둔 값이라 계속 보여 줄 것 */
export function groupCategories(nodes: CategoryNode[], statuses: CategoryStatus[], keep: string[] = []): CategoryGroup[] {
  const ok = (n: CategoryNode) => statuses.includes(n.status) || keep.includes(n.slug);
  return nodes
    .filter((n) => !n.parent_slug)
    .map((g) => ({ ...g, children: nodes.filter((n) => n.parent_slug === g.slug && ok(n)) }))
    .filter((g) => ok(g) || g.children.length > 0);
}

export const nameOf = (nodes: CategoryNode[], slug: string | null | undefined) => (slug ? nodes.find((n) => n.slug === slug)?.name ?? slug : "");

/**
 * 주소의 직군 값 해석: 상위 직군이거나 열린 세부 직군이면 그대로, 더 쓰지 않는 옛 세부 직군이면 상위 직군으로.
 * 모르는 값이면 전체.
 */
export function resolveService(nodes: CategoryNode[], slug: string | undefined): { current?: CategoryNode; group?: CategoryNode } {
  const found = nodes.find((n) => n.slug === slug);
  if (!found) return {};
  const parent = nodes.find((n) => n.slug === found.parent_slug);
  const current = found.status === "open" ? found : parent?.status === "open" ? parent : undefined;
  return { current, group: current?.parent_slug ? parent : current };
}

/** 폼에서 여러 개 고른 값(쉼표로 이은 글자) → 목록 */
export const splitSlugs = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
