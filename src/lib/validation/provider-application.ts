import { z } from "zod";

import { BUSINESS_REGIONS, isValidBusinessNumber, normalizeBusinessNumber } from "@/lib/business/business-number";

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

/** 사업자 정보 필수 확인 (입점 제출·변경 신청 공통) */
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

/** 임시 저장: 길이·형식만 확인 (빈 칸 허용) */
export const providerDraftSchema = z.object({
  category: z.string().trim().max(30),
  services: list(60).refine((v) => v.length <= 10, "직군은 최대 10개까지 고를 수 있습니다."),
  events: list(20),
  displayName: t(30, "활동 이름"),
  headline: t(60, "한 줄 소개"),
  bio: t(2000, "자기소개"),
  career: t(1500, "경력"),
  regions: list(10),
  styleTags: list(10),
  portfolioUrl: url,
  videoUrl: url,
  instagram: insta,
  serviceIntro: t(2000, "제공 서비스"),
  consent: z.enum(["on", ""]).default(""),
  ...businessFields,
});

/** 제출: 필수 항목까지 확인 (DB 함수도 같은 규칙으로 다시 확인) */
export const providerSubmitSchema = providerDraftSchema.superRefine((v, ctx) => {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
  need(v.category !== "", "category", "지원 분야를 선택해 주세요.");
  need(v.events.length >= 1, "events", "활동할 행사를 하나 이상 골라 주세요.");
  need(v.displayName.length >= 2, "displayName", "활동 이름을 2자 이상 입력해 주세요.");
  need(v.headline.length >= 5, "headline", "한 줄 소개를 5자 이상 입력해 주세요.");
  need(v.bio.length >= 20, "bio", "자기소개를 20자 이상 입력해 주세요.");
  need(v.career.length >= 20, "career", "경력을 20자 이상 적어 주세요.");
  need(v.portfolioUrl !== "" || v.videoUrl !== "" || v.instagram !== "", "portfolioUrl", "작품을 볼 수 있는 링크(포트폴리오·영상·인스타그램) 중 하나는 꼭 필요합니다.");
  need(v.serviceIntro.length >= 20, "serviceIntro", "제공하려는 서비스를 20자 이상 적어 주세요.");
  need(v.consent === "on", "consent", "개인정보·제출 자료 이용에 동의해 주세요.");
  requireBusiness(v, ctx);
});

export const PROVIDER_KEYS = [
  "category", "services", "events", "displayName", "headline", "bio", "career", "regions", "styleTags", "portfolioUrl", "videoUrl", "instagram", "serviceIntro", "consent",
  "businessType", "businessNumber", "legalName", "representativeName", "businessAddress", "businessRegion", "businessItem", "documentPath",
] as const;

export const BUSINESS_KEYS = [
  "businessType", "businessNumber", "legalName", "representativeName", "businessAddress", "businessRegion", "businessItem", "documentPath",
] as const;

/** 사업자 정보 변경 신청: 사업자 정보만, 전부 필수 */
export const providerBusinessChangeSchema = z.object(businessFields).superRefine((v, ctx) => requireBusiness(v, ctx));

export const businessCheckSchema = z.object({
  applicationId: z.uuid(),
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
