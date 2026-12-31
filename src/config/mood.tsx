import { BriefcaseBusiness, Building2, Cake, Camera, Compass, Flower2, Gift, Heart, Megaphone, Mic, Music, PartyPopper, Shirt, Sparkles, Speaker, User, Utensils } from "lucide-react";

import { publicImageUrl } from "@/lib/storage/images";

/** 분위기 사진: 대표가 준 시안에서 잘라 쓴 연출 이미지. 메이트의 실제 작업 사진 자리에는 절대 쓰지 않는다. */
export const mood = (name: string) => `/images/mood/${name}.webp`;

/** 고객 홈의 직군 사진: 대표가 정한 표 (docs/design/home/README.md). [파일, 보이는 위치]. 표에 없으면 사진 없이 이름만 둔다 */
const HOME_PHOTO: Record<string, [string, string?]> = {
  wedding_hall: ["c-direction"], photographer: ["aisle", "100% 50%"], wedding_dress: ["c-photo"], makeup: ["bride", "50% 11.8%"], emcee: ["c-mc"], singer: ["c-singer"], florist: ["c-flower"], videographer: ["veil", "50% 34.8%"], planner: ["c-planner"],
};
/** 첫 화면의 행사 사진 (분위기 연출용). 행사별 전용 사진이 준비되면 관리자 화면에서 올린다 */
const EVENT_PHOTO: Record<string, [string, string?]> = { wedding: ["aisle", "100% 85%"], corporate: ["banquet", "50% 48%"], celebration: ["vase", "50% 30%"], party: ["table", "50% 14%"], brand: ["florals", "50% 62%"], experience: ["garden", "0% 50%"] };

/** 관리자가 올린 사진이 있으면 그것을 먼저 쓴다 */
const photoOf = (table: Record<string, [string, string?]>) => (slug: string, uploaded?: string | null): { src: string; at?: string } | null => {
  const own = publicImageUrl("category-images", uploaded);
  if (own) return { src: own };
  const p = table[slug];
  return p ? { src: mood(p[0]), at: p[1] } : null;
};
export const homeServicePhoto = photoOf(HOME_PHOTO);
export const homeEventPhoto = photoOf(EVENT_PHOTO);

/** 홈에서 먼저 보여 줄 직군 순서 (기준 견본). 나머지는 관리자가 정한 순서 그대로 뒤에 붙는다 */
const HOME_ORDER: Record<string, string[]> = { wedding: ["wedding_hall", "photographer", "wedding_dress", "makeup", "emcee", "singer", "florist", "videographer", "planner"] };
export function homeServiceOrder<T extends { slug: string }>(event: string, services: T[]): T[] {
  const rank = (s: T) => { const i = (HOME_ORDER[event] ?? []).indexOf(s.slug); return i < 0 ? 99 : i; };
  return [...services].sort((a, b) => rank(a) - rank(b));
}

/** 관리자가 고를 수 있는 아이콘 */
export const CATEGORY_ICONS = {
  heart: [Heart, "하트"], briefcase: [BriefcaseBusiness, "서류 가방"], cake: [Cake, "케이크"], party: [PartyPopper, "파티"], megaphone: [Megaphone, "확성기"], compass: [Compass, "나침반"],
  mic: [Mic, "마이크"], camera: [Camera, "카메라"], music: [Music, "음표"], flower: [Flower2, "꽃"], utensils: [Utensils, "식기"], user: [User, "사람"], gift: [Gift, "선물"],
  speaker: [Speaker, "스피커"], building: [Building2, "건물"], shirt: [Shirt, "옷"], sparkles: [Sparkles, "반짝임"],
} as const;
export const categoryIcon = (icon: string) => (CATEGORY_ICONS[icon as keyof typeof CATEGORY_ICONS] ?? CATEGORY_ICONS.sparkles)[0];
