import type { HallInfo } from "@/lib/products/hall-info";
import type { HallTerm } from "@/lib/products/hall-terms";

/**
 * 메이트가 아직 없는 직군에 보여 주는 예시 (2026-12-31 대표 지시, D-059).
 * DB에 넣지 않아 검색·예산 구성·예약에는 섞이지 않고, 실제 메이트가 한 명이라도 공개되면 저절로 사라진다.
 * 이름은 화면에서 "예시 사회자 A"처럼 붙인다. 후기·평점·예약 건수는 예시로도 적지 않는다.
 */
export type ExampleMate = {
  title: string; place: string; intro: string; price: number; includes: string[]; options?: [string, number][];
  /** 분위기 사진 [파일, 보이는 위치]. 어울리는 사진이 없으면 글자만 */
  photo?: [string, string?];
  hall?: { info: HallInfo; terms: HallTerm[] };
};

const hall = (district: string, seats: number, max: number, guarantee: number, meal: number, rental: number): HallInfo => ({ region: "서울", district, seats, max_guests: max, min_guarantee: guarantee, meal_type: "buffet", meal_price: meal, rental_price: rental, interval_min: 120 });
const t = (item: string, policy: string, extra_price: number | null = null): HallTerm => ({ item, policy, extra_price });

export const EXAMPLE_MATES: Record<string, ExampleMate[]> = {
  wedding_hall: [
    { title: "단독 홀 대관", place: "서울 구로구", intro: "조명과 꽃장식이 어우러진 단독 홀입니다. 한 시간대에 한 팀만 진행합니다.", price: 1_000_000, includes: ["신부 대기실", "주차 안내"], photo: ["banquet", "50% 16%"], hall: { info: hall("구로구", 220, 500, 200, 70_000, 3_000_000), terms: [t("meal", "included"), t("flower", "included"), t("sound", "included"), t("photo", "partner_only", 1_200_000), t("emcee", "outside_ok"), t("singer", "outside_ok")] } },
    { title: "소규모 하우스 웨딩", place: "서울 강서구", intro: "가까운 분들과 여유롭게 진행하는 작은 홀입니다.", price: 700_000, includes: ["신부 대기실"], photo: ["florals", "50% 70%"], hall: { info: hall("강서구", 120, 180, 100, 63_000, 2_000_000), terms: [t("meal", "included"), t("flower", "extra", 800_000), t("photo", "outside_ok"), t("emcee", "outside_ok")] } },
  ],
  planner: [
    { title: "예식 준비 전체 동행", place: "서울·경기", intro: "일정과 예산을 함께 정리하고 예식 당일까지 동행합니다.", price: 1_500_000, includes: ["준비 일정표", "업체 상담 동행 3회", "예식 당일 진행 확인"], options: [["상담 동행 1회 추가", 100_000]], photo: ["garden", "50% 50%"] },
    { title: "예식 당일 진행", place: "서울", intro: "준비는 직접 하고 당일 진행만 맡기고 싶은 분께 맞습니다.", price: 600_000, includes: ["사전 상담 1회", "당일 진행표", "현장 진행 1명"], photo: ["aisle", "50% 60%"] },
  ],
  wedding_dress: [
    { title: "본식 드레스 대여", place: "서울 강남구", intro: "본식 드레스 한 벌을 고르고 몸에 맞게 손봐 드립니다.", price: 1_200_000, includes: ["시착 3벌", "베일과 장신구", "당일 착용 도움"], options: [["시착 1벌 추가", 50_000]], photo: ["dress", "50% 40%"] },
    { title: "촬영용 드레스 두 벌", place: "서울 마포구", intro: "촬영 분위기에 맞춰 두 벌을 골라 드립니다.", price: 800_000, includes: ["드레스 2벌", "베일 1개"], photo: ["veil", "50% 40%"] },
  ],
  makeup: [
    { title: "본식 신부 헤어·메이크업", place: "서울 강남구", intro: "피부와 드레스에 맞춰 본식 헤어와 메이크업을 해 드립니다.", price: 550_000, includes: ["사전 상담", "헤어·메이크업", "본식 전 수정"], options: [["신랑 메이크업", 100_000]], photo: ["bride", "50% 12%"] },
    { title: "양가 어머님 헤어·메이크업", place: "서울·경기", intro: "한복에 어울리는 단정한 스타일로 해 드립니다.", price: 300_000, includes: ["어머님 2분", "한복 올림머리"] },
  ],
  photographer: [
    { title: "본식 사진 촬영", place: "서울·경기", intro: "신부 대기실부터 폐회까지 자연스러운 순간을 담습니다.", price: 900_000, includes: ["작가 1명, 3시간", "보정본 100장", "원본 전체"], options: [["작가 1명 추가", 400_000]], photo: ["aisle", "100% 70%"] },
    { title: "야외 웨딩 촬영", place: "경기", intro: "해 질 무렵 야외에서 편안한 분위기로 촬영합니다.", price: 700_000, includes: ["촬영 2시간", "보정본 30장"], photo: ["veil", "50% 34%"] },
  ],
  videographer: [
    { title: "본식 영상 촬영", place: "서울·경기", intro: "카메라 두 대로 예식 전체를 기록합니다.", price: 1_000_000, includes: ["카메라 2대", "전체 영상", "3분 요약 영상"], options: [["세로 영상 1편", 150_000]], photo: ["veil", "50% 34%"] },
    { title: "식전 영상 제작", place: "온라인", intro: "보내 주신 사진과 영상으로 식전 영상을 만들어 드립니다.", price: 250_000, includes: ["2분 영상 1편", "수정 2회"] },
  ],
  emcee: [
    { title: "예식 사회", place: "서울·경기", intro: "차분하고 또렷한 진행으로 예식을 이끌어 드립니다.", price: 400_000, includes: ["사전 통화 1회", "맞춤 대본", "예식 1회 진행"], options: [["피로연 진행 1시간", 200_000]], photo: ["table", "50% 42%"] },
    { title: "주례 없는 예식 진행", place: "서울", intro: "두 분의 이야기를 담아 주례 없는 예식을 진행합니다.", price: 500_000, includes: ["사전 만남 1회", "예식 순서 구성", "예식 1회 진행"] },
  ],
  singer: [
    { title: "축가 2곡", place: "서울·경기", intro: "신청곡을 두 분의 키와 분위기에 맞춰 불러 드립니다.", price: 350_000, includes: ["신청곡 2곡", "반주 음원", "사전 리허설"], options: [["1곡 추가", 80_000]], photo: ["c-singer"] },
    { title: "현악 3중주 연주", place: "서울", intro: "입장부터 퇴장까지 현악 연주로 채워 드립니다.", price: 700_000, includes: ["연주자 3명", "예식 40분 연주"] },
  ],
  florist: [
    { title: "신부 부케와 부토니에", place: "서울", intro: "드레스와 계절에 맞는 꽃으로 만들어 드립니다.", price: 200_000, includes: ["신부 부케 1개", "신랑 부토니에 1개", "예식장 배송"], options: [["어머님 코르사주 2개", 60_000]], photo: ["bouquet"] },
    { title: "예식 홀 꽃장식", place: "서울·경기", intro: "입구와 단상, 버진로드를 한 가지 색감으로 꾸밉니다.", price: 1_800_000, includes: ["현장 답사", "단상과 버진로드 장식", "설치와 철거"], photo: ["vase", "50% 35%"] },
  ],
  wedding_car: [
    { title: "하객 버스 45인승", place: "서울·경기", intro: "모이는 곳에서 예식장까지 왕복으로 모십니다.", price: 700_000, includes: ["45인승 1대", "당일 왕복", "기사 포함"] },
    { title: "웨딩카 대여", place: "서울", intro: "꽃장식을 한 차량으로 예식장까지 모십니다.", price: 350_000, includes: ["차량 4시간", "꽃장식", "기사 포함"] },
  ],
  return_gift: [
    { title: "종이 청첩장 200장", place: "전국 배송", intro: "문구와 약도를 넣어 인쇄해 드립니다.", price: 180_000, includes: ["청첩장 200장", "봉투", "문구 수정 2회"] },
    { title: "하객 답례품 100개", place: "전국 배송", intro: "감사 문구를 적어 하나씩 포장해 드립니다.", price: 500_000, includes: ["답례품 100개", "감사 카드", "개별 포장"] },
  ],
  catering: [
    { title: "출장 뷔페 100인", place: "서울·경기", intro: "차림부터 정리까지 현장에서 모두 맡습니다.", price: 4_500_000, includes: ["100인 음식", "식기와 식탁보", "서비스 인원", "정리"], photo: ["florals", "50% 80%"] },
    { title: "소규모 피로연 상차림", place: "서울", intro: "가족끼리 모이는 자리에 맞춘 상차림입니다.", price: 1_200_000, includes: ["30인 음식", "식기", "정리"] },
  ],
  dessert: [
    { title: "웨딩 케이크", place: "서울", intro: "예식 색감에 맞춰 만든 2단 케이크입니다.", price: 250_000, includes: ["2단 케이크", "케이크 칼", "예식장 배송"] },
    { title: "디저트 테이블", place: "서울·경기", intro: "하객이 자유롭게 드실 수 있게 차려 드립니다.", price: 800_000, includes: ["디저트 5종", "80인분", "설치와 정리"] },
  ],
  jewelry: [
    { title: "예물 반지 한 쌍", place: "서울 종로구", intro: "두 분의 손에 맞춰 만들고 안쪽에 글자를 새겨 드립니다.", price: 1_500_000, includes: ["반지 2개", "글자 새김", "크기 조정 1회"] },
    { title: "본식 장신구 대여", place: "서울", intro: "드레스에 어울리는 귀걸이와 목걸이를 빌려 드립니다.", price: 150_000, includes: ["귀걸이", "목걸이", "왕복 배송"] },
  ],
};
/** 직군을 고르지 않은 목록에는 대표적인 직군 하나씩 */
export const EXAMPLE_MIX = ["wedding_hall", "photographer", "emcee"];
