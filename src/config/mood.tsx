import { BriefcaseBusiness, Building2, Cake, Camera, Compass, Flower2, Gift, Heart, Megaphone, Mic, Music, PartyPopper, Shirt, Sparkles, Speaker, User, Utensils } from "lucide-react";

import { publicImageUrl } from "@/lib/storage/images";

/** 분위기 사진: 대표가 준 시안에서 잘라 쓴 연출 이미지. 메이트의 실제 작업 사진 자리에는 절대 쓰지 않는다. */
export const mood = (name: string) => `/images/mood/${name}.webp`;

/** 직군 → 대표 연출 사진. 관리자가 올린 사진이 있으면 그것을 먼저 쓴다 (새로 만든 직군은 꽃 사진) */
const CATEGORY: Record<string, string> = {
  planning: "c-emcee", media: "c-studio", entertainment: "c-singer", styling: "c-flower", fnb: "table", talent: "veil", travel: "aisle", goods: "bloom", equipment: "c-sound", venue: "arch", dress: "dress", beauty: "bride",
  wedding_hall: "arch", planner: "c-planner", wedding_dress: "dress", makeup: "bride", photographer: "c-studio", videographer: "veil", emcee: "c-emcee", singer: "c-singer", florist: "c-flower", return_gift: "magnolia", jewelry: "bloom", dessert: "table",
  event_planner: "c-direction", event_staff: "c-mc", performance: "c-singer", performer: "c-performance", dj: "c-sound", catering: "banquet", bartender: "c-party", party_room: "florals", meeting_room: "arch", stay: "garden",
  model: "dress", influencer: "c-studio", guide: "aisle", instructor: "vase", custom_goods: "bouquet", sound: "c-sound", stage: "c-performance",
};
export const categoryImage = (slug: string, uploaded?: string | null) => publicImageUrl("category-images", uploaded) ?? mood(CATEGORY[slug] ?? "c-etc");

/** 직군 → 홈에서 크게 보여 줄 연출 사진. 어둡고 따뜻한 톤으로 맞춘다. [파일, 보이는 위치, 확대, 밝은 사진이면 낮출 밝기] */
export type Scene = { src: string; at: string; zoom?: number; dim?: number };
const SCENE: Record<string, [string, string, number?, number?]> = {
  wedding_hall: ["banquet", "50% 38%"], planner: ["vase", "50% 60%", 1, 0.5], wedding_dress: ["dress", "30% 50%"], makeup: ["bride", "50% 14%"], photographer: ["veil", "50% 28%"], videographer: ["aisle", "72% 70%", 1, 0.5],
  emcee: ["table", "50% 46%"], singer: ["banquet", "50% 22%", 1.7], florist: ["florals", "80% 62%", 1.35], return_gift: ["magnolia", "80% 50%", 1, 0.45], jewelry: ["bride", "45% 30%", 1.9], dessert: ["table", "0% 58%", 1.8],
};
/** 행사 → 첫 화면 사진. 웨딩 말고는 전용 사진이 없어 비슷한 분위기로 임시로 둔 것. 관리자가 카테고리 관리에서 올리면 그 사진이 나온다 */
const EVENT_SCENE: typeof SCENE = {
  wedding: ["bride", "50% 0%"], corporate: ["table", "50% 46%"], celebration: ["florals", "78% 60%"], party: ["table", "50% 8%", 1.7], brand: ["magnolia", "85% 40%", 1, 0.45], experience: ["arch", "100% 50%", 1, 0.45],
};
const pick = (table: typeof SCENE, slug: string, uploaded?: string | null): Scene => {
  const own = publicImageUrl("category-images", uploaded);
  if (own) return { src: own, at: "50% 50%" };
  const [name, at, zoom, dim] = table[slug] ?? ["florals", "60% 60%"];
  return { src: mood(name), at, zoom, dim };
};
export const sceneOf = (slug: string, uploaded?: string | null) => pick(SCENE, slug, uploaded);
export const eventSceneOf = (slug: string, uploaded?: string | null) => pick(EVENT_SCENE, slug, uploaded);

/** 관리자가 고를 수 있는 아이콘 */
export const CATEGORY_ICONS = {
  heart: [Heart, "하트"], briefcase: [BriefcaseBusiness, "서류 가방"], cake: [Cake, "케이크"], party: [PartyPopper, "파티"], megaphone: [Megaphone, "확성기"], compass: [Compass, "나침반"],
  mic: [Mic, "마이크"], camera: [Camera, "카메라"], music: [Music, "음표"], flower: [Flower2, "꽃"], utensils: [Utensils, "식기"], user: [User, "사람"], gift: [Gift, "선물"],
  speaker: [Speaker, "스피커"], building: [Building2, "건물"], shirt: [Shirt, "옷"], sparkles: [Sparkles, "반짝임"],
} as const;
export const categoryIcon = (icon: string) => (CATEGORY_ICONS[icon as keyof typeof CATEGORY_ICONS] ?? CATEGORY_ICONS.sparkles)[0];
