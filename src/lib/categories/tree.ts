/** 분류표(행사·직군) 공통 규칙. 상태는 상위까지 반영한 값: open 열림 / coming_soon 준비 중 / hidden 숨김 */
export type CategoryStatus = "open" | "coming_soon" | "hidden";
export type CategoryNode = { slug: string; parent_slug: string | null; name: string; name_en: string; description: string; icon: string; image_path: string | null; status: CategoryStatus; extra_docs?: string };
/** event_services: 행사별 필요한 세부 직군 (관리자가 정한다). event_labels: 그 행사에서만 다르게 부르는 직군 이름 */
export type CategoryTree = { events: CategoryNode[]; services: CategoryNode[]; event_services: Record<string, string[]>; event_labels?: Record<string, Record<string, string>> };
export type CategoryGroup = CategoryNode & { children: CategoryNode[] };

export const CATEGORY_STATUS_LABEL: Record<CategoryStatus, string> = { open: "열림", coming_soon: "준비 중", hidden: "숨김" };
export const EMPTY_TREE: CategoryTree = { events: [], services: [], event_services: {} };

/** 상위-하위로 묶기. keep 은 숨겨졌어도 이미 골라 둔 값이라 계속 보여 줄 것 */
export function groupCategories(nodes: CategoryNode[], statuses: CategoryStatus[], keep: string[] = []): CategoryGroup[] {
  const ok = (n: CategoryNode) => statuses.includes(n.status) || keep.includes(n.slug);
  return nodes
    .filter((n) => !n.parent_slug)
    .map((g) => ({ ...g, children: nodes.filter((n) => n.parent_slug === g.slug && ok(n)) }))
    .filter((g) => ok(g) || g.children.length > 0);
}

export const nameOf = (nodes: CategoryNode[], slug: string | null | undefined) => (slug ? nodes.find((n) => n.slug === slug)?.name ?? slug : "");

/** 지금 고를 수 있는 행사 (상위 행사 뒤에 세부 행사) */
export const openEvents = (tree: CategoryTree): CategoryNode[] => groupCategories(tree.events, ["open"]).flatMap((g) => [g, ...g.children]).filter((e) => e.status === "open");

/** 주소의 행사 값 해석. 없거나 모르는 값이면, 열린 상위 행사가 하나뿐일 때 그 행사로 본다 */
export function resolveEvent(tree: CategoryTree, slug: string | undefined): CategoryNode | undefined {
  const open = openEvents(tree);
  const tops = open.filter((e) => !e.parent_slug);
  return open.find((e) => e.slug === slug) ?? (tops.length === 1 ? tops[0] : undefined);
}

/** 직군 이름을 그 행사에서 부르는 이름으로 바꾼다 (예: 웨딩에서는 꽃·장식 → 부케·꽃). 행사를 모르면 열린 행사가 하나일 때 그 행사로 본다 */
export function eventNamer(tree: CategoryTree, event: string | null | undefined): (name: string) => string {
  const labels = tree.event_labels?.[event ?? resolveEvent(tree, undefined)?.slug ?? ""] ?? {};
  const byName = new Map(Object.entries(labels).map(([slug, label]) => [tree.services.find((n) => n.slug === slug)?.name, label]));
  return (name) => byName.get(name) ?? name;
}

/** 고객에게 보여 줄 직군 한 줄: 고른 행사(없으면 열린 행사 전체)에 필요한 것만, 관리자가 정한 순서로 */
export function servicesForEvent(tree: CategoryTree, event: CategoryNode | undefined): CategoryNode[] {
  const slugs = [...new Set((event ? [event] : openEvents(tree)).flatMap((e) => tree.event_services[e.slug] ?? []))];
  const name = eventNamer(tree, event?.slug);
  return slugs.map((s) => tree.services.find((n) => n.slug === s)).filter((n): n is CategoryNode => n?.status === "open").map((n) => ({ ...n, name: name(n.name) }));
}

/** 폼에서 여러 개 고른 값(쉼표로 이은 글자) → 목록 */
export const splitSlugs = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
