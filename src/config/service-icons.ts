import { BedDouble, Brush, Building2, Bus, Cake, Camera, Compass, Disc3, Flower2, Gem, Gift, GraduationCap, Hammer, Headset, HeartHandshake, Martini, Megaphone, Mic, MicVocal, Music, Package, PartyPopper, Presentation, Shirt, Speaker, User, Users, Utensils, Video, WandSparkles, type LucideIcon } from "lucide-react";

/** 직군을 나타내는 그림. 사진이 없는 자리에 쓴다 (D-065). 여기에 없으면 쓰는 쪽에서 반짝임으로 둔다 */
export const SERVICE_ICON: Record<string, LucideIcon> = {
  wedding_hall: Building2, party_room: PartyPopper, meeting_room: Presentation, stay: BedDouble,
  emcee: Mic, planner: HeartHandshake, event_planner: Megaphone, event_staff: Headset,
  photographer: Camera, videographer: Video,
  singer: MicVocal, performance: Music, dj: Disc3, performer: WandSparkles,
  florist: Flower2, catering: Utensils, bartender: Martini, dessert: Cake,
  model: User, influencer: Users, guide: Compass, instructor: GraduationCap,
  return_gift: Gift, custom_goods: Package, jewelry: Gem,
  sound: Speaker, stage: Hammer, wedding_car: Bus, wedding_dress: Shirt, makeup: Brush,
};

/** 그림 바탕의 파스텔 색 (D-066). 값은 globals.css 의 data-hue 에서만 정한다 */
export type Hue = "rose" | "peach" | "butter" | "sage" | "sky" | "lilac";
export const SERVICE_HUE: Record<string, Hue> = {
  wedding_hall: "lilac", party_room: "peach", meeting_room: "sky", stay: "sage",
  emcee: "peach", planner: "rose", event_planner: "butter", event_staff: "sky",
  photographer: "sky", videographer: "lilac",
  singer: "butter", performance: "lilac", dj: "sky", performer: "rose",
  florist: "sage", catering: "peach", bartender: "butter", dessert: "rose",
  model: "peach", influencer: "lilac", guide: "sage", instructor: "sky",
  return_gift: "butter", custom_goods: "sage", jewelry: "sky",
  sound: "lilac", stage: "peach", wedding_car: "sage", wedding_dress: "rose", makeup: "rose",
};
export const serviceHue = (slug?: string | null): Hue => SERVICE_HUE[slug ?? ""] ?? "rose";
const HUES: Hue[] = ["rose", "peach", "butter", "sage", "sky", "lilac"];
/** 사람 이름처럼 정해진 색이 없는 것: 같은 이름이면 늘 같은 색 */
export const hueOf = (text: string): Hue => HUES[[...text].reduce((n, c) => n + c.codePointAt(0)!, 0) % HUES.length];
