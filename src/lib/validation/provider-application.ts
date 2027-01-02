import { z } from "zod";

import { HALL } from "@/config/wedding";
import { BUSINESS_REGIONS, isValidBusinessNumber, normalizeBusinessNumber, startsWithRegion } from "@/lib/business/business-number";
import { WORK_PHOTOS_MAX, WORK_VIDEOS_MAX, workFile } from "@/lib/storage/images";

import { PRODUCT_LIMITS, normalizePrice } from "./product";
import { normalizeSnsLink } from "./sns-link";

const t = (max: number, label: string) => z.string().trim().max(max, `${label}은(는) ${max}자 이내로 입력해 주세요.`);
const url = z
  .string()
  .trim()
  .transform(normalizeSnsLink)
  .pipe(
    z
      .string()
      .max(300, "링크는 300자 이내로 입력해 주세요.")
      .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "링크 주소(https://…)를 확인해 주세요."),
  );
const insta = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, ""))
  .refine((v) => v === "" || /^[A-Za-z0-9._]{1,30}$/.test(v), "인스타그램 아이디 형식을 확인해 주세요.");
const list = (max: number) =>
  z.string().transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, max));

/** 사업자 정보 (사업자등록이 있는 개인·법인사업자만 입점할 수 있다). 번호는 숫자만 남기고 체크섬을 확인한다 */
const businessFields = {
  businessType: z.enum(["individual", "corporate", ""]).default(""),
  businessNumber: z
    .string()
    .trim()
    .transform(normalizeBusinessNumber)
    .pipe(z.string().refine((v) => v === "" || isValidBusinessNumber(v), "사업자등록번호를 확인해 주세요 (숫자 10자리).")),
  legalName: t(100, "상호"),
  representativeName: t(50, "대표자명"),
  businessAddress: t(200, "사업장 주소"),
  businessRegion: z.enum([...BUSINESS_REGIONS, ""]).default(""),
  businessItem: t(100, "업태·종목"),
  documentPath: z.string().trim().max(300),
};

/** 사업자 정보 필수 확인 (변경 신청) */
function requireBusiness(
  v: { businessType: string; businessNumber: string; legalName: string; representativeName: string; businessAddress: string; businessRegion: string; businessItem: string; documentPath: string },
  ctx: z.RefinementCtx,
) {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
  need(v.businessType !== "", "businessType", "개인사업자인지 법인사업자인지 선택해 주세요.");
  need(isValidBusinessNumber(v.businessNumber), "businessNumber", "사업자등록번호를 정확히 입력해 주세요.");
  need(v.legalName.length >= 1, "legalName", "상호(법인명)를 입력해 주세요.");
  need(v.representativeName.length >= 1, "representativeName", "대표자명을 입력해 주세요.");
  need(v.businessAddress.length >= 5, "businessAddress", "사업장 주소를 입력해 주세요.");
  need(v.businessRegion !== "", "businessRegion", "사업장 지역(시·도)을 선택해 주세요.");
  need(v.businessItem.length >= 1, "businessItem", "업태·종목을 입력해 주세요.");
  need(v.documentPath !== "", "documentPath", "사업자등록증 파일을 올려 주세요.");
}

/** 입점 지원서 임시 저장: 길이·형식만 확인 (빈 칸 허용). 사업자 유형과 시·도는 번호와 주소로 DB가 안다 (D-083) */
export const providerDraftSchema = z.object({
  category: z.string().trim().max(30),
  displayName: t(30, "활동 이름"),
  bio: t(2000, "소개"),
  regions: list(10),
  works: list(WORK_PHOTOS_MAX + WORK_VIDEOS_MAX + 1)
    .refine((v) => v.every((u) => workFile(u)), "직접 올린 사진과 영상만 넣을 수 있습니다.")
    .refine((v) => { const n = v.filter((u) => workFile(u)?.video).length; return n <= WORK_VIDEOS_MAX && v.length - n <= WORK_PHOTOS_MAX; }, `사진은 ${WORK_PHOTOS_MAX}장, 영상은 ${WORK_VIDEOS_MAX}개까지 올릴 수 있습니다.`),
  // 첫 상품 (D-084). "30만원"을 30원으로 읽지 않도록 숫자와 쉼표만 받는다
  productTitle: t(PRODUCT_LIMITS.title, "상품 이름"),
  productPrice: z.string().trim().refine((v) => /^[\d,\s]*원?$/.test(v), "가격은 300000처럼 숫자로만 적어 주세요.").transform(normalizePrice)
    .refine((v) => Number(v) <= PRODUCT_LIMITS.maxPrice, "가격은 1억 원 이하로 적어 주세요."),
  productPolicy: t(PRODUCT_LIMITS.cancellationPolicy, "취소·변경 정책"),
  consent: z.enum(["on", ""]).default(""),
  businessNumber: businessFields.businessNumber,
  legalName: businessFields.legalName,
  representativeName: businessFields.representativeName,
  businessAddress: businessFields.businessAddress,
  documentPath: businessFields.documentPath,
});

