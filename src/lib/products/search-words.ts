import { BUSINESS_REGIONS } from "@/lib/business/business-number";

/**
 * 검색어를 직군·지역으로 읽는다. 상품 검색 함수(DB)는 상품명·한 줄 소개·메이트 이름만 보므로,
 * "사회자"나 "서울 축가"처럼 찾으면 여기서 직군과 지역 조건으로 바꿔 준다 (DB는 그대로).
 */
const ALIASES: Record<string, string[]> = {
  wedding_hall: ["웨딩홀", "예식장", "결혼식장", "홀", "예식홀", "컨벤션"],
  planner: ["웨딩플래너", "플래너", "웨딩매니저", "디렉팅", "본식디렉팅"],
  wedding_dress: ["드레스", "웨딩드레스", "턱시도", "예복", "한복", "의상", "드레스샵"],
  makeup: ["메이크업", "헤어", "헤어메이크업", "메컵", "메이크업샵", "혼주메이크업", "신부화장"],
  photographer: ["사진", "사진작가", "포토", "포토그래퍼", "스냅", "본식스냅", "웨딩스냅", "아이폰스냅", "본식사진", "웨딩촬영", "스튜디오", "작가"],
  videographer: ["영상", "영상작가", "비디오", "본식영상", "웨딩영상", "dvd", "본식dvd", "식전영상"],
  emcee: ["사회자", "사회", "mc", "엠씨", "아나운서", "진행자", "결혼식사회"],
  singer: ["축가", "축가가수", "가수", "싱어", "보컬", "연주", "연주자", "축주", "피아노", "현악", "재즈"],
  florist: ["부케", "꽃", "꽃장식", "플로리스트", "플라워", "꽃집"],
  wedding_car: ["버스", "하객버스", "전세버스", "대절버스", "웨딩카", "셔틀"],
  return_gift: ["청첩장", "모바일청첩장", "답례품", "식전답례품"],
  catering: ["뷔페", "출장뷔페", "케이터링", "피로연"],
  jewelry: ["예물", "주얼리", "반지", "결혼반지", "웨딩링", "커플링"],
  dessert: ["케이크", "웨딩케이크", "디저트", "떡", "쿠키"],
};
/** 여러 직군에 걸치는 말: 다른 직군 말이 없을 때만 쓴다 ("본식 영상"은 영상작가) */
const WEAK: Record<string, string> = { 본식: "photographer", 촬영: "photographer" };
/** 뜻을 좁히지 않는 말 */
const FILLER = new Set(["웨딩", "결혼", "결혼식", "예식", "추천", "업체", "전문", "전문가", "메이트", "상품", "가격", "비용"]);

const norm = (s: string) => s.toLowerCase().replace(/[\s·.,/&+-]/g, "");

export type SearchReading = { category?: string; region?: string; /** 직군·지역으로 읽지 못한 나머지 말 */ rest: string };

export function readSearch(q: string, services: { slug: string; name: string }[]): SearchReading {
  const words = new Map<string, string>();
  for (const s of services) for (const w of [s.name, ...s.name.split("·"), ...(ALIASES[s.slug] ?? [])]) if (!words.has(norm(w))) words.set(norm(w), s.slug);
  const regionOf = (w: string) => BUSINESS_REGIONS.find((r) => w === r || new RegExp(`^${r}(특별시|광역시|특별자치시|특별자치도|도|시)$`).test(w));
  const open = new Set(services.map((s) => s.slug));

  const tokens = q.split(/\s+/).filter(Boolean);
  const rest: string[] = [];
  let category: string | undefined, region: string | undefined, weak: string | undefined;
  for (let i = 0; i < tokens.length; ) {
    let used = 0;
    // "웨딩 홀", "출장 뷔페"처럼 띄어 쓴 말도 붙여서 본다 (긴 것부터)
    for (let n = Math.min(3, tokens.length - i); n > 0 && !used; n--) {
      const w = norm(tokens.slice(i, i + n).join(""));
      const slug = words.get(w);
      if (slug) { category = slug; used = n; }
    }
    if (!used) {
      const w = norm(tokens[i]!);
      const r = regionOf(w);
      const glued = BUSINESS_REGIONS.find((x) => w.startsWith(x) && words.has(w.slice(x.length))); // "서울축가"
      if (r) region = r;
      else if (glued) { region = glued; category = words.get(w.slice(glued.length)); }
      else if (WEAK[w] && open.has(WEAK[w])) weak = WEAK[w];
      else if (!FILLER.has(w)) rest.push(tokens[i]!);
      used = 1;
    }
    i += used;
  }
  return { category: category ?? weak, region, rest: rest.join(" ") };
}
