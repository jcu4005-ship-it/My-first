import { BriefcaseBusiness, Building2, Cake, Camera, Compass, Flower2, Gift, Heart, Megaphone, Mic, Music, PartyPopper, Shirt, Sparkles, Speaker, User, Utensils } from "lucide-react";

import { publicImageUrl } from "@/lib/storage/images";

/** 분위기 사진: 대표가 준 시안에서 잘라 쓴 연출 이미지. 메이트의 실제 작업 사진 자리에는 절대 쓰지 않는다. */
export const mood = (name: string) => `/images/mood/${name}.webp`;

/** 직군 → 대표 연출 사진. 관리자가 올린 사진이 있으면 그것을 먼저 쓴다 (새로 만든 직군은 꽃 사진) */
const CATEGORY: Record<string, string> = {
  planning: "c-emcee", media: "c-studio", entertainment: "c-singer", styling: "c-flower", fnb: "table", talent: "veil", travel: "aisle", goods: "bloom", equipment: "c-sound", venue: "arch", dress: "dress", beauty: "bride",
  wedding_hall: "arch", planner: "c-planner", wedding_dress: "dress", makeup: "bride", photographer: "c-studio", videographer: "veil", emcee: "c-emcee", singer: "c-singer", florist: "c-flower", return_gift: "magnolia", jewelry: "bloom", dessert: "table",
  event_planner: "c-direction", event_staff: "c-mc", performance: "c-singer", performer: "c-performance", dj: "c-sound", catering: "banquet", bartender: "c-party", party_room: "florals", meeting_room: "arch", stay: "garden",
  model: "pair", influencer: "couple", guide: "aisle", instructor: "vase", custom_goods: "bouquet", sound: "c-sound", stage: "c-performance",
};
export const categoryImage = (slug: string, uploaded?: string | null) => publicImageUrl("category-images", uploaded) ?? mood(CATEGORY[slug] ?? "c-etc");

/** 관리자가 고를 수 있는 아이콘 */
export const CATEGORY_ICONS = {
  heart: [Heart, "하트"], briefcase: [BriefcaseBusiness, "서류 가방"], cake: [Cake, "케이크"], party: [PartyPopper, "파티"], megaphone: [Megaphone, "확성기"], compass: [Compass, "나침반"],
  mic: [Mic, "마이크"], camera: [Camera, "카메라"], music: [Music, "음표"], flower: [Flower2, "꽃"], utensils: [Utensils, "식기"], user: [User, "사람"], gift: [Gift, "선물"],
  speaker: [Speaker, "스피커"], building: [Building2, "건물"], shirt: [Shirt, "옷"], sparkles: [Sparkles, "반짝임"],
} as const;
export const categoryIcon = (icon: string) => (CATEGORY_ICONS[icon as keyof typeof CATEGORY_ICONS] ?? CATEGORY_ICONS.sparkles)[0];