/** 제출: 필수 항목까지 확인 (DB 함수도 다시 확인) */
export const providerSubmitSchema = providerDraftSchema.superRefine((v, ctx) => {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
  need(v.category !== "", "category", "하는 일을 선택해 주세요.");
  need(v.displayName.length >= 2, "displayName", "활동 이름을 2자 이상 입력해 주세요.");
  need(v.regions.length >= 1, "regions", "활동 지역을 하나 이상 골라 주세요.");
  need(v.bio.length >= 20, "bio", "소개를 20자 이상 적어 주세요.");
  need(v.works.length >= 1, "works", "작업 사진이나 영상을 하나 이상 올려 주세요.");
  if (v.category !== HALL) { // 웨딩홀은 식대와 대관료가 따로 있어 승인 뒤에 상품을 만든다
    need(v.productTitle.length >= 2, "productTitle", "상품 이름을 2자 이상 적어 주세요.");
    need(Number(v.productPrice) > 0, "productPrice", "시작 가격을 적어 주세요.");
    need(v.productPolicy.length >= 10, "productPolicy", "취소·변경 정책을 10자 이상 적어 주세요.");
  }
  need(isValidBusinessNumber(v.businessNumber), "businessNumber", "사업자등록번호를 정확히 입력해 주세요.");
  need(v.legalName.length >= 1, "legalName", "상호를 적어 주세요.");
  need(v.representativeName.length >= 1, "representativeName", "대표자 이름을 적어 주세요.");
  need(v.businessAddress.length >= 5 && startsWithRegion(v.businessAddress), "businessAddress", "주소를 서울, 경기처럼 시·도부터 적어 주세요.");
  need(v.documentPath !== "", "documentPath", "사업자등록증 파일을 올려 주세요.");
  need(v.consent === "on", "consent", "심사와 공개에 동의해 주세요.");
});

export const PROVIDER_KEYS = ["category", "displayName", "regions", "bio", "works", "productTitle", "productPrice", "productPolicy", "businessNumber", "legalName", "representativeName", "businessAddress", "documentPath", "consent"] as const;
/** 칸이 있는 단계: 1 나의 소개, 2 첫 상품, 3 사업자 확인 */
export const providerStepOf = (key: string): number =>
  key.startsWith("product") ? 2 : ["businessNumber", "legalName", "representativeName", "businessAddress", "documentPath", "consent"].includes(key) ? 3 : 1;

export const BUSINESS_KEYS = [
  "businessType", "businessNumber", "legalName", "representativeName", "businessAddress", "businessRegion", "businessItem", "documentPath",
] as const;

/** 사업자 정보 변경 신청: 사업자 정보만, 전부 필수 */
export const providerBusinessChangeSchema = z.object(businessFields).superRefine((v, ctx) => requireBusiness(v, ctx));

export const businessCheckSchema = z.object({
  applicationId: z.uuid(),
  businessType: z.enum(["individual", "corporate"], "개인사업자인지 법인사업자인지 선택해 주세요."),
  legalName: t(100, "상호").min(1, "상호를 적어 주세요."),
  representativeName: t(50, "대표자명").min(1, "대표자명을 적어 주세요."),
  businessAddress: t(200, "사업장 주소").min(5, "사업장 주소를 적어 주세요."),
  numberMatches: z.enum(["on", ""]).default(""),
  nameMatches: z.enum(["on", ""]).default(""),
  documentOk: z.enum(["on", ""]).default(""),
  statusOk: z.enum(["on", ""]).default(""),
  note: z.string().trim().max(500),
});

export const businessRevealSchema = z.object({ applicationId: z.uuid(), reason: z.string().trim().max(500) });

export const providerReviewSchema = z.object({
  applicationId: z.uuid(),
  action: z.enum(["start_review", "request_revision", "reject", "approve"]),
  note: z.string().trim().max(500),
});

export const providerStatusSchema = z.object({
  userId: z.uuid(),
  active: z.enum(["true", "false"]),
  reason: z.string().trim().max(500),
});

export const providerVerificationSchema = z.object({
  userId: z.uuid(),
  level: z.enum(["listed", "documents", "portfolio"]),
  reason: z.string().trim().max(500),
});

/** 메이트 센터: 공개 소개 고치기 (입점 지원서와 같은 길이·형식) */
export const mateProfileSchema = z.object({
  headline: t(60, "한 줄 소개").refine((v) => v.length >= 5, "한 줄 소개를 5자 이상 입력해 주세요."),
  bio: t(2000, "자기소개").refine((v) => v.length >= 20, "자기소개를 20자 이상 입력해 주세요."),
  career: t(1500, "경력"),
  regions: list(10),
  styleTags: list(10),
  instagram: insta,
});
export const workLinkSchema = z.object({ url: url.pipe(z.string().min(1, "링크 주소를 입력해 주세요.")), title: t(80, "링크 이름") });
