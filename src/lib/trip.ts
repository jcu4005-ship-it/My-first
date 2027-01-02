import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { isValidIsoDay } from "@/lib/products/schedule";

/** 고객이 한 번 고른 날짜와 지역. 목록 → 메이트 → 상품 → 예약까지 주소에 실어 다시 묻지 않는다 */
export type Trip = { day?: string; region?: string };

/** 주소의 값은 믿지 않는다: 지난 날짜와 없는 지역은 버린다 */
export function readTrip(sp: Record<string, string | string[] | undefined>, today: string): Trip {
  return {
    day: typeof sp.day === "string" && isValidIsoDay(sp.day) && sp.day >= today ? sp.day : undefined,
    region: typeof sp.region === "string" && (BUSINESS_REGIONS as readonly string[]).includes(sp.region) ? sp.region : undefined,
  };
}

export function withTrip(path: string, trip: Trip): string {
  const q = new URLSearchParams([...(trip.day ? [["day", trip.day]] : []), ...(trip.region ? [["region", trip.region]] : [])]).toString();
  return q ? `${path}${path.includes("?") ? "&" : "?"}${q}` : path;
}
