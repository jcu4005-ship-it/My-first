import { BriefcaseBusiness, Cake, Heart, PartyPopper } from "lucide-react";

/** 분위기 사진: 대표가 준 시안에서 잘라 쓴 연출 이미지. 메이트의 실제 작업 사진 자리에는 절대 쓰지 않는다. */
export const mood = (name: string) => `/images/mood/${name}.webp`;

/** 분야 → 대표 연출 사진 (관리자가 새로 만든 분야는 꽃 사진) */
const CATEGORY: Record<string, string> = { emcee: "emcee", singer: "singer", photo_video: "photo", planner: "planner", studio: "studio", decoration: "flower", performance: "performance", mc: "mc", event_planner: "direction", sound_light: "sound", party: "party" };
export const categoryImage = (slug: string) => mood(`c-${CATEGORY[slug] ?? "etc"}`);

export const EVENT_ICON: Record<string, typeof Heart> = { wedding: Heart, corporate: BriefcaseBusiness, birthday: Cake, other: PartyPopper };
