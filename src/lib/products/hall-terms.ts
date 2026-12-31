import { formatPrice } from "@/lib/format";
import { PRODUCT_LIMITS, normalizePrice } from "@/lib/validation/product";

/** 웨딩홀 상품의 항목별 조건 (D-056). 값은 DB 제약과 같다 */
export const HALL_ITEMS = [["meal", "식사"], ["flower", "꽃장식"], ["photo", "본식 사진"], ["video", "영상"], ["emcee", "사회자"], ["singer", "축가"], ["pyebaek", "폐백"], ["sound", "음향·조명"]] as const;
export const HALL_POLICIES = [["included", "포함"], ["partner_only", "지정 업체만"], ["outside_ok", "외부 업체 가능"], ["extra", "추가 비용"]] as const;
export type HallTerm = { item: string; policy: string; extra_price: number | null };

/** 고객에게 보이는 말. 메이트가 적지 않은 항목은 지어내지 않고 확인하라고 한다 */
export function hallTermText(t: HallTerm | undefined): string {
  const name = HALL_POLICIES.find(([k]) => k === t?.policy)?.[1];
  if (!t || !name) return "예식장에 확인하세요";
  if (t.policy === "extra") return `추가 비용 ${formatPrice(t.extra_price ?? 0)}`;
  return t.extra_price ? `${name}, 추가 비용 ${formatPrice(t.extra_price)}` : name;
}

/** 폼에서 항목별 조건(hallPolicy_meal, hallPrice_meal …)을 읽는다. 고르지 않은 항목은 저장하지 않는다 */
export function readHallTerms(get: (key: string) => string): { terms: HallTerm[]; errors: Record<string, string> } {
  const terms: HallTerm[] = [];
  const errors: Record<string, string> = {};
  for (const [item] of HALL_ITEMS) {
    const policy = get(`hallPolicy_${item}`);
    if (!HALL_POLICIES.some(([k]) => k === policy)) continue;
    const raw = policy === "included" ? "" : normalizePrice(get(`hallPrice_${item}`));
    const price = Number(raw || "0");
    if (price > PRODUCT_LIMITS.maxPrice) errors[`hallPrice_${item}`] = "금액은 1억 원 이하로 입력해 주세요.";
    else if (policy === "extra" && price === 0) errors[`hallPrice_${item}`] = "추가 비용 금액을 입력해 주세요.";
    terms.push({ item, policy, extra_price: price || null });
  }
  return { terms, errors };
}
