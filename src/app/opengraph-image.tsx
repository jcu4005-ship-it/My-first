import { brandCard, OG_SIZE } from "@/lib/og/card";

export const alt = "결혼식·기업행사·이벤트, 믿을 수 있는 메이트를 한곳에서";
export const size = OG_SIZE;
export const contentType = "image/png";

/** 사이트 기본 공유 카드 (카톡·문자 미리보기) */
export default async function Image() {
  return brandCard({
    title: "결혼식·기업행사·이벤트, 믿을 수 있는 메이트를 한곳에서",
    sub: "라운디 · 사업자 확인을 마친 웨딩·행사 메이트를 비교하고 예약을 요청하세요",
  });
}
