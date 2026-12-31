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
