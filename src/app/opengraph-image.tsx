import { brandCard, OG_SIZE } from "@/lib/og/card";

export const alt = "당신이 좋아하는 것, 누군가는 궁금해해요 · 라운디 메이트 모집";
export const size = OG_SIZE;
export const contentType = "image/png";

/** 사이트 기본 공유 카드 (카톡·문자 미리보기) */
export default async function Image() {
  return brandCard({
    title: "당신이 좋아하는 것, 누군가는 궁금해해요",
    sub: "라운디 메이트 모집 · 나만의 프로그램을 열어 보세요",
  });
}
