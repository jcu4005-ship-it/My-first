import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { formatPrice } from "@/lib/format";
import { normalizePrice } from "@/lib/validation/product";

/** 웨딩홀 핵심 정보 (D-057). 안내로만 보여 주고 예약 금액 계산에는 쓰지 않는다. 한도는 DB 제약과 같다 */
export type HallInfo = {
  region: string; district: string; seats: number | null; max_guests: number | null; min_guarantee: number | null;
  meal_type: string; meal_price: number | null; rental_price: number | null; interval_min: number | null;
};
export const MEAL_TYPES = [["buffet", "뷔페"], ["course", "코스 요리"], ["table", "한상차림"], ["other", "그 밖의 식사"]] as const;
export const HALL_INFO_KEYS = ["hallRegion", "hallDistrict", "hallSeats", "hallMaxGuests", "hallMinGuarantee", "hallMealType", "hallMealPrice", "hallRentalPrice", "hallInterval"] as const;

const people = (n: number) => `${n.toLocaleString("ko-KR")}명`;
const ASK = "예식장에 확인하세요";

/** 고객에게 보이는 줄. known 이 아니면 메이트가 적지 않은 칸이다 */
export function hallInfoRows(i: HallInfo | null | undefined): { label: string; text: string; known: boolean }[] {
  const meal = MEAL_TYPES.find(([k]) => k === i?.meal_type)?.[1];
  const join = (...parts: (string | number | null | undefined)[]) => parts.filter(Boolean).join(", ");
  const rows: [string, string][] = [
    ["위치", [i?.region, i?.district].filter(Boolean).join(" ")],
    ["수용 인원", join(i?.seats && `좌석\u00a0${people(i.seats)}`, i?.max_guests && `최대\u00a0${people(i.max_guests)}`)],
    ["최소 보증 인원", i?.min_guarantee ? people(i.min_guarantee) : ""],
    ["식대", join(meal, i?.meal_price && `1인\u00a0${formatPrice(i.meal_price)}`)],
    ["대관료", i?.rental_price == null ? "" : i.rental_price === 0 ? "없음" : formatPrice(i.rental_price)],
    ["예식 간격", i?.interval_min ? `${i.interval_min}분` : ""],
  ];
  return rows.map(([label, text]) => ({ label, text: text || ASK, known: text !== "" }));
}

/** 폼에서 웨딩홀 정보를 읽는다. 비워 둔 칸은 null */
export function readHallInfo(get: (key: string) => string): { info: HallInfo; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const num = (key: string, min: number, max: number, message: string) => {
    const raw = normalizePrice(get(key));
    if (get(key).trim() === "") return null;
    const n = Number(raw);
    if (raw === "" || n < min || n > max) { errors[key] = message; return null; }
    return n;
  };
  const region = (BUSINESS_REGIONS as readonly string[]).includes(get("hallRegion")) ? get("hallRegion") : "";
  const district = get("hallDistrict").trim().replace(/\s+/g, " ");
  if (district && !region) errors.hallRegion = "시·도를 먼저 골라 주세요.";
  if (district && (district.length > 20 || !/^[가-힣]+(시|군|구)( [가-힣]+구)?$/.test(district))) errors.hallDistrict = "구로구, 성남시 분당구처럼 적어 주세요.";
  const guests = "1명부터 10,000명까지 숫자로 적어 주세요.";
  const info: HallInfo = {
    region, district,
    seats: num("hallSeats", 1, 10_000, guests),
    max_guests: num("hallMaxGuests", 1, 10_000, guests),
    min_guarantee: num("hallMinGuarantee", 1, 10_000, guests),
    meal_type: MEAL_TYPES.some(([k]) => k === get("hallMealType")) ? get("hallMealType") : "",
    meal_price: num("hallMealPrice", 1, 1_000_000, "1인 금액을 100만원 이하로 적어 주세요."),
    rental_price: num("hallRentalPrice", 0, 100_000_000, "금액은 1억 원 이하로 적어 주세요."),
    interval_min: num("hallInterval", 10, 720, "10분부터 720분까지 숫자로 적어 주세요."),
  };
  if (info.max_guests && info.seats && info.seats > info.max_guests) errors.hallMaxGuests = "최대 인원은 좌석 수보다 적을 수 없습니다.";
  else if (info.max_guests && info.min_guarantee && info.min_guarantee > info.max_guests) errors.hallMinGuarantee = "최소 보증 인원은 최대 인원보다 많을 수 없습니다.";
  return { info, errors };
}
