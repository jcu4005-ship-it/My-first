import { z } from "zod";

import { splitSlugs } from "@/lib/categories/tree";

import { BUSINESS_REGIONS } from "@/lib/business/business-number";

/** 상품 한도 (DB 제약과 같은 값) */
export const PRODUCT_LIMITS = {
  title: 60,
  summary: 80,
  description: 3000,
  priceNote: 200,
  serviceDuration: 40,
  cancellationPolicy: 1000,
  regions: 10,
  regionLength: 20,
  inclusions: 20,
  inclusionLength: 100,
  options: 10,
  optionName: 40,
  optionDescription: 200,
  photos: 8,
  altLength: 100,
  maxPrice: 100_000_000,
} as const;

export type ProductOption = { name: string; extraPrice: string; description: string };
export type ProductPhoto = { path: string; alt: string };

/** "300,000원"·"300000" → 숫자만. 비어 있으면 "" */
export function normalizePrice(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

const trimmed = (max: number, label: string) => z.string().trim().max(max, `${label}은(는) ${max}자 이내로 입력해 주세요.`);
const price = z
  .string()
  .trim()
  .transform(normalizePrice)
  .refine((v) => v === "" || (v.length <= 9 && Number(v) <= PRODUCT_LIMITS.maxPrice), "금액은 1억 원 이하로 입력해 주세요.");

/** 쉼표·줄바꿈으로 나눈 목록 (빈 칸 제거, 중복 제거) */
export function splitList(raw: string, separator: RegExp): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(separator)) {
    const s = part.trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

const REGION_ALIAS: Record<string, string> = { 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전북특별자치도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 강원특별자치도: "강원", 제주특별자치도: "제주" };

/** "서울특별시"·"경기도"처럼 길게 적어도 검색 필터의 표준 시·도 이름("서울"·"경기")으로 맞춘다. 그 밖의 이름(시·군·구 등)은 그대로 둔다 */
export function normalizeRegion(raw: string): string {
  const r = raw.trim();
  if (REGION_ALIAS[r]) return REGION_ALIAS[r];
  const hit = BUSINESS_REGIONS.find((b) => r === b || new RegExp(`^${b}(특별시|광역시|특별자치시|특별자치도|도|시)$`).test(r));
  return hit ?? r;
}

const regionsField = z
  .string()
  .transform((v) => [...new Set(splitList(v, /[,\n]/).map(normalizeRegion))])
  .superRefine((arr, ctx) => {
    if (arr.length > PRODUCT_LIMITS.regions) ctx.addIssue({ code: "custom", message: `활동 지역은 최대 ${PRODUCT_LIMITS.regions}곳까지입니다.` });
    if (arr.some((r) => r.length > PRODUCT_LIMITS.regionLength)) ctx.addIssue({ code: "custom", message: `지역 이름은 ${PRODUCT_LIMITS.regionLength}자 이내로 입력해 주세요.` });
  });

const inclusionsField = z
  .string()
  .transform((v) => splitList(v, /\n/))
  .superRefine((arr, ctx) => {
    if (arr.length > PRODUCT_LIMITS.inclusions) ctx.addIssue({ code: "custom", message: `포함 내용은 최대 ${PRODUCT_LIMITS.inclusions}줄까지입니다.` });
    if (arr.some((r) => r.length > PRODUCT_LIMITS.inclusionLength)) ctx.addIssue({ code: "custom", message: `한 줄은 ${PRODUCT_LIMITS.inclusionLength}자 이내로 입력해 주세요.` });
  });

/** 여러 개 고른 값 (쉼표로 이어 온다). 고를 수 있는 값인지는 DB 함수가 확인한다 */
const slugs = (max: number, label: string) => z.string().transform(splitSlugs).pipe(z.array(z.string().max(30)).max(max, `${label} 최대 ${max}개까지 고를 수 있습니다.`));

/** 임시 저장: 길이·형식만 확인 (빈 칸 허용) */
export const productDraftSchema = z.object({
  title: trimmed(PRODUCT_LIMITS.title, "상품명"),
  summary: trimmed(PRODUCT_LIMITS.summary, "한 줄 소개"),
  description: trimmed(PRODUCT_LIMITS.description, "상세 설명"),
  events: slugs(20, "행사는"),
  services: slugs(5, "직군은"),
  regions: regionsField,
  startingPrice: price,
  priceNote: trimmed(PRODUCT_LIMITS.priceNote, "추가 비용 안내"),
  serviceDuration: trimmed(PRODUCT_LIMITS.serviceDuration, "진행 시간").default(""),
  priceType: z.enum(["fixed", "consult"]).catch("fixed"),
  inclusions: inclusionsField,
  cancellationPolicy: trimmed(PRODUCT_LIMITS.cancellationPolicy, "취소·변경 정책"),
});

/** 심사 요청: DB 함수의 필수 조건과 같다 (사진은 폼 바깥에서 따로 확인) */
export const productSubmitSchema = productDraftSchema.superRefine((v, ctx) => {
  const need = (ok: boolean, path: string, message: string) => {
    if (!ok) ctx.addIssue({ code: "custom", path: [path], message });
  };
  need(v.title.length >= 2, "title", "상품명을 2자 이상 입력해 주세요.");
  need(v.summary.length >= 5, "summary", "한 줄 소개를 5자 이상 입력해 주세요.");
  need(v.description.length >= 20, "description", "상세 설명을 20자 이상 입력해 주세요.");
  need(v.events.length >= 1, "events", "행사를 하나 이상 골라 주세요.");
  need(v.regions.length >= 1, "regions", "활동 지역을 1곳 이상 입력해 주세요.");
  need(v.startingPrice !== "", "startingPrice", "이 금액을 입력해 주세요.");
  need(v.cancellationPolicy.length >= 10, "cancellationPolicy", "취소·변경 정책을 10자 이상 입력해 주세요.");
});

export const PRODUCT_KEYS = [
  "title", "summary", "description", "events", "services", "regions", "startingPrice", "priceNote", "serviceDuration", "priceType", "inclusions", "cancellationPolicy",
] as const;

/** 폼에서 옵션 행(optionName_0, optionPrice_0, optionDescription_0 …)을 읽는다. 이름이 빈 행은 버린다 */
export function readOptions(get: (key: string) => string): { options: ProductOption[]; errors: Record<string, string> } {
  const options: ProductOption[] = [];
  const errors: Record<string, string> = {};
  for (let i = 0; i < PRODUCT_LIMITS.options; i++) {
    const name = get(`optionName_${i}`).trim();
    const extraPrice = normalizePrice(get(`optionPrice_${i}`));
    const description = get(`optionDescription_${i}`).trim();
    if (!name) {
      if (extraPrice || description) errors[`optionName_${i}`] = "옵션 이름을 입력해 주세요.";
      continue;
    }
    if (name.length > PRODUCT_LIMITS.optionName) errors[`optionName_${i}`] = `옵션 이름은 ${PRODUCT_LIMITS.optionName}자 이내로 입력해 주세요.`;
    if (extraPrice.length > 9 || Number(extraPrice || "0") > PRODUCT_LIMITS.maxPrice) errors[`optionPrice_${i}`] = "추가 금액은 1억 원 이하로 입력해 주세요.";
    if (description.length > PRODUCT_LIMITS.optionDescription) errors[`optionDescription_${i}`] = `설명은 ${PRODUCT_LIMITS.optionDescription}자 이내로 입력해 주세요.`;
    options.push({ name, extraPrice: extraPrice || "0", description });
  }
  return { options, errors };
}

/** 폼에서 사진(photoPath_0, photoAlt_0 …)을 읽는다. 경로가 빈 칸은 버린다 */
export function readPhotos(get: (key: string) => string): ProductPhoto[] {
  const photos: ProductPhoto[] = [];
  for (let i = 0; i < PRODUCT_LIMITS.photos; i++) {
    const path = get(`photoPath_${i}`).trim();
    if (!path) continue;
    photos.push({ path, alt: get(`photoAlt_${i}`).trim().slice(0, PRODUCT_LIMITS.altLength) });
  }
  return photos;
}
