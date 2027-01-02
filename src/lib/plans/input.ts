import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { isValidIsoDay } from "@/lib/products/schedule";

/** 분위기 낱말: 메이트의 스타일 태그·소개 글에서 이 낱말을 찾는다 */
export const PLAN_STYLES = ["감성", "세련", "차분", "유쾌", "따뜻", "클래식", "자연", "격식"] as const;
export const PLAN_MAX_CATEGORIES = 5;

export type PlanInput = { eventType: string; day: string; region: string; categories: string[]; styles: string[]; budget: number | null };
type Raw = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => [...new Set(v === undefined ? [] : Array.isArray(v) ? v : [v])];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** 주소(?event=..&day=..&c=..)를 읽어 확인한다. budget은 만원 단위로 받는다 */
export function parsePlanInput(raw: Raw, allowed: { eventTypes: string[]; categories: string[] }, today: string): { input: PlanInput; errors: string[]; submitted: boolean } {
  const submitted = one(raw.day) !== "" || list(raw.c).length > 0;
  const eventType = allowed.eventTypes.includes(one(raw.event)) ? one(raw.event) : "";
  const day = isValidIsoDay(one(raw.day)) && one(raw.day) >= today ? one(raw.day) : "";
  const region = (BUSINESS_REGIONS as readonly string[]).includes(one(raw.region)) ? one(raw.region) : "";
  const categories = list(raw.c).filter((c) => allowed.categories.includes(c));
  const styles = list(raw.style).filter((s) => (PLAN_STYLES as readonly string[]).includes(s)).slice(0, 5);
  const man = Number(one(raw.budget).replace(/[,\s]/g, ""));
  const hasBudget = one(raw.budget).trim() !== "";
  const budget = hasBudget && Number.isInteger(man) && man >= 1 && man <= 100_000 ? man * 10_000 : null;
  const errors: string[] = [];
  if (submitted) {
    if (!eventType) errors.push("행사 종류를 골라 주세요.");
    if (!day) errors.push("오늘 이후의 행사 날짜를 골라 주세요.");
    if (!region) errors.push("행사 지역을 골라 주세요.");
    if (categories.length === 0) errors.push("필요한 서비스를 하나 이상 골라 주세요.");
    if (categories.length > PLAN_MAX_CATEGORIES) errors.push(`필요한 서비스는 ${PLAN_MAX_CATEGORIES}개까지 고를 수 있습니다.`);
    if (hasBudget && budget === null) errors.push("예산은 만원 단위 숫자로 적어 주세요. 예: 200");
  }
  return { input: { eventType, day, region, categories, styles, budget }, errors, submitted };
}
