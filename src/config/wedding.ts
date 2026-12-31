/** 웨딩 직군 구성 (2026-12-31 대표 지시). 이름과 상태는 분류표를 따르고, 여기에는 화면에 놓는 순서와 묶음만 적는다 */

/** 홈에 바로 보이는 직군. 나머지는 "전체 보기"에 있다 */
const HOME: Record<string, string[]> = {
  wedding: ["wedding_hall", "planner", "wedding_dress", "makeup", "photographer", "videographer", "emcee", "singer", "florist", "wedding_car", "return_gift"],
};
const GROUPS: Record<string, [string, string[]][]> = {
  wedding: [
    ["장소와 식사", ["wedding_hall", "catering", "dessert"]],
    ["준비와 스타일", ["planner", "wedding_dress", "makeup", "jewelry"]],
    ["촬영과 진행", ["photographer", "videographer", "emcee", "singer"]],
    ["꽃과 하객", ["florist", "wedding_car", "return_gift"]],
  ],
};
const HOME_MAX = 12;

/** 홈에 보일 직군. 다 보이지 않으면 마지막 칸은 "전체 보기"다 */
export function homeServices<T extends { slug: string }>(event: string, services: T[]): { shown: T[]; rest: number } {
  const order = HOME[event];
  const shown = order ? order.flatMap((s) => services.filter((x) => x.slug === s)) : services.length > HOME_MAX ? services.slice(0, HOME_MAX - 1) : services;
  return { shown, rest: services.length - shown.length };
}

/** "전체 보기"의 묶음. 묶음에 없는 직군도 빠지지 않는다 */
export function serviceGroups<T extends { slug: string }>(event: string, services: T[]): { title: string; items: T[] }[] {
  const groups = (GROUPS[event] ?? []).map(([title, slugs]) => ({ title, items: slugs.flatMap((s) => services.filter((x) => x.slug === s)) }));
  const used = new Set(groups.flatMap((g) => g.items.map((x) => x.slug)));
  return [...groups, { title: groups.length > 0 ? "그 밖의 직군" : "직군", items: services.filter((x) => !used.has(x.slug)) }].filter((g) => g.items.length > 0);
}

/** 웨딩홀에 흔히 포함되는 항목과 그 일을 맡는 직군. 예산 구성에서 이미 포함된 직군을 뺄 때 쓴다 */
export const HALL = "wedding_hall";
const HALL_INCLUDES = [["catering", "식사"], ["florist", "꽃장식"], ["photographer", "본식 사진"], ["videographer", "영상"], ["emcee", "사회자"], ["singer", "축가"]] as const;
export const hallIncludes = (slugs: string[]) => (slugs.includes(HALL) ? HALL_INCLUDES.filter(([s]) => slugs.includes(s)).map(([slug, name]) => ({ slug, name })) : []);

/** 웨딩홀 조건의 항목을 맡는 직군. 폐백과 음향·조명은 맡는 직군이 없다 */
export const HALL_SERVICE: Record<string, string> = { meal: "catering", flower: "florist", photo: "photographer", video: "videographer", emcee: "emcee", singer: "singer" };

/** 예산 구성에서 뺄 직군: 예식장을 정했으면 웨딩홀과, 홀에 포함됐다고 고른 직군 */
export function hallExcluded(hall: unknown, included: unknown, slugs: string[]): string[] {
  if (hall !== "yes") return [];
  const picked = [included ?? []].flat();
  return [HALL, ...hallIncludes(slugs).map((x) => x.slug).filter((s) => picked.includes(s))].filter((s) => slugs.includes(s));
}

/** 예식장이 외부 업체를 막을 수 있는 직군 */
const OUTSIDE = ["photographer", "videographer", "emcee", "singer", "florist"];
export const needsVenueCheck = (event: string | null | undefined, services: string[]) => (!event || event === "wedding") && services.some((s) => OUTSIDE.includes(s));
