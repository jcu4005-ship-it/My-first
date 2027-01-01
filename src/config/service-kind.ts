/**
 * 직군마다 고객이 고르는 근거가 다르다 (D-071). 목록과 상세의 짜임은 이 표에서만 정한다.
 * space 장소: 분위기, 인원, 총액 / look 결과물을 보고 고름: 사진 먼저 / voice 사람을 보고 고름: 영상, 경력, 진행 방식 먼저
 * table 차림: 무엇이 나오는지 먼저 / goods 물건과 이동: 구성과 수량 먼저
 */
export type ServiceKind = "space" | "look" | "voice" | "table" | "goods";

const KIND: Record<string, ServiceKind> = {
  wedding_hall: "space", party_room: "space", meeting_room: "space", stay: "space",
  photographer: "look", videographer: "look", wedding_dress: "look", makeup: "look", florist: "look", jewelry: "look", model: "look", stage: "look",
  emcee: "voice", singer: "voice", performance: "voice", dj: "voice", performer: "voice", planner: "voice", event_planner: "voice", event_staff: "voice", instructor: "voice", guide: "voice", influencer: "voice",
  catering: "table", dessert: "table", bartender: "table",
};
export const kindOf = (slug?: string | null): ServiceKind => KIND[slug ?? ""] ?? "goods";

/** 상세 화면의 구역 이름. 직군별로 다른 말은 WORDS 가 먼저다 */
type Words = { work: string; video: string; includes: string; career: string; style: string };
const BASE: Record<ServiceKind, Words> = {
  space: { work: "공간 사진", video: "영상으로 보기", includes: "포함 내용", career: "운영 이력", style: "분위기" },
  look: { work: "작업 사진", video: "작품 링크", includes: "받아 보는 것", career: "경력", style: "스타일" },
  voice: { work: "현장 사진", video: "영상으로 보기", includes: "맡는 일", career: "경력", style: "진행 스타일" },
  table: { work: "차림 사진", video: "행사 사례", includes: "차림표", career: "경력", style: "분위기" },
  goods: { work: "상품 사진", video: "더 보기", includes: "구성과 수량", career: "이력", style: "스타일" },
};
const WORDS: Record<string, Partial<Words>> = {
  photographer: { work: "촬영 사진", includes: "받아 보는 사진", style: "촬영 스타일" },
  videographer: { video: "영상으로 보기", includes: "받아 보는 영상", style: "촬영 스타일" },
  wedding_dress: { work: "드레스 사진", includes: "대여에 포함" }, makeup: { includes: "받는 서비스" }, florist: { work: "꽃 작업 사진", includes: "만들어 드리는 것" },
  singer: { video: "라이브로 듣기", includes: "무대 구성", style: "목소리와 분위기" }, performance: { video: "라이브로 듣기", includes: "무대 구성", style: "연주 분위기" }, dj: { video: "라이브로 듣기", includes: "무대 구성" },
  emcee: { video: "진행 영상 보기" }, planner: { style: "준비 스타일" }, catering: { work: "음식 사진" }, dessert: { work: "디저트 사진" },
};
export const wordsOf = (slug?: string | null): Words => ({ ...BASE[kindOf(slug)], ...WORDS[slug ?? ""] });
